/**
 * Configuration Module
 * 
 * Central export point for all configuration modules.
 * Import from this file for consistent config access.
 */

import { config } from 'dotenv';

// Load environment variables early
config();

// ============================================================================
// App Configuration
// ============================================================================

export interface AppConfig {
  port: number;
  nodeEnv: string;
  isProduction: boolean;
  isDevelopment: boolean;
}

export const appConfig: AppConfig = {
  port: Number(process.env.PORT) || 4000,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProduction: process.env.NODE_ENV === 'production',
  isDevelopment: process.env.NODE_ENV === 'development',
};

// ============================================================================
// Re-export all configs for convenience
// ============================================================================

export { supabase } from './supabase.js';
export { livekitConfig } from './livekit.js';
export { INTERVIEW_CONFIG, getInterviewDurationMs, calculateServerEndTime, isSessionExpired, getRemainingSeconds } from './interview.js';