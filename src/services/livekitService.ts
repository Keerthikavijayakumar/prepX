import { AccessToken, type AccessTokenOptions } from "livekit-server-sdk";
import { RoomAgentDispatch, RoomConfiguration } from "@livekit/protocol";
import { livekitConfig } from "../config/livekit.js";
import type { AgentMetadata } from "../types/agentMetadata.js";

// ============================================================================
// Types
// ============================================================================

export interface LiveKitTokenResult {
  token: string;
  roomName: string;
  wsUrl: string;
}

/**
 * Metadata sent to LiveKit room for agent dispatch.
 * This is the full metadata object that gets JSON-stringified and sent to the agent.
 * 
 * The Python agent (panelflow-agent) parses this and extracts:
 * - agentMetadata.sections: Interview sections with weights
 * - agentMetadata.duration_seconds: Total interview duration
 * - agentMetadata.candidate_profile: Full resume data for context
 */
export interface LiveKitRoomMetadata {
  /** User's unique identifier */
  userId: string;
  /** User's email address */
  email: string | null;
  /** Interview session ID (UUID from database) */
  sessionId: string;
  /** Type of agent to dispatch */
  kind: "ai-interview";
  /** Display name for the candidate */
  userName?: string;
  /** Interview difficulty level */
  complexity?: "beginner" | "intermediate" | "advanced";
  /** Target job role for the interview */
  jobRole?: string;
  /** LiveKit room name */
  roomName?: string;
  /** Target company (optional context) */
  targetCompany?: string | null;
  /** Job description (optional context) */
  jobDescription?: string | null;
  /** Interview duration in minutes */
  durationMinutes?: number;
  /** 
   * Core agent configuration - parsed by Python agent.
   * Contains sections, duration_seconds, and candidate_profile.
   * @see AgentMetadata in types/agentMetadata.ts
   */
  agentMetadata?: AgentMetadata;
}

export class LiveKitService {
  /**
   * Generate a LiveKit access token for interview rooms with AI agent dispatch
   */
  static async generateInterviewToken(
    userId: string,
    email: string | null,
    sessionId: string,
    roomName: string,
    metadata: Partial<LiveKitRoomMetadata> = {}
  ): Promise<LiveKitTokenResult> {
    const options: AccessTokenOptions = {
      identity: userId,
    };
    if (email) {
      options.name = email;
    }

    const token = new AccessToken(
      livekitConfig.apiKey,
      livekitConfig.apiSecret,
      options
    );

    token.addGrant({
      room: roomName,
      roomJoin: true,
      canPublish: true,
      canSubscribe: true,
    });

    // Dispatch AI interviewer for interview rooms
    const roomMetadata: LiveKitRoomMetadata = {
      userId,
      email: email ?? null,
      sessionId,
      kind: "ai-interview",
      ...metadata,
    };

    const agentName = process.env.AGENT_NAME || "talentflow-interview-agent";

    token.roomConfig = new RoomConfiguration({
      agents: [
        new RoomAgentDispatch({
          agentName, // Agent name from environment variables
          metadata: JSON.stringify(roomMetadata),
        }),
      ],
    });

    const jwt = await token.toJwt();

    return {
      token: jwt,
      roomName,
      wsUrl: livekitConfig.wsUrl,
    };
  }
}
