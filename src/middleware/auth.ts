
import type { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase.js';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

// Minimal Supabase JWT auth middleware
export const requireAuth = async (
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ message: 'Missing or invalid Authorization header' });
      return;
    }

    const token = authHeader.slice('Bearer '.length).trim();

    const { data, error } = await supabase.auth.getUser(token);

    if (error || !data?.user) {
      res.status(401).json({ message: 'Invalid or expired token' });
      return;
    }

    const user: AuthenticatedUser = { id: data.user.id };
    if (data.user.email) {
      user.email = data.user.email;
    }

    req.user = user;

    next();
  } catch (err) {
    console.error('Auth error:', err);
    res.status(500).json({ message: 'Authentication failed' });
  }
};

