import { Router } from "express";
import type { Request, Response } from "express";
import express from "express";
import { timingSafeEqual } from "crypto";
import { supabase } from "../config/supabase.js";
import { isValidUUID } from "../utils/validation.js";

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
      // 3. Update Database with Feedback and Transcript
      // sessionId should be the UUID from the database
      const { error } = await supabase
        .from("interview_sessions")
        .update({
          score_overall: data.score || null,
          feedback_summary: data.summary || "Evaluation generation failed.",
          feedback_details: data.details || { strengths: [], weaknesses: [] },
          transcript: data.transcript || [],
          status: "completed",
          ended_at: new Date().toISOString(),
        })
        .eq("id", sessionId);

      if (error) {
        console.error("[AgentAPI] Database error saving feedback:", error);
        throw error;
      }

      console.log(
        `[AgentAPI] Feedback saved successfully for session ${sessionId}`
      );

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
