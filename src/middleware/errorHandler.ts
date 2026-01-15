import type { ErrorRequestHandler } from "express";

/**
 * Centralized Error Handler
 * 
 * Handles all unhandled errors in the application.
 * Sanitizes error messages in production to avoid leaking sensitive info.
 */

interface AppError extends Error {
  status?: number;
  code?: string;
  expose?: boolean;
}

const isProduction = process.env.NODE_ENV === "production";

export const errorHandler: ErrorRequestHandler = (err: AppError, req, res, _next) => {
  // Log error with context
  console.error("[Error]", {
    message: err.message,
    code: err.code,
    status: err.status,
    path: req.path,
    method: req.method,
    stack: isProduction ? undefined : err.stack,
  });

  // Don't send response if headers already sent
  if (res.headersSent) {
    return;
  }

  const status = err.status ?? 500;
  
  // In production, don't expose internal error details
  const message = status >= 500 && isProduction
    ? "Internal server error"
    : err.message ?? "Internal server error";

  res.status(status).json({
    success: false,
    error: err.code ?? "INTERNAL_ERROR",
    message,
  });
};
