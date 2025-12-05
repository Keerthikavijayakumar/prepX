import { AccessToken, type AccessTokenOptions } from "livekit-server-sdk";
import { RoomAgentDispatch, RoomConfiguration } from "@livekit/protocol";
import { livekitConfig } from "../config/livekit.js";

export interface LiveKitTokenResult {
  token: string;
  roomName: string;
  wsUrl: string;
}

export class LiveKitService {
  /**
   * Generate a LiveKit access token for interview rooms with AI agent dispatch
   */
  static async generateInterviewToken(
    userId: string,
    email: string | null,
    sessionId: string,
    roomName: string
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
    token.roomConfig = new RoomConfiguration({
      agents: [
        new RoomAgentDispatch({
          agentName: "ai-interviewer", // must match WorkerOptions.agentName
          metadata: JSON.stringify({
            userId,
            email: email ?? null,
            sessionId,
            kind: "ai-interview",
          }),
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
