import { Router } from "express";
import { healthRouter } from "./health.js";
import { meRouter } from "./me.js";
import { livekitRouter } from "./livekit.js";
import { resumesRouter } from "./resumes.js";
import { profileRouter } from "./profile.js";
import { interviewsRouter } from "./interviews.js";
import agentRouter from "./agent.js";
import statsRouter from "./stats.js";

const router = Router();

// Health check routes
router.use("/api/health", healthRouter);

// Authenticated user routes
router.use("/api/me", meRouter);

// LiveKit routes
router.use("/api/livekit", livekitRouter);

// Resume upload and parsing routes
router.use("/api/resume", resumesRouter);

// Profile routes (user profile data from users table)
router.use("/api/profile", profileRouter);

// Interview session routes
router.use("/api/interviews", interviewsRouter);

// Stats and achievements routes
router.use("/api/stats", statsRouter);

// Agent API routes (internal, authenticated with INTERNAL_API_KEY)
router.use("/api/agent", agentRouter);

export { router as mainRouter };
