import { Router } from 'express';
import { healthRouter } from './health.js';
import { meRouter } from './me.js';
import { livekitRouter } from './livekit.js';

const router = Router();

// Health check routes
router.use('/api/health', healthRouter);

// Authenticated user routes
router.use('/api/me', meRouter);

// LiveKit routes
router.use('/api/livekit', livekitRouter);

export { router as mainRouter };
