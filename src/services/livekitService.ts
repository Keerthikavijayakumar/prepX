import { AccessToken, type AccessTokenOptions } from "livekit-server-sdk";
import { RoomAgentDispatch, RoomConfiguration } from "@livekit/protocol";
import { livekitConfig } from "../config/livekit.js";
import type { ResumeData } from "../types/resume.js";

export interface LiveKitTokenResult {
  token: string;
  roomName: string;
  wsUrl: string;
}

export interface AgentMetadata {
  userId: string;
  email: string | null;
  sessionId: string;
  kind: string;
  userName?: string;
  resumeData?: ResumeData;
  complexity?: "beginner" | "intermediate" | "advanced";
  jobRole?: string;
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
    metadata: Partial<AgentMetadata> = {}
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
    const agentMetadata: AgentMetadata = {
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
          metadata: JSON.stringify(agentMetadata),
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
