import { Router } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimiters } from "../middleware/rateLimit.js";
import { InterviewService } from "../services/interviewService.js";

const router = Router();

// Check eligibility to start an interview
router.get(
  "/eligibility",
  requireAuth,
  rateLimiters.checkEligibility,
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const result = await InterviewService.checkEligibility(userId);

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.json(result);
    } catch (error) {
      console.error("Eligibility check error:", error);
      res.status(500).json({ message: "Failed to check eligibility" });
    }
  }
);

// Start a new interview session
router.post(
  "/start",
  requireAuth,
  rateLimiters.startInterview,
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const result = await InterviewService.startSession(userId);

      if (!result.success) {
        const statusCode = result.error === "CAPACITY_FULL" ? 503 : 400;
        res.status(statusCode).json(result);
        return;
      }

      res.json(result);
    } catch (error) {
      console.error("Start session error:", error);
      res.status(500).json({ message: "Failed to start session" });
    }
  }
);

// Get a specific interview session
router.get(
  "/:sessionId",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const sessionId = req.params.sessionId as string;
      const userId = req.user!.id;

      const session = await InterviewService.getSession(sessionId, userId);

      if (!session) {
        res.status(404).json({ message: "Session not found" });
        return;
      }

      res.json(session);
    } catch (error) {
      console.error("Get session error:", error);
      res.status(500).json({ message: "Failed to get session" });
    }
  }
);

// End an active interview session
router.post(
  "/:sessionId/end",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const sessionId = req.params.sessionId as string;
      const userId = req.user!.id;

      const result = await InterviewService.endSession(sessionId, userId);

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.json(result);
    } catch (error) {
      console.error("End session error:", error);
      res.status(500).json({ message: "Failed to end session" });
    }
  }
);

export { router as interviewsRouter };
