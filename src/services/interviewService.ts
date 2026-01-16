import { supabase } from "../config/supabase.js";
import {
  INTERVIEW_CONFIG,
  calculateServerEndTime,
  isSessionExpired,
} from "../config/interview.js";
import { LiveKitService, type LiveKitTokenResult } from "./livekitService.js";
import type { ResumeData } from "../types/resume.js";
import type { AgentMetadata, AgentSection } from "../types/agentMetadata.js";

// ============================================================================
// Types
// ============================================================================

export type SessionStatus = "active" | "completed" | "failed" | "timeout";
export type EndReason = "natural" | "user_ended" | "timeout" | "error";

export interface InterviewConfig {
  duration_minutes: 15 | 30;
  complexity: "beginner" | "intermediate" | "advanced";
  target_role: string;
  target_company: string | null;
  job_description: string | null;
  sections?: AgentSection[];
}

export interface InterviewSession {
  id: string; // UUID in the new schema
  user_id: string;
  status: SessionStatus;
  started_at: string;
  ended_at: string | null;
  room_name: string; // Format: INTERVIEW-ABC-123-XYZ (from config)
  score_overall: number | null;
  sections: AgentSection[] | null;
  feedback_summary: string | null;
  feedback_details: any | null;
  transcript: any | null;
  created_at: string;
  complexity: string;
  target_role: string | null;
  target_company: string | null;
  job_description: string | null;
  duration_minutes: number;
}

export interface StartSessionResult {
  success: boolean;
  error?: string;
  message?: string;
  session?: {
    id: string;
    room_name: string;
    status: SessionStatus;
    started_at: string;
  };
  livekit?: LiveKitTokenResult;
  existingSessionId?: string;
}

// ============================================================================
// Interview Service
// ============================================================================

export class InterviewService {
  // Removed the formatCandidateProfile method as we're now directly using the parsed resume data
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
      .eq("status", "active");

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
   * Generate unique room ID in custom format (ABC-123-XYZ)
   * Used for LiveKit room names
   */
  private static async generateUniqueRoomId(): Promise<string | null> {
    const maxRetries = INTERVIEW_CONFIG.SESSION_ID_GENERATION_RETRIES;

    for (let i = 0; i < maxRetries; i++) {
      // Generate custom ID format
      const { SEGMENTS, CHARS_PER_SEGMENT, CHARSET, SEPARATOR } =
        INTERVIEW_CONFIG.SESSION_ID;

      const segments: string[] = [];
      for (let j = 0; j < SEGMENTS; j++) {
        let segment = "";
        for (let k = 0; k < CHARS_PER_SEGMENT; k++) {
          segment += CHARSET.charAt(Math.floor(Math.random() * CHARSET.length));
        }
        segments.push(segment);
      }

      const roomId = segments.join(SEPARATOR);
      const roomName = `INTERVIEW-${roomId}`;

      // Check if room name already exists
      const { data } = await supabase
        .from("interview_sessions")
        .select("id")
        .eq("room_name", roomName)
        .single();

      if (!data) {
        return roomName; // Unique room name found
      }

      console.log(
        `Room name collision: ${roomName}, retrying (${i + 1}/${maxRetries})...`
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

    // Generate unique room name in custom format (INTERVIEW-ABC-123-XYZ)
    const roomName = await this.generateUniqueRoomId();
    if (!roomName) {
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
        error: "ROOM_GENERATION_FAILED",
        message: "Failed to generate unique room name. Please try again.",
      };
    }

    const startTime = new Date();
    // Session ID will be auto-generated by PostgreSQL as UUID

    // STEP 1: Prepare metadata and user info
    let metadata: any; // Declare metadata outside try block
    let userName: string;
    let userEmail: string | null;
    let resumeData: ResumeData | null = null;
    let sections: AgentSection[] = []; // Declare sections outside try block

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

      userEmail = (userData as any)?.email || null;
      const resumeId = (userData as any)?.resume_id;
      userName = userEmail?.split("@")[0] || "Candidate";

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

      // Use custom sections if provided, otherwise use defaults
      sections = config.sections && config.sections.length > 0
        ? config.sections
        : [
            {
              name: "Technical Background",
              weight: 0.5,
              min_questions: 3,
              max_questions: 8
            },
            {
              name: "Problem Solving",
              weight: 0.5,
              min_questions: 3,
              max_questions: 6
            }
          ];
      
      // Create agent metadata - directly use the parsed resume data as candidate profile
      const agentMetadata: AgentMetadata = {
        sections,
        duration_seconds: config.duration_minutes * 60,
        candidate_profile: resumeData as any // Directly use the parsed resume data
      };
      
      // Prepare metadata for agent (will add sessionId after DB insert)
      metadata = {
        userName,
        complexity: config.complexity,
        jobRole: config.target_role,
        roomName, // Add room name to metadata
        targetCompany: config.target_company,
        jobDescription: config.job_description,
        durationMinutes: config.duration_minutes,
        agentMetadata: agentMetadata
      };
    } catch (userFetchError) {
      console.error("Failed to fetch user info:", userFetchError);

      return {
        success: false,
        error: "USER_FETCH_FAILED",
        message: "Failed to fetch user information. Please try again.",
      };
    }

    // STEP 2: Create session in DB (only if LiveKit token was successful)
    // Let PostgreSQL generate the UUID automatically
    const { data: session, error } = await supabase
      .from("interview_sessions")
      .insert({
        user_id: userId,
        status: "active" as SessionStatus,
        started_at: startTime.toISOString(),
        room_name: roomName,
        duration_minutes: config.duration_minutes,
        complexity: config.complexity,
        target_role: config.target_role,
        target_company: config.target_company,
        job_description: config.job_description?.substring(0, 1500) || null, // Truncate to 1500 chars
        sections: sections, // Store the interview plan sections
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

        // Room name collision (very unlikely) - Auto-retry
        if (retryCount < maxRetries) {
          console.log(
            `Room name collision detected, retrying (attempt ${
              retryCount + 1
            }/${maxRetries})...`
          );
          return this.startSession(userId, config, retryCount + 1);
        }

        return {
          success: false,
          error: "DUPLICATE_ROOM",
          message: "Room name conflict. Please try again.",
        };
      }

      return {
        success: false,
        error: "CREATE_FAILED",
        message: "Failed to create interview session",
      };
    }

    const created = session as any;
    const sessionId = created.id; // UUID from database

    console.log(
      `Session created with ID ${sessionId} and room name ${created.room_name}`
    );

    // STEP 3: Generate LiveKit token with actual session ID
    let livekitToken: LiveKitTokenResult;
    try {
      // Add sessionId to metadata
      metadata.sessionId = sessionId;

      livekitToken = await LiveKitService.generateInterviewToken(
        userId,
        userEmail,
        sessionId, // Use actual UUID as sessionId
        roomName,
        metadata
      );
    } catch (livekitError) {
      console.error("Failed to generate LiveKit token:", livekitError);

      // Rollback: Delete the created session
      await supabase.from("interview_sessions").delete().eq("id", sessionId);

      return {
        success: false,
        error: "LIVEKIT_TOKEN_FAILED",
        message: "Failed to create interview room. Please try again.",
      };
    }

    return {
      success: true,
      session: {
        id: created.id,
        room_name: created.room_name,
        status: created.status,
        started_at: created.started_at,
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

    // Auto-timeout if expired (check if started more than duration_minutes ago)
    const sessionDuration = s.duration_minutes || 30; // Default to 30 if not set
    const expiryTime = new Date(
      new Date(s.started_at).getTime() + sessionDuration * 60 * 1000
    );
    if (s.status === "active" && new Date() > expiryTime) {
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
        ended_at: new Date().toISOString(),
        feedback_summary: "Session completed due to time expiration.",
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
   * Manually end session (user-initiated)
   * 
   * Sets status to "completed" with a flag indicating early termination.
   * The agent may still send feedback which will update the scores.
   */
  static async endSession(
    sessionId: string,
    userId: string
  ): Promise<{ success: boolean; message: string; sessionId?: string }> {
    // First get the session to calculate actual duration
    const { data: existingSession } = await supabase
      .from("interview_sessions")
      .select("started_at")
      .eq("id", sessionId)
      .eq("user_id", userId)
      .eq("status", "active")
      .single();

    if (!existingSession) {
      return {
        success: false,
        message: "Session not found or already ended",
      };
    }

    // Calculate actual duration
    const endedAt = new Date();
    const startedAt = new Date(existingSession.started_at);
    const actualDurationSeconds = Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000);

    const { data: session, error } = await supabase
      .from("interview_sessions")
      .update({
        status: "completed" as SessionStatus,
        ended_at: endedAt.toISOString(),
        actual_duration_seconds: actualDurationSeconds,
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
      message: "Interview completed successfully",
      sessionId: (session as any).id,
    };
  }

  /**
   * Get user's interview history (completed interviews)
   */
  static async getUserHistory(userId: string): Promise<InterviewSession[]> {
    const { data: sessions, error } = await supabase
      .from("interview_sessions")
      .select("id, status, started_at, ended_at, target_role, target_company, complexity, duration_minutes, score_overall, feedback_summary")
      .eq("user_id", userId)
      .neq("status", "active")
      .order("started_at", { ascending: false })
      .limit(20);

    if (error) {
      console.error("Failed to fetch interview history:", error);
      return [];
    }

    return (sessions || []) as InterviewSession[];
  }

  /**
   * Get user's interview history with pagination
   */
  static async getUserHistoryPaginated(
    userId: string,
    page: number = 1,
    limit: number = 10,
    status?: string
  ): Promise<{ interviews: Partial<InterviewSession>[]; total: number; page: number; limit: number; totalPages: number }> {
    const offset = (page - 1) * limit;

    // Build the query
    let query = supabase
      .from("interview_sessions")
      .select("id, status, started_at, ended_at, target_role, target_company, complexity, duration_minutes, score_overall, feedback_summary, actual_duration_seconds", { count: "exact" })
      .eq("user_id", userId)
      .neq("status", "active");

    // Filter by status if provided
    if (status && ["completed", "failed", "timeout"].includes(status)) {
      query = query.eq("status", status);
    }

    // Apply pagination and ordering
    const { data: sessions, error, count } = await query
      .order("started_at", { ascending: false })
      .range(offset, offset + limit - 1);

    if (error) {
      console.error("Failed to fetch paginated interview history:", error);
      return { interviews: [], total: 0, page, limit, totalPages: 0 };
    }

    const total = count || 0;
    const totalPages = Math.ceil(total / limit);

    return {
      interviews: (sessions || []) as Partial<InterviewSession>[],
      total,
      page,
      limit,
      totalPages,
    };
  }

  /**
   * Enforce timeouts for all expired sessions (background job)
   */
  static async enforceTimeouts(): Promise<number> {
    const now = new Date();
    const sixtyMinutesAgo = new Date(
      now.getTime() - 60 * 60 * 1000
    ).toISOString();

    const { data: expiredSessions } = await supabase
      .from("interview_sessions")
      .select("id, user_id")
      .eq("status", "active")
      .lte("started_at", sixtyMinutesAgo);

    if (!expiredSessions || expiredSessions.length === 0) {
      return 0;
    }

    const sessionIds = (expiredSessions as any[]).map((s) => s.id as string);

    // Update only if still active (prevents race condition with manual end)
    const { error } = await supabase
      .from("interview_sessions")
      .update({
        status: "timeout" as SessionStatus,
        ended_at: new Date().toISOString(),
        feedback_summary:
          "Session timed out due to inactivity or system error.",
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
