/**
 * AI Gateway Client
 * 
 * Centralized AI service client using Vercel AI Gateway.
 * Supports multiple AI providers through a unified interface.
 */

import { generateText, createGateway } from "ai";

// ============================================================================
// Configuration
// ============================================================================

const API_KEY = process.env.AI_GATEWAY_API_KEY;

if (!API_KEY) {
  console.warn("[AI] AI_GATEWAY_API_KEY is not set. AI features will be disabled.");
}

// Create Vercel AI Gateway client (singleton)
const gateway = API_KEY ? createGateway({ apiKey: API_KEY }) : null;

// Default model configuration
const DEFAULT_MODEL = "xai/grok-4.1-fast-reasoning";

// ============================================================================
// Types
// ============================================================================

export type AIModelId = string;

export interface GenerateOptions {
  prompt: string;
  modelId?: AIModelId;
}

// ============================================================================
// Custom Error Class
// ============================================================================

export class AIError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly cause?: unknown
  ) {
    super(message);
    this.name = "AIError";
  }
}

// Error codes for AI operations
export const AIErrorCodes = {
  NOT_CONFIGURED: "AI_NOT_CONFIGURED",
  INVALID_RESPONSE: "AI_INVALID_RESPONSE",
  GENERATION_FAILED: "AI_GENERATION_FAILED",
  PARSE_ERROR: "AI_PARSE_ERROR",
} as const;

// ============================================================================
// Core Functions
// ============================================================================

/**
 * Check if AI client is configured and ready
 */
export function isAIConfigured(): boolean {
  return gateway !== null;
}

/**
 * Generate JSON from a prompt using AI
 * 
 * @param options - Generation options including prompt and optional model
 * @returns Parsed JSON object from AI response
 * @throws AIError if generation fails or response is invalid
 */
export async function generateJsonFromPrompt({
  prompt,
  modelId = DEFAULT_MODEL,
}: GenerateOptions): Promise<unknown> {
  if (!gateway) {
    throw new AIError(
      "AI Gateway is not configured. Please set AI_GATEWAY_API_KEY environment variable.",
      AIErrorCodes.NOT_CONFIGURED
    );
  }

  try {
    const { text } = await generateText({
      model: gateway(modelId),
      prompt,
    });

    // Extract JSON from response
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}") + 1;

    if (jsonStart === -1 || jsonEnd === 0) {
      console.error("[AI] No JSON found in response:", text.substring(0, 200));
      throw new AIError(
        "AI returned invalid response format - no JSON found",
        AIErrorCodes.INVALID_RESPONSE
      );
    }

    const jsonString = text.slice(jsonStart, jsonEnd);
    
    try {
      return JSON.parse(jsonString);
    } catch (parseError) {
      console.error("[AI] Failed to parse JSON:", jsonString.substring(0, 200));
      throw new AIError(
        "AI returned malformed JSON",
        AIErrorCodes.PARSE_ERROR,
        parseError
      );
    }
  } catch (err) {
    // Re-throw our own errors
    if (err instanceof AIError) {
      throw err;
    }

    // Wrap unexpected errors
    console.error("[AI] Generation error:", err);
    const message = err instanceof Error ? err.message : "Unknown error";
    throw new AIError(
      `AI generation failed: ${message}`,
      AIErrorCodes.GENERATION_FAILED,
      err
    );
  }
}

// ============================================================================
// Legacy Exports (for backward compatibility)
// ============================================================================

// Alias for backward compatibility with existing code
export { AIError as AIGatewayError };
