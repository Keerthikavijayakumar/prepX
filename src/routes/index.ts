import { Router } from "express";
import { healthRouter } from "./health.js";
import { meRouter } from "./me.js";
import { livekitRouter } from "./livekit.js";
import { resumesRouter } from "./resumes.js";
import { interviewsRouter } from "./interviews.js";

const router = Router();

// Health check routes
router.use("/api/health", healthRouter);

// Authenticated user routes
router.use("/api/me", meRouter);

// LiveKit routes
router.use("/api/livekit", livekitRouter);

// Resume upload and parsing routes
router.use("/api/resume", resumesRouter);

// Interview routes
router.use("/api/interviews", interviewsRouter);

export { router as mainRouter };
