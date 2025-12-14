import type { Request, Response, NextFunction } from 'express';
import { timingSafeEqual } from 'crypto';

/**
 * Middleware for internal agent API authentication.
 * Used by Python agent to access internal endpoints under /agent/ route.
 * 
 * Security:
 * - Uses INTERNAL_API_KEY from environment
 * - Bearer token authentication
 * - Timing-safe comparison to prevent timing attacks
 */
export function requireAgentAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const authHeader = req.headers.authorization;
  const internalKey = process.env.INTERNAL_API_KEY;

  // Validate internal key exists
  if (!internalKey) {
    console.error('[AgentAuth] INTERNAL_API_KEY not configured in environment');
    return res.status(500).json({ 
      message: 'Server configuration error',
      code: 'INTERNAL_KEY_NOT_CONFIGURED'
    });
  }

  // Check authorization header
  if (!authHeader) {
    console.warn('[AgentAuth] Missing authorization header');
    return res.status(401).json({ 
      message: 'Missing authorization header',
      code: 'MISSING_AUTH_HEADER'
    });
  }

  // Extract token (Bearer <token>)
  const token = authHeader.replace('Bearer ', '');

  if (!token || token === authHeader) {
    console.warn('[AgentAuth] Invalid authorization format');
    return res.status(401).json({ 
      message: 'Invalid authorization format. Expected: Bearer <token>',
      code: 'INVALID_AUTH_FORMAT'
    });
  }

  // Timing-safe comparison to prevent timing attacks
  try {
    const tokenBuffer = Buffer.from(token);
    const keyBuffer = Buffer.from(internalKey);

    if (tokenBuffer.length !== keyBuffer.length) {
      console.warn('[AgentAuth] Invalid internal API key attempt (length mismatch)');
      return res.status(401).json({ 
        message: 'Unauthorized',
        code: 'INVALID_API_KEY'
      });
    }

    if (!timingSafeEqual(tokenBuffer, keyBuffer)) {
      console.warn('[AgentAuth] Invalid internal API key attempt', {
        ip: req.ip,
        path: req.path,
      });
      return res.status(401).json({ 
        message: 'Unauthorized',
        code: 'INVALID_API_KEY'
      });
    }

    // Log successful authentication
    console.log('[AgentAuth] Agent authenticated', {
      path: req.path,
      method: req.method,
      ip: req.ip,
    });

    next();
  } catch (error) {
    console.error('[AgentAuth] Error during authentication', error);
    return res.status(500).json({ 
      message: 'Authentication error',
      code: 'AUTH_ERROR'
    });
  }
}

/**
 * Middleware to log all agent API access for monitoring.
 */
export function logAgentAccess(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const startTime = Date.now();

  // Log request
  console.log('[AgentAPI] Request', {
    timestamp: new Date().toISOString(),
    method: req.method,
    path: req.path,
    sessionId: req.params.sessionId || req.body?.sessionId,
    ip: req.ip,
  });

  // Log response
  res.on('finish', () => {
    const duration = Date.now() - startTime;
    console.log('[AgentAPI] Response', {
      timestamp: new Date().toISOString(),
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      duration: `${duration}ms`,
    });
  });

  next();
}
