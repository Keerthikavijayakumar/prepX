
import type { Request, Response, NextFunction } from 'express';
import { supabase } from '../config/supabase.js';

export interface AuthenticatedUser {
  id: string;
  email?: string;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthenticatedUser;
}

/**
 * Ensure user exists in public.users table.
 * This syncs auth.users with public.users on every authenticated request.
 * Uses upsert to create or update user record.
 */
async function ensureUserExists(
  userId: string,
  email?: string,
  name?: string
): Promise<void> {
  try {
    const { error } = await supabase
      .from('users')
      .upsert(
        {
          id: userId,
          email: email || 'unknown@example.com',
          name: name || email?.split('@')[0] || 'User',
        },
        {
          onConflict: 'id',
          ignoreDuplicates: false, // Update existing records
        }
      );

    if (error) {
      console.error('[Auth] Failed to sync user to public.users:', error);
      // Don't throw - allow request to continue even if sync fails
    }
  } catch (err) {
    console.error('[Auth] Error syncing user:', err);
    // Don't throw - allow request to continue
  }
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

    // Ensure user exists in public.users table
    // This syncs auth.users with public.users
    await ensureUserExists(data.user.id, data.user.email, data.user.user_metadata?.name);

    req.user = user;

    next();
  } catch (err) {
    console.error('Auth error:', err);
    res.status(500).json({ message: 'Authentication failed' });
  }
};

