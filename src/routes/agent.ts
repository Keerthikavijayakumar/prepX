import { Router } from "express";
import type { Request, Response } from "express";
import express from "express";
import { timingSafeEqual } from "crypto";
import { supabase } from "../config/supabase.js";
import { isValidUUID } from "../utils/validation.js";
import { StatsService } from "../services/statsService.js";

const router = Router();

/**
 * Middleware: Bypass CORS for agent API routes
 * Agent requests come from LiveKit Cloud servers (server-to-server),
 * not from browsers, so CORS doesn't apply and shouldn't block requests.
 * 
 * This ensures agent requests work regardless of CORS configuration.
 */
router.use((_req, res, next) => {
  // Set permissive headers for server-to-server communication
  // These won't affect security since authentication is handled by validateAgentAuth()
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  next();
});

/**
 * Timing-safe authentication check for agent API
 * Prevents timing attacks by using constant-time comparison
 */
function validateAgentAuth(authHeader: string | undefined): boolean {
  const secretKey = process.env.AGENT_SECRET_KEY;
  
  if (!secretKey || !authHeader) {
    return false;
  }

  // Extract token from "Bearer <token>"
  const token = authHeader.startsWith("Bearer ") 
    ? authHeader.slice(7) 
    : authHeader;

  // Timing-safe comparison
  try {
    const tokenBuffer = Buffer.from(token);
    const keyBuffer = Buffer.from(secretKey);

    if (tokenBuffer.length !== keyBuffer.length) {
      return false;
    }

    return timingSafeEqual(tokenBuffer, keyBuffer);
  } catch {
    return false;
  }
}

/**
 * POST /agent/heartbeat
 * Receives periodic heartbeat from the Python agent during interview
 * Used to track active sessions and detect crashed/stale agents
 *
 * Security: Uses Bearer token authentication with AGENT_SECRET_KEY (timing-safe)
 * Frequency: Sent every 30s from agent
 */
router.post(
  "/heartbeat",
  express.json(),
  async (req: Request, res: Response) => {
    const { sessionId, elapsed_time, current_section, questions_asked, timestamp, status } = req.body;
    const authHeader = req.headers["authorization"] as string | undefined;

    // Debug logging for troubleshooting deployment issues
    if (!validateAgentAuth(authHeader)) {
      console.warn(
        `[Security] Unauthorized heartbeat attempt for session ${sessionId || "unknown"}`,
        { 
          ip: req.ip,
          origin: req.headers.origin || "no-origin",
          userAgent: req.headers["user-agent"] || "no-user-agent",
          hasAuthHeader: !!authHeader,
          authHeaderPrefix: authHeader?.substring(0, 10) || "none"
        }
      );
      return res.status(401).json({
        error: "Unauthorized",
        code: "INVALID_AUTH",
      });
    }

    // Validate Request
    if (!sessionId) {
      return res.status(400).json({
        error: "Missing required field: sessionId",
        code: "INVALID_REQUEST",
      });
    }

    if (!isValidUUID(sessionId)) {
      return res.status(400).json({
        error: "Invalid sessionId format. Expected UUID.",
        code: "INVALID_SESSION_ID",
      });
    }

    try {
      // Update session with heartbeat info
      const { error } = await supabase
        .from("interview_sessions")
        .update({
          last_heartbeat: new Date().toISOString(),
          elapsed_time,
          current_section: current_section || null,
          questions_asked: questions_asked || 0,
          agent_status: status || "in_progress",
        })
        .eq("id", sessionId);

      if (error) {
        console.error(`[AgentAPI] Heartbeat update error for session ${sessionId}:`, error);
        // Don't fail the request - just log the error
        // Agent will retry on next heartbeat
      }

      res.json({ 
        success: true,
        timestamp: new Date().toISOString()
      });
    } catch (err) {
      console.error(`[AgentAPI] Heartbeat failed for session ${sessionId}:`, err);
      // Return 200 anyway to not alarm agent - it's just telemetry
      res.json({ 
        success: false, 
        error: "Internal error" 
      });
    }
  }
);

/**
 * POST /agent/feedback
 * Receives feedback, transcript, and score from the Python agent after interview completion.
 * This is the single endpoint for agent-to-backend communication.
 *
 * Security: Uses Bearer token authentication with AGENT_SECRET_KEY (timing-safe)
 * Payload: Handles large transcripts (up to 5MB)
 */
router.post(
  "/feedback",
  express.json({ limit: "5mb" }),
  async (req: Request, res: Response) => {
    const { sessionId, data } = req.body;
    const authHeader = req.headers["authorization"] as string | undefined;

    // 1. Security Check - Validate Agent Secret Key (timing-safe)
    if (!validateAgentAuth(authHeader)) {
      console.warn(
        `[Security] Unauthorized feedback attempt for session ${sessionId || "unknown"}`,
        { 
          ip: req.ip,
          origin: req.headers.origin || "no-origin",
          userAgent: req.headers["user-agent"] || "no-user-agent",
          hasAuthHeader: !!authHeader,
          authHeaderPrefix: authHeader?.substring(0, 10) || "none"
        }
      );
      return res.status(401).json({
        error: "Unauthorized",
        code: "INVALID_AUTH",
        message: "Invalid or missing AGENT_SECRET_KEY"
      });
    }

    // Log incoming request (after auth succeeds)
    console.log(`[AgentAPI] ✅ Authenticated feedback: sessionId=${sessionId}, score=${data?.score}, sections=${data?.details?.section_scores?.length || 0}`);

    // 2. Validate Request Body
    if (!sessionId || !data) {
      return res.status(400).json({
        error: "Missing required fields: sessionId and data",
        code: "INVALID_REQUEST",
      });
    }

    // Validate sessionId format (must be UUID)
    if (!isValidUUID(sessionId)) {
      return res.status(400).json({
        error: "Invalid sessionId format. Expected UUID.",
        code: "INVALID_SESSION_ID",
      });
    }

    // Validate data structure
    if (typeof data !== "object" || data === null) {
      return res.status(400).json({
        error: "Invalid data format. Expected object with score, summary, details, and transcript",
        code: "INVALID_DATA_FORMAT",
      });
    }

    try {
      // 3. Check if session exists first
      const { data: existingSession, error: fetchError } = await supabase
        .from("interview_sessions")
        .select("id, status, ended_at")
        .eq("id", sessionId)
        .single();

      if (fetchError || !existingSession) {
        console.error("[AgentAPI] Session not found:", sessionId);
        return res.status(404).json({
          error: "Session not found",
          code: "SESSION_NOT_FOUND",
        });
      }

      // 4. Update Database with Feedback and Transcript
      // Always update feedback even if session already ended (user may have clicked End)
      // This ensures we capture the AI evaluation regardless of timing
      const updateData: Record<string, unknown> = {
        score_overall: data.score ?? null,
        feedback_summary: data.summary || "Interview completed.",
        feedback_details: data.details || { strengths: [], weaknesses: [] },
        transcript: data.transcript || [],
      };

      // Only update status and ended_at if session is still active
      if (existingSession.status === "active") {
        updateData.status = "completed";
        updateData.ended_at = new Date().toISOString();
      }

      const { error } = await supabase
        .from("interview_sessions")
        .update(updateData)
        .eq("id", sessionId);

      if (error) {
        console.error("[AgentAPI] Database error saving feedback:", error);
        throw error;
      }

      console.log(
        `[AgentAPI] Feedback saved for session ${sessionId}: score=${data.score}, status was ${existingSession.status}`
      );

      // Update user stats and check achievements
      const { data: sessionDetails } = await supabase
        .from("interview_sessions")
        .select("user_id, duration_minutes")
        .eq("id", sessionId)
        .single();

      if (sessionDetails?.user_id && data.score != null) {
        const durationSeconds = (sessionDetails.duration_minutes || 30) * 60;
        const skillScores = data.details?.skill_scores || {};

        try {
          await StatsService.updateStatsAfterInterview(
            sessionDetails.user_id,
            data.score,
            durationSeconds,
            skillScores
          );

          const newAchievements = await StatsService.checkAndAwardAchievements(
            sessionDetails.user_id
          );

          if (newAchievements.length > 0) {
            console.log(`[AgentAPI] User earned ${newAchievements.length} achievement(s)`);
          }
        } catch (statsError) {
          console.error("[AgentAPI] Stats update failed:", statsError);
        }
      }

      res.json({
        success: true,
        message: "Feedback saved successfully",
        session_id: sessionId,
      });
    } catch (err) {
      console.error("[AgentAPI] Failed to save feedback:", err);
      res.status(500).json({
        error: "Database error",
        code: "DB_ERROR",
        message: "Failed to save interview feedback",
      });
    }
  }
);

export default router;
