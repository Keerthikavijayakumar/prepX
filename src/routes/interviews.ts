import { Router } from "express";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimiters } from "../middleware/rateLimit.js";
import { InterviewService } from "../services/interviewService.js";
import { PlanService } from "../services/planService.js";

const router = Router();

// Generate interview plan using AI
router.post(
  "/plan",
  requireAuth,
  rateLimiters.checkEligibility, // Reuse eligibility rate limiter
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const {
        complexity,
        duration_minutes,
        target_role,
        target_company,
        job_description,
      } = req.body;

      // Validate required fields
      if (!complexity || !duration_minutes || !target_role) {
        res.status(400).json({
          success: false,
          error: "MISSING_REQUIRED_FIELDS",
          message: "complexity, duration_minutes, and target_role are required",
        });
        return;
      }

      // Validate complexity
      if (!["beginner", "intermediate", "advanced"].includes(complexity)) {
        res.status(400).json({
          success: false,
          error: "INVALID_CONFIG",
          message: "Invalid complexity. Must be beginner, intermediate, or advanced",
        });
        return;
      }

      // Validate duration
      if (![15, 30].includes(duration_minutes)) {
        res.status(400).json({
          success: false,
          error: "INVALID_CONFIG",
          message: "Duration must be 15 or 30 minutes",
        });
        return;
      }

      const result = await PlanService.generatePlan(userId, {
        complexity,
        duration_minutes,
        target_role: target_role.trim(),
        target_company: target_company?.trim() || null,
        job_description: job_description?.trim() || null,
      });

      if (!result.success) {
        res.status(400).json(result);
        return;
      }

      res.json(result);
    } catch (error) {
      console.error("Plan generation error:", error);
      res.status(500).json({ message: "Failed to generate interview plan" });
    }
  }
);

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

// Get user's interview history (MUST be before /:sessionId to avoid matching "history" as sessionId)
router.get(
  "/history",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const interviews = await InterviewService.getUserHistory(userId);
      res.json({ success: true, interviews });
    } catch (error) {
      console.error("Get history error:", error);
      res.status(500).json({ message: "Failed to get interview history" });
    }
  }
);

// Get user's interview history with pagination
router.get(
  "/history/paginated",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const userId = req.user!.id;
      const page = Math.max(1, parseInt(req.query.page as string) || 1);
      const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string) || 10));
      const status = req.query.status as string | undefined;

      const result = await InterviewService.getUserHistoryPaginated(userId, page, limit, status);
      res.json({ success: true, ...result });
    } catch (error) {
      console.error("Get paginated history error:", error);
      res.status(500).json({ message: "Failed to get interview history" });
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
      const {
        complexity,
        duration_minutes,
        target_role,
        target_company,
        job_description,
        sections,
      } = req.body;

      // Validate required fields
      if (!complexity || !duration_minutes || !target_role) {
        res.status(400).json({
          success: false,
          error: "MISSING_REQUIRED_FIELDS",
          message: "complexity, duration_minutes, and target_role are required",
        });
        return;
      }

      // Validate complexity
      if (!["beginner", "intermediate", "advanced"].includes(complexity)) {
        res.status(400).json({
          success: false,
          error: "INVALID_CONFIG",
          message:
            "Invalid complexity. Must be beginner, intermediate, or advanced",
        });
        return;
      }

      // Validate duration
      if (![15, 30].includes(duration_minutes)) {
        res.status(400).json({
          success: false,
          error: "INVALID_CONFIG",
          message: "Duration must be 15 or 30 minutes",
        });
        return;
      }

      // Validate sections if provided
      if (sections && Array.isArray(sections)) {
        const totalWeight = sections.reduce((sum: number, s: any) => sum + (s.weight || 0), 0);
        if (Math.abs(totalWeight - 1.0) > 0.1) {
          res.status(400).json({
            success: false,
            error: "INVALID_SECTIONS",
            message: "Section weights must sum to approximately 1.0",
          });
          return;
        }
      }

      const result = await InterviewService.startSession(userId, {
        complexity,
        duration_minutes,
        target_role: target_role.trim(),
        target_company: target_company?.trim() || null,
        job_description: job_description?.trim() || null,
        sections: sections || undefined,
      });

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
