import type { Request, Response, NextFunction } from "express";
import type { AuthenticatedRequest } from "./auth.js";
import { supabase } from "../config/supabase.js";

interface RateLimitConfig {
  maxRequests: number;
  windowSeconds: number;
  endpoint: string;
}

/**
 * Rate limiting middleware using Supabase function
 *
 * Usage:
 * router.post("/start", requireAuth, rateLimit({ maxRequests: 3, windowSeconds: 60, endpoint: "/start" }), handler);
 */
export function rateLimit(config: RateLimitConfig) {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      const authReq = req as AuthenticatedRequest;
      const userId = authReq.user?.id;

      if (!userId) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      // Call database function to check rate limit
      const { data, error } = await supabase.rpc("check_rate_limit", {
        p_user_id: userId,
        p_endpoint: config.endpoint,
        p_max_requests: config.maxRequests,
        p_window_seconds: config.windowSeconds,
      });

      if (error) {
        console.error("Rate limit check error:", error);
        // On error, allow request (fail open)
        next();
        return;
      }

      // data is boolean: true if under limit, false if over limit
      if (data === false) {
        res.status(429).json({
          message: `Too many requests. Maximum ${config.maxRequests} requests per ${config.windowSeconds} seconds.`,
          retryAfter: config.windowSeconds,
        });
        return;
      }

      next();
    } catch (error) {
      console.error("Rate limit middleware error:", error);
      // On error, allow request (fail open)
      next();
    }
  };
}

/**
 * Pre-configured rate limiters for common endpoints
 */
export const rateLimiters = {
  // Start interview: 3 requests per minute
  startInterview: rateLimit({
    maxRequests: 3,
    windowSeconds: 60,
    endpoint: "/api/interviews/start",
  }),

  // Check eligibility: 10 requests per minute
  checkEligibility: rateLimit({
    maxRequests: 10,
    windowSeconds: 60,
    endpoint: "/api/interviews/eligibility",
  }),

  // Get LiveKit token: 20 requests per minute (for reconnections)
  getLiveKitToken: rateLimit({
    maxRequests: 20,
    windowSeconds: 60,
    endpoint: "/api/livekit/token",
  }),
};
