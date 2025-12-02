import { GoogleGenerativeAI } from "@google/generative-ai";

const apiKey = process.env.GEMINI_API_KEY;

if (!apiKey) {
  console.warn("GEMINI_API_KEY is not set. Gemini calls will be disabled.");
}

const genAI = apiKey ? new GoogleGenerativeAI(apiKey) : null;

export type GeminiModelId = string;

export async function generateJsonFromPrompt({
  prompt,
  modelId = "gemini-2.5-flash",
}: {
  prompt: string;
  modelId?: GeminiModelId;
}): Promise<unknown> {
  if (!genAI) {
    return null;
  }

  const model = genAI.getGenerativeModel({ model: modelId });
  const result = await model.generateContent(prompt);
  const text = result.response.text();

  try {
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}") + 1;
    const jsonString = text.slice(jsonStart, jsonEnd);
    return JSON.parse(jsonString);
  } catch (err) {
    console.error("❌ JSON parse error:", text);
    return { error: "Invalid JSON returned by Gemini" };
  }
}
