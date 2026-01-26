import { supabase } from "../config/supabase.js";
import { generateJsonFromPrompt, AIError } from "../utils/aiClient.js";
import type { AgentSection } from "../types/agentMetadata.js";
import type { ResumeData } from "../types/resume.js";

// ============================================================================
// Types
// ============================================================================

export interface PlanConfig {
  complexity: "beginner" | "intermediate" | "advanced";
  duration_minutes: 15 | 30;
  target_role: string;
  target_company?: string | null;
  job_description?: string | null;
}

export interface InterviewPlan {
  sections: AgentSection[];
  total_duration_seconds: number;
  estimated_questions: number;
}

export interface GeneratePlanResult {
  success: boolean;
  error?: string;
  message?: string;
  plan?: InterviewPlan;
}

// ============================================================================
// Plan Service
// ============================================================================

export class PlanService {
  /**
   * Hardcoded sections for local development to save LLM costs
   */
  private static getLocalDevPlan(config: PlanConfig): InterviewPlan {
    const totalDurationSeconds = config.duration_minutes * 60;
    
    // Different plans based on complexity
    const plans: Record<string, AgentSection[]> = {
      beginner: [
        { name: "Introduction & Background", weight: 0.15, min_questions: 2, max_questions: 3 },
        { name: "Technical Fundamentals", weight: 0.45, min_questions: 3, max_questions: 5 },
        { name: "Problem Solving", weight: 0.25, min_questions: 2, max_questions: 4 },
        { name: "Behavioral Questions", weight: 0.15, min_questions: 1, max_questions: 2 },
      ],
      intermediate: [
        { name: "Introduction & Background", weight: 0.10, min_questions: 1, max_questions: 2 },
        { name: "Technical Deep Dive", weight: 0.40, min_questions: 3, max_questions: 5 },
        { name: "Problem Solving & Algorithms", weight: 0.30, min_questions: 2, max_questions: 4 },
        { name: "System Design Basics", weight: 0.20, min_questions: 1, max_questions: 3 },
      ],
      advanced: [
        { name: "Technical Architecture", weight: 0.35, min_questions: 2, max_questions: 4 },
        { name: "System Design", weight: 0.35, min_questions: 2, max_questions: 4 },
        { name: "Problem Solving & Trade-offs", weight: 0.20, min_questions: 2, max_questions: 3 },
        { name: "Leadership & Decision Making", weight: 0.10, min_questions: 1, max_questions: 2 },
      ],
    };

    const sections: AgentSection[] = plans[config.complexity] ?? plans.intermediate!;
    const estimatedQuestions = sections.reduce(
      (sum, s) => sum + Math.floor((s.min_questions + s.max_questions) / 2),
      0
    );

    return {
      sections: sections,
      total_duration_seconds: totalDurationSeconds,
      estimated_questions: estimatedQuestions,
    };
  }

  /**
   * Generate interview plan sections using Vercel AI Gateway (xai/grok-4.1-fast-reasoning)
   * Based on user's resume, target role, and interview configuration
   */
  static async generatePlan(
    userId: string,
    config: PlanConfig
  ): Promise<GeneratePlanResult> {
    try {
      // LOCAL DEV: Return hardcoded plan to save LLM costs
      // if (process.env.NODE_ENV === "development" || process.env.USE_LOCAL_PLAN === "true") {
      //   console.log("📋 Using hardcoded local plan (dev mode)");
      //   return {
      //     success: true,
      //     plan: this.getLocalDevPlan(config),
      //   };
      // }

      // 1. Fetch user's resume data for context
      const { data: userData, error: userError } = await supabase
        .from("users")
        .select("resume_id")
        .eq("id", userId)
        .single();

      if (userError || !userData?.resume_id) {
        return {
          success: false,
          error: "NO_RESUME",
          message: "Please upload a resume before generating an interview plan.",
        };
      }

      // 2. Get parsed resume data
      let resumeData: ResumeData | null = null;
      const { data: resumeRow } = await supabase
        .from("resumes")
        .select("parsed_data")
        .eq("id", userData.resume_id)
        .single();

      if (resumeRow?.parsed_data) {
        resumeData = resumeRow.parsed_data as unknown as ResumeData;
      }

      // 3. Build context for Gemini prompt
      const resumeContext = resumeData
        ? this.buildResumeContext(resumeData)
        : "No detailed resume information available.";

      const totalDurationSeconds = config.duration_minutes * 60;

      // 4. Generate plan using AI Gateway
      const prompt = this.buildPlanPrompt({
        config,
        resumeContext,
        totalDurationSeconds,
      });

      const result = await generateJsonFromPrompt({ prompt });

      // 5. Validate and normalize the response
      const plan = this.validateAndNormalizePlan(result, config);

      return {
        success: true,
        plan,
      };
    } catch (error) {
      console.error("Plan generation error:", error);
      
      // Return proper error instead of fallback data
      if (error instanceof AIError) {
        return {
          success: false,
          error: error.code,
          message: error.message,
        };
      }

      const message = error instanceof Error ? error.message : "Unknown error occurred";
      return {
        success: false,
        error: "PLAN_GENERATION_FAILED",
        message: `Failed to generate interview plan: ${message}`,
      };
    }
  }

  /**
   * Build resume context string for the prompt
   */
  private static buildResumeContext(resumeData: ResumeData): string {
    const parts: string[] = [];

    // Basic info and current role from work experience
    if (resumeData.basic_info?.summary) {
      parts.push(`Summary: ${resumeData.basic_info.summary.substring(0, 200)}`);
    }

    // Current role from most recent work experience
    if (resumeData.work_experience?.length) {
      const currentJob = resumeData.work_experience[0];
      if (currentJob?.job_title) {
        parts.push(`Current Role: ${currentJob.job_title} at ${currentJob.company || "N/A"}`);
      }
    }

    // Skills - extract skill names from ResumeSkill array
    if (resumeData.skills?.length) {
      const skillNames = resumeData.skills
        .slice(0, 15)
        .map((s) => s.name)
        .filter(Boolean);
      if (skillNames.length) {
        parts.push(`Skills: ${skillNames.join(", ")}`);
      }
    }

    // Experience summary
    if (resumeData.work_experience?.length) {
      const recentRoles = resumeData.work_experience
        .slice(0, 3)
        .map((exp) => `${exp.job_title} at ${exp.company}`)
        .join("; ");
      parts.push(`Recent Experience: ${recentRoles}`);
    }

    // Education
    if (resumeData.education?.length) {
      const degrees = resumeData.education
        .slice(0, 2)
        .map((edu) => `${edu.degree} in ${edu.field_of_study}`)
        .join("; ");
      parts.push(`Education: ${degrees}`);
    }

    return parts.join("\n");
  }

  /**
   * Build the Gemini prompt for plan generation
   */
  private static buildPlanPrompt({
    config,
    resumeContext,
    totalDurationSeconds,
  }: {
    config: PlanConfig;
    resumeContext: string;
    totalDurationSeconds: number;
  }): string {
    const complexityGuide = {
      beginner: "Focus on fundamental concepts, be supportive, include warm-up questions",
      intermediate: "Balance of technical depth and breadth, standard interview difficulty",
      advanced: "Deep technical questions, system design focus, edge cases and trade-offs",
    };

    return `You are an expert technical interview planner. Generate a structured interview plan based on the following inputs.

## Candidate Profile
${resumeContext}

## Interview Configuration
- Target Role: ${config.target_role}
- Target Company: ${config.target_company || "Not specified"}
- Difficulty Level: ${config.complexity} (${complexityGuide[config.complexity]})
- Total Duration: ${config.duration_minutes} minutes (${totalDurationSeconds} seconds)
${config.job_description ? `- Job Description:\n${config.job_description.substring(0, 1000)}` : ""}

## Instructions
Generate 2-5 interview sections with appropriate weights that sum to 1.0.
Each section should have:
- name: A descriptive name for the section
- weight: Portion of interview time (all weights must sum to 1.0)
- min_questions: Minimum number of questions (1-3)
- max_questions: Maximum number of questions (3-8)

Typical sections to consider based on role and difficulty:
- Introduction & Background (5-10% for beginners, optional for advanced)
- Technical Fundamentals (for beginner/intermediate)
- Problem Solving & Algorithms (core for all levels)
- System Design (for intermediate/advanced, especially senior roles)
- Behavioral & Leadership (important for senior roles)
- Domain-Specific Questions (based on job description)

## Output Format
Return ONLY valid JSON in this exact format:
{
  "sections": [
    {
      "name": "Section Name",
      "weight": 0.3,
      "min_questions": 2,
      "max_questions": 5
    }
  ],
  "estimated_questions": 8
}

Generate the interview plan now:`;
  }

  /**
   * Validate and normalize the Gemini response
   */
  private static validateAndNormalizePlan(
    result: unknown,
    config: PlanConfig
  ): InterviewPlan {
    const data = result as any;
    const totalDurationSeconds = config.duration_minutes * 60;

    // Validate sections array exists
    if (!data.sections || !Array.isArray(data.sections) || data.sections.length === 0) {
      throw new Error("AI returned invalid plan: no sections found");
    }

    // Validate and normalize each section
    const sections: AgentSection[] = data.sections
      .filter((s: any) => s.name && typeof s.weight === "number")
      .map((s: any) => ({
        name: String(s.name).substring(0, 100),
        weight: Math.max(0.05, Math.min(0.8, Number(s.weight))),
        min_questions: Math.max(1, Math.min(5, Number(s.min_questions) || 2)),
        max_questions: Math.max(2, Math.min(10, Number(s.max_questions) || 5)),
      }));

    // Ensure weights sum to 1.0
    const totalWeight = sections.reduce((sum, s) => sum + s.weight, 0);
    if (Math.abs(totalWeight - 1.0) > 0.01 && totalWeight > 0) {
      sections.forEach((s) => {
        s.weight = Number((s.weight / totalWeight).toFixed(2));
      });
      // Fix any rounding errors
      const newTotal = sections.reduce((sum, s) => sum + s.weight, 0);
      const firstSection = sections[0];
      if (firstSection) {
        firstSection.weight = Number((firstSection.weight + (1 - newTotal)).toFixed(2));
      }
    }

    // Calculate estimated questions
    const estimatedQuestions = sections.reduce(
      (sum, s) => sum + Math.floor((s.min_questions + s.max_questions) / 2),
      0
    );

    return {
      sections,
      total_duration_seconds: totalDurationSeconds,
      estimated_questions: data.estimated_questions || estimatedQuestions,
    };
  }

}
