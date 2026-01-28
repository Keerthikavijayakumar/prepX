/**
 * Standardized API Response Utilities
 * 
 * Provides consistent response formatting across all endpoints.
 * Ensures uniform error codes and message structures.
 */

import type { Response } from "express";

// ============================================================================
// Types
// ============================================================================

export interface ApiSuccessResponse<T = unknown> {
  success: true;
  data?: T;
  message?: string;
}

export interface ApiErrorResponse {
  success: false;
  error: string;
  message: string;
  details?: unknown;
}

export type ApiResponse<T = unknown> = ApiSuccessResponse<T> | ApiErrorResponse;

// ============================================================================
// Error Codes
// ============================================================================

export const ErrorCodes = {
  // Authentication errors (401)
  UNAUTHORIZED: "UNAUTHORIZED",
  INVALID_TOKEN: "INVALID_TOKEN",
  MISSING_AUTH_HEADER: "MISSING_AUTH_HEADER",
  
  // Validation errors (400)
  VALIDATION_ERROR: "VALIDATION_ERROR",
  MISSING_REQUIRED_FIELDS: "MISSING_REQUIRED_FIELDS",
  INVALID_CONFIG: "INVALID_CONFIG",
  INVALID_SECTIONS: "INVALID_SECTIONS",
  INVALID_REQUEST: "INVALID_REQUEST",
  
  // Resource errors (404)
  NOT_FOUND: "NOT_FOUND",
  USER_NOT_FOUND: "USER_NOT_FOUND",
  SESSION_NOT_FOUND: "SESSION_NOT_FOUND",
  NO_RESUME: "NO_RESUME",
  
  // Business logic errors (400/409)
  ACTIVE_SESSION_EXISTS: "ACTIVE_SESSION_EXISTS",
  BETA_LIMIT: "BETA_LIMIT",
  CAPACITY_FULL: "CAPACITY_FULL",
  
  // Server errors (500)
  INTERNAL_ERROR: "INTERNAL_ERROR",
  DATABASE_ERROR: "DATABASE_ERROR",
  AI_ERROR: "AI_ERROR",
  LIVEKIT_ERROR: "LIVEKIT_ERROR",
} as const;

export type ErrorCode = typeof ErrorCodes[keyof typeof ErrorCodes];

// ============================================================================
// Response Helpers
// ============================================================================

/**
 * Send success response
 */
export function sendSuccess<T>(
  res: Response,
  data?: T,
  message?: string,
  statusCode = 200
): void {
  const response: ApiSuccessResponse<T> = { success: true };
  if (data !== undefined) response.data = data;
  if (message) response.message = message;
  res.status(statusCode).json(response);
}

/**
 * Send created response (201)
 */
export function sendCreated<T>(res: Response, data?: T, message?: string): void {
  sendSuccess(res, data, message, 201);
}

/**
 * Send error response
 */
export function sendError(
  res: Response,
  error: ErrorCode | string,
  message: string,
  statusCode = 400,
  details?: unknown
): void {
  const response: ApiErrorResponse = {
    success: false,
    error,
    message,
  };
  if (details !== undefined) response.details = details;
  res.status(statusCode).json(response);
}

/**
 * Send validation error (400)
 */
export function sendValidationError(
  res: Response,
  message: string,
  details?: unknown
): void {
  sendError(res, ErrorCodes.VALIDATION_ERROR, message, 400, details);
}

/**
 * Send unauthorized error (401)
 */
export function sendUnauthorized(res: Response, message = "Unauthorized"): void {
  sendError(res, ErrorCodes.UNAUTHORIZED, message, 401);
}

/**
 * Send not found error (404)
 */
export function sendNotFound(res: Response, message = "Resource not found"): void {
  sendError(res, ErrorCodes.NOT_FOUND, message, 404);
}

/**
 * Send internal server error (500)
 */
export function sendInternalError(
  res: Response,
  message = "Internal server error"
): void {
  sendError(res, ErrorCodes.INTERNAL_ERROR, message, 500);
}

/**
 * Send service unavailable error (503)
 */
export function sendServiceUnavailable(res: Response, message: string): void {
  sendError(res, ErrorCodes.CAPACITY_FULL, message, 503);
}

/**
 * Send rate limit error (429)
 */
export function sendRateLimitError(
  res: Response,
  retryAfter: number,
  maxRequests: number
): void {
  res.status(429).json({
    success: false,
    error: "RATE_LIMIT_EXCEEDED",
    message: `Too many requests. Maximum ${maxRequests} requests allowed.`,
    retryAfter,
  });
}
