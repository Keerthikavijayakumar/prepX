import { supabase } from "../config/supabase.js";
import {
  INTERVIEW_CONFIG,
  calculateServerEndTime,
  isSessionExpired,
} from "../config/interview.js";
import { LiveKitService, type LiveKitTokenResult } from "./livekitService.js";
import type { ResumeData } from "../types/resume.js";

// ============================================================================
// Types
// ============================================================================

export type SessionStatus = "active" | "completed" | "ended_early" | "timeout";
export type EndReason = "natural" | "user_ended" | "timeout" | "error";

export interface InterviewConfig {
  interview_type: "technical" | "behavioral" | "mixed";
  duration_minutes: 15 | 30;
  target_role: string;
  target_company: string | null;
  job_description: string | null;
}

export interface InterviewSession {
  id: string; // Format: ABC-123-XYZ (from config)
  user_id: string;
  status: SessionStatus;
  start_time: string;
  server_end_time: string;
  end_time: string | null;
  end_reason: EndReason | null;
  livekit_room_name: string; // Format: INTERVIEW-ABC-123-XYZ (from config)
  score_overall: number | null;
  summary: string | null;
  created_at: string;
  updated_at: string;
}

export interface StartSessionResult {
  success: boolean;
  error?: string;
  message?: string;
  session?: {
    id: string;
    room_name: string;
    status: SessionStatus;
    start_time: string;
    server_end_time: string;
  };
  livekit?: LiveKitTokenResult;
  existingSessionId?: string;
}

// ============================================================================
// Utilities (using config)
// ============================================================================

function generateSessionId(): string {
  const { SEGMENTS, CHARS_PER_SEGMENT, CHARSET, SEPARATOR } =
    INTERVIEW_CONFIG.SESSION_ID;

  const segments: string[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    let segment = "";
    for (let j = 0; j < CHARS_PER_SEGMENT; j++) {
      segment += CHARSET.charAt(Math.floor(Math.random() * CHARSET.length));
    }
    segments.push(segment);
  }

  return segments.join(SEPARATOR);
}

function generateRoomName(sessionId: string): string {
  const { PREFIX, SEPARATOR } = INTERVIEW_CONFIG.ROOM_NAME;
  return `${PREFIX}${SEPARATOR}${sessionId}`;
}

// ============================================================================
// Interview Service
// ============================================================================

export class InterviewService {
  /**
   * Increment completed interviews count for a user (atomic DB function)
   */
  private static async incrementCompletedInterviews(
    userId: string
  ): Promise<void> {
    const { error } = await supabase.rpc("increment_completed_interviews", {
      user_id: userId,
    });

    if (error) {
      console.error("Failed to increment completed_interviews_count:", error);
    }
  }

  /**
   * Check if user can start interview
   */
  static async checkEligibility(userId: string): Promise<StartSessionResult> {
    // 1. Check resume and beta count
    const { data: userData, error: userError } = await supabase
      .from("users")
      .select("resume_id, completed_interviews_count")
      .eq("id", userId)
      .single();
    if (userError || !userData) {
      return {
        success: false,
        error: "USER_NOT_FOUND",
        message: "User not found",
      };
    }

    if (!(userData as any).resume_id) {
      return {
        success: false,
        error: "NO_RESUME",
        message: "Upload a resume to start interview",
      };
    }

    // 2. Check beta limit using count (from config)
    const completedCount = (userData as any).completed_interviews_count || 0;
    if (completedCount >= INTERVIEW_CONFIG.BETA_INTERVIEWS_PER_USER) {
      return {
        success: false,
        error: "BETA_LIMIT",
        message: `You have completed ${completedCount} interview(s). Beta limit is ${INTERVIEW_CONFIG.BETA_INTERVIEWS_PER_USER}.`,
      };
    }

    // 3. Check for existing active session (from config)
    const { data: activeSession } = await supabase
      .from("interview_sessions")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "active")
      .single();

    if (activeSession) {
      return {
        success: false,
        error: "ACTIVE_SESSION_EXISTS",
        message: `You already have an active session (limit: ${INTERVIEW_CONFIG.MAX_ACTIVE_SESSIONS_PER_USER})`,
        existingSessionId: (activeSession as any).id,
      };
    }

    // 4. Check global capacity (from config)
    const { count } = await supabase
      .from("interview_sessions")
      .select("*", { count: "exact", head: true })
      .eq("status", "active")
      .gt("server_end_time", new Date().toISOString());

    if (count && count >= INTERVIEW_CONFIG.MAX_CONCURRENT_INTERVIEWS) {
      return {
        success: false,
        error: "CAPACITY_FULL",
        message: `All interview slots are in use (${INTERVIEW_CONFIG.MAX_CONCURRENT_INTERVIEWS} max). Try again in a few minutes.`,
      };
    }

    return { success: true };
  }

  /**
   * Generate unique session ID with retry logic (uses config)
   */
  private static async generateUniqueSessionId(): Promise<string | null> {
    const maxRetries = INTERVIEW_CONFIG.SESSION_ID_GENERATION_RETRIES;

    for (let i = 0; i < maxRetries; i++) {
      const sessionId = generateSessionId();

      const { data } = await supabase
        .from("interview_sessions")
        .select("id")
        .eq("id", sessionId)
        .single();

      if (!data) {
        return sessionId; // Unique ID found
      }

      console.log(
        `Session ID collision: ${sessionId}, retrying (${
          i + 1
        }/${maxRetries})...`
      );
    }

    return null; // Failed after all retries
  }

  /**
   * Start new interview session (with auto-retry, uses config)
   */
  static async startSession(
    userId: string,
    config: InterviewConfig,
    retryCount = 0
  ): Promise<StartSessionResult> {
    const maxRetries = INTERVIEW_CONFIG.SESSION_CREATION_RETRIES;

    // Check eligibility first (includes resume and beta checks)
    const eligibility = await this.checkEligibility(userId);
    if (!eligibility.success) {
      return eligibility;
    }

    // Generate unique session ID with retry logic
    const sessionId = await this.generateUniqueSessionId();
    if (!sessionId) {
      // Auto-retry if we haven't exceeded max retries
      if (retryCount < maxRetries) {
        console.log(
          `Retrying session creation (attempt ${
            retryCount + 1
          }/${maxRetries})...`
        );
        return this.startSession(userId, config, retryCount + 1);
      }

      return {
        success: false,
        error: "ID_GENERATION_FAILED",
        message: "Failed to generate unique session ID. Please try again.",
      };
    }

    const roomName = generateRoomName(sessionId);
    const startTime = new Date();
    const serverEndTime = new Date(startTime.getTime() + config.duration_minutes * 60 * 1000);

    // STEP 1: Generate LiveKit token FIRST (before creating session)
    // This ensures we only create DB entry if LiveKit room can be created
    let livekitToken: LiveKitTokenResult;
    try {
      // Get user email and resume_id for token generation
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("email, resume_id")
        .eq("id", userId)
        .single();

      if (userError) {
        console.error("Failed to fetch user info:", userError);
        return {
          success: false,
          error: "USER_FETCH_FAILED",
          message: "Failed to fetch user information. Please try again.",
        };
      }

      const userEmail = (userData as any)?.email || null;
      const resumeId = (userData as any)?.resume_id;

      let resumeData: ResumeData | null = null;
      let userName = userEmail?.split("@")[0] || "Candidate";

      if (resumeId) {
        const { data: resumeRow } = await supabase
          .from("resumes")
          .select("parsed_data")
          .eq("id", resumeId)
          .single();

        if (resumeRow?.parsed_data) {
          resumeData = resumeRow.parsed_data as unknown as ResumeData;
          // Try to extract name from resume data
          const basicInfo = resumeData.basic_info;
          if (basicInfo?.full_name) {
            userName = basicInfo.full_name;
          } else if (basicInfo?.first_name) {
            userName = basicInfo.first_name;
            if (basicInfo?.last_name) {
              userName += ` ${basicInfo.last_name}`;
            }
          }
        }
      }

      const metadata: Partial<import("./livekitService.js").AgentMetadata> = {
        userName,
        interviewType: config.interview_type,
        jobRole: config.target_role,
      };

      if (resumeData) {
        metadata.resumeData = resumeData;
      }

      livekitToken = await LiveKitService.generateInterviewToken(
        userId,
        userEmail,
        sessionId,
        roomName,
        metadata
      );
    } catch (livekitError) {
      console.error("Failed to generate LiveKit token:", livekitError);

      return {
        success: false,
        error: "LIVEKIT_TOKEN_FAILED",
        message: "Failed to create interview room. Please try again.",
      };
    }

    // STEP 2: Create session in DB (only if LiveKit token was successful)
    const { data: session, error } = await supabase
      .from("interview_sessions")
      .insert({
        id: sessionId,
        user_id: userId,
        status: "active" as SessionStatus,
        start_time: startTime.toISOString(),
        server_end_time: serverEndTime.toISOString(),
        livekit_room_name: roomName,
        duration_minutes: config.duration_minutes,
        interview_type: config.interview_type,
        target_role: config.target_role,
        target_company: config.target_company,
        job_description: config.job_description,
        interview_config: {},
        agent_metadata: {},
        transcript: [],
      })
      .select()
      .single();

    if (error) {
      console.error("Failed to create session:", error);

      // Check if it's a duplicate key error (race condition)
      if ((error as any).code === "23505") {
        // Check if it's the unique active session constraint
        if (
          (error as any).constraint === "idx_unique_active_session_per_user"
        ) {
          return {
            success: false,
            error: "ACTIVE_SESSION_EXISTS",
            message: "You already have an active session. Please end it first.",
          };
        }

        // Session ID collision - Auto-retry
        if (retryCount < maxRetries) {
          console.log(
            `Session ID collision detected, retrying (attempt ${
              retryCount + 1
            }/${maxRetries})...`
          );
          return this.startSession(userId, config, retryCount + 1);
        }

        return {
          success: false,
          error: "DUPLICATE_SESSION",
          message: "Session ID conflict. Please try again.",
        };
      }

      return {
        success: false,
        error: "CREATE_FAILED",
        message: "Failed to create interview session",
      };
    }

    const created = session as any;

    return {
      success: true,
      session: {
        id: created.id,
        room_name: created.livekit_room_name,
        status: created.status,
        start_time: created.start_time,
        server_end_time: created.server_end_time,
      },
      livekit: livekitToken,
    };
  }

  /**
   * Get session with auto-timeout check (uses config helper)
   */
  static async getSession(
    sessionId: string,
    userId: string
  ): Promise<InterviewSession | null> {
    const { data: session, error } = await supabase
      .from("interview_sessions")
      .select("*")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .single();

    if (error || !session) {
      return null;
    }

    const s = session as InterviewSession;

    // Auto-timeout if expired (uses config helper)
    if (s.status === "active" && isSessionExpired(s.server_end_time)) {
      const updated = await this.timeoutSession(sessionId, userId);
      return updated || s;
    }

    return s;
  }

  /**
   * Auto-timeout expired session
   */
  static async timeoutSession(
    sessionId: string,
    userId: string
  ): Promise<InterviewSession | null> {
    const { data: session, error } = await supabase
      .from("interview_sessions")
      .update({
        status: "completed" as SessionStatus,
        end_time: new Date().toISOString(),
        end_reason: "natural" as EndReason,
      })
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("status", "active")
      .select()
      .single();

    if (!error && session) {
      await this.incrementCompletedInterviews(userId);
      return session as InterviewSession;
    }

    return null;
  }

  /**
   * Manually end session
   */
  static async endSession(
    sessionId: string,
    userId: string
  ): Promise<{ success: boolean; message: string }> {
    const { data: session, error } = await supabase
      .from("interview_sessions")
      .update({
        status: "ended_early" as SessionStatus,
        end_time: new Date().toISOString(),
        end_reason: "user_ended" as EndReason,
      })
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("status", "active")
      .select()
      .single();

    if (error || !session) {
      return {
        success: false,
        message: "Session not found or already ended",
      };
    }

    await this.incrementCompletedInterviews(userId);

    return {
      success: true,
      message: "Session ended successfully",
    };
  }

  /**
   * Enforce timeouts for all expired sessions (background job)
   */
  static async enforceTimeouts(): Promise<number> {
    const now = new Date().toISOString();

    const { data: expiredSessions } = await supabase
      .from("interview_sessions")
      .select("id, user_id")
      .eq("status", "active")
      .lte("server_end_time", now);

    if (!expiredSessions || expiredSessions.length === 0) {
      return 0;
    }

    const sessionIds = (expiredSessions as any[]).map((s) => s.id as string);

    // Update only if still active (prevents race condition with manual end)
    const { error } = await supabase
      .from("interview_sessions")
      .update({
        status: "completed" as SessionStatus,
        end_time: now,
        end_reason: "natural" as EndReason,
      })
      .in("id", sessionIds)
      .eq("status", "active"); // ← Critical: only update if still active

    if (error) {
      console.error("Failed to enforce timeouts:", error);
      return 0;
    }

    // Increment count for each unique user
    const userIds = [
      ...new Set((expiredSessions as any[]).map((s) => s.user_id as string)),
    ];
    for (const userId of userIds) {
      await this.incrementCompletedInterviews(userId);
    }

    return expiredSessions.length;
  }
}
