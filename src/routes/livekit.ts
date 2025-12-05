import { Router } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimiters } from "../middleware/rateLimit.js";
import { INTERVIEW_CONFIG } from "../config/interview.js";
import { InterviewService } from "../services/interviewService.js";
import { LiveKitService } from "../services/livekitService.js";

const router = Router();

/**
 * Issue a LiveKit access token for interview room reconnection/refresh
 *
 * Use cases:
 * - Token refresh for existing interview sessions
 * - Reconnection scenarios (e.g., page refresh)
 *
 * Note: For starting new interviews, use POST /api/interviews/start instead,
 * which creates the session and returns the token atomically.
 */
router.post(
  "/token",
  requireAuth,
  rateLimiters.getLiveKitToken,
  async (req: AuthenticatedRequest, res) => {
    try {
      const { roomName, sessionId } = req.body as {
        roomName?: string;
        sessionId?: string;
      };

      if (!roomName || typeof roomName !== "string") {
        res.status(400).json({ message: "roomName is required" });
        return;
      }

      if (!sessionId || typeof sessionId !== "string") {
        res.status(400).json({ message: "sessionId is required" });
        return;
      }

      const user = req.user;
      if (!user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const { PREFIX, SEPARATOR } = INTERVIEW_CONFIG.ROOM_NAME;
      const interviewPrefix = `${PREFIX}${SEPARATOR}`; // e.g. INTERVIEW-

      // Validate that this is an interview room
      if (!roomName.startsWith(interviewPrefix)) {
        res.status(400).json({ message: "Invalid room name format" });
        return;
      }

      // Validate roomName matches sessionId (security check)
      const expectedRoomName = `${interviewPrefix}${sessionId}`;
      if (roomName !== expectedRoomName) {
        res.status(400).json({
          message: "Room name does not match session ID",
          expected: expectedRoomName,
          received: roomName,
        });
        return;
      }

      // Validate session status
      const session = await InterviewService.getSession(sessionId, user.id);

      if (!session) {
        res.status(404).json({ message: "Interview session not found" });
        return;
      }

      if (session.status !== "active") {
        res.status(403).json({
          message: "Interview session has ended",
          status: session.status,
        });
        return;
      }

      // Generate token for interview room (with AI agent)
      const tokenResult = await LiveKitService.generateInterviewToken(
        user.id,
        user.email ?? null,
        sessionId,
        roomName
      );

      res.json(tokenResult);
    } catch (error) {
      console.error("LiveKit token error:", error);
      res.status(500).json({ message: "Failed to create LiveKit token" });
    }
  }
);

export { router as livekitRouter };
