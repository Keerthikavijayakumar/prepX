import type { ResumeData } from "./resume.js";

export interface AgentSection {
  name: string;
  weight: number;
  min_questions: number;
  max_questions: number;
}

export interface AgentMetadata {
  sections: AgentSection[];
  duration_seconds: number;
  candidate_profile: ResumeData;
}
