/**
 * Interview System Configuration
 *
 * Centralized configuration for interview constraints and settings.
 * Modify these values to change system behavior without touching business logic.
 */

export const INTERVIEW_CONFIG = {
  /**
   * Maximum number of concurrent active interviews system-wide
   * @default 5
   */
  MAX_CONCURRENT_INTERVIEWS: Number(process.env.MAX_CONCURRENT_INTERVIEWS) || 5,

  /**
   * Maximum number of active sessions per user
   * @default 1
   */
  MAX_ACTIVE_SESSIONS_PER_USER: 1,

  /**
   * Interview duration in minutes
   * @default 30
   */
  INTERVIEW_DURATION_MINUTES:
    Number(process.env.INTERVIEW_DURATION_MINUTES) || 30,

  /**
   * Maximum number of interviews per user during beta
   * Uses completed_interviews_count column in users table
   * @default 1
   */
  BETA_INTERVIEWS_PER_USER: 5,

  /**
   * Session ID generation retry attempts
   * @default 5
   */
  SESSION_ID_GENERATION_RETRIES: 5,

  /**
   * Session creation retry attempts (for collision handling)
   * @default 3
   */
  SESSION_CREATION_RETRIES: 3,

  /**
   * Background job interval for timeout enforcement (milliseconds)
   * @default 60000 (1 minute)
   */
  TIMEOUT_ENFORCEMENT_INTERVAL_MS:
    Number(process.env.TIMEOUT_ENFORCEMENT_INTERVAL_MS) || 60000,

  /**
   * Session ID format configuration
   */
  SESSION_ID: {
    /**
     * Number of segments in session ID (e.g., ABC-123-XYZ has 3 segments)
     */
    SEGMENTS: 3,

    /**
     * Characters per segment
     */
    CHARS_PER_SEGMENT: 3,

    /**
     * Character set for session ID generation
     */
    CHARSET: "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789",

    /**
     * Separator between segments
     */
    SEPARATOR: "-",
  },

  /**
   * Room name configuration
   */
  ROOM_NAME: {
    /**
     * Prefix for interview room names
     */
    PREFIX: "INTERVIEW",

    /**
     * Separator between prefix and session ID
     */
    SEPARATOR: "-",
  },
} as const;

/**
 * Helper to get interview duration in milliseconds
 */
export function getInterviewDurationMs(): number {
  return INTERVIEW_CONFIG.INTERVIEW_DURATION_MINUTES * 60 * 1000;
}

/**
 * Helper to calculate server end time from start time
 */
export function calculateServerEndTime(startTime: Date): Date {
  return new Date(startTime.getTime() + getInterviewDurationMs());
}

/**
 * Helper to check if session has expired
 */
export function isSessionExpired(serverEndTime: Date | string): boolean {
  const endTime =
    typeof serverEndTime === "string" ? new Date(serverEndTime) : serverEndTime;
  return new Date() >= endTime;
}

/**
 * Helper to get remaining time in seconds
 */
export function getRemainingSeconds(serverEndTime: Date | string): number {
  const endTime =
    typeof serverEndTime === "string" ? new Date(serverEndTime) : serverEndTime;
  const remaining = Math.max(
    0,
    Math.floor((endTime.getTime() - Date.now()) / 1000)
  );
  return remaining;
}
