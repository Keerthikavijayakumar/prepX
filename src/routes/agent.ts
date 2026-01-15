import { Router } from "express";
import type { Request, Response } from "express";
import express from "express";
import { timingSafeEqual } from "crypto";
import { supabase } from "../config/supabase.js";
import { isValidUUID } from "../utils/validation.js";
import { StatsService } from "../services/statsService.js";

const router = Router();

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
        { ip: req.ip }
      );
      return res.status(401).json({
        error: "Unauthorized",
        code: "INVALID_AUTH",
      });
    }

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
        score_overall: data.score || null,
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
        `[AgentAPI] Feedback saved successfully for session ${sessionId} (status was: ${existingSession.status})`
      );

      // 5. Update user stats and check achievements (non-blocking)
      // Get session details for stats update
      const { data: sessionDetails } = await supabase
        .from("interview_sessions")
        .select("user_id, duration_minutes, complexity")
        .eq("id", sessionId)
        .single();

      if (sessionDetails?.user_id && data.score) {
        const durationSeconds = (sessionDetails.duration_minutes || 30) * 60;
        
        // Extract skill scores from feedback details if available
        const skillScores = data.details?.skill_scores || {};

        try {
          // Update stats
          await StatsService.updateStatsAfterInterview(
            sessionDetails.user_id,
            data.score,
            durationSeconds,
            skillScores
          );

          // Check and award achievements
          const newAchievements = await StatsService.checkAndAwardAchievements(
            sessionDetails.user_id
          );

          if (newAchievements.length > 0) {
            console.log(
              `[AgentAPI] User ${sessionDetails.user_id} earned ${newAchievements.length} new achievement(s):`,
              newAchievements.map((a) => a.code)
            );
          }
        } catch (statsError) {
          // Log but don't fail the request - stats update is non-critical
          console.error("[AgentAPI] Failed to update stats:", statsError);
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
