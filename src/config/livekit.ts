import { config } from "dotenv";

// Ensure env vars are loaded (safe even if already called elsewhere)
config();

interface LiveKitConfig {
  apiKey: string;
  apiSecret: string;
  wsUrl: string;
}

const getLiveKitConfig = (): LiveKitConfig => {
  const apiKey = process.env.LIVEKIT_API_KEY;
  const apiSecret = process.env.LIVEKIT_API_SECRET;
  const wsUrl = process.env.LIVEKIT_URL;

  if (!apiKey || !apiSecret || !wsUrl) {
    throw new Error(
      "LIVEKIT_API_KEY, LIVEKIT_API_SECRET, and LIVEKIT_WS_URL must be set"
    );
  }

  return {
    apiKey,
    apiSecret,
    wsUrl,
  };
};

export const livekitConfig = getLiveKitConfig();
