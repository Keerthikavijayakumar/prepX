import { generateJsonFromPrompt } from "./geminiClient.js";

const RESUME_SCHEMA_PROMPT = `
System:
You are an expert resume parser designed for structured data extraction.
You must extract only information that explicitly appears in the resume.
You must not infer or guess any information.

Task:
Extract the resume into the exact JSON structure below.
All fields must exist in the output.
If a field is missing from the resume, leave it blank as "" or [].

CRITICAL RULES:

Date Format Requirements:
- All dates MUST be in MM/YYYY format (e.g., "01/2023", "12/2024")
- For work_experience.end_date: use "Present" if currently working, otherwise MM/YYYY
- For education.end_date: use "Ongoing" if currently studying, otherwise MM/YYYY
- Never use full dates, only month and year

Dropdown Value Requirements:
- skills.level may ONLY be: "Beginner", "Intermediate", "Advanced", "Expert", or ""
- languages.proficiency may ONLY be: "Elementary", "Limited Working", "Professional Working", "Full Professional", "Native", or ""
- Use exact capitalization as shown above

Field Requirements:
- Each work_experience, education, project, skill, certification, and language entry MUST have a unique "id" field (generate a random UUID-like string)
- phone: If present, include country code (e.g., "+1 234-567-8900")
- linkedin, github, portfolio: Must be full URLs if present
- technologies: Must be an array of strings
- achievements: Must be an array of strings

Extraction Rules:

You MUST:
- Extract only explicit text from the resume
- Generate unique "id" fields for all array items
- Use exact date format MM/YYYY
- Use exact dropdown values with proper capitalization
- Keep ordering consistent with resume
- Output only valid JSON with no explanation

You MUST NOT:
- Infer or guess any information
- Create fictional skills or achievements
- Hallucinate companies, dates, or education
- Add fields outside the schema
- Omit any schema fields
- Output commentary or example data

Output Schema:
{
  "basic_info": {
    "first_name": "",
    "last_name": "",
    "full_name": "",
    "email": "",
    "phone": "",
    "summary": "",
    "location": {
      "city": "",
      "state": "",
      "country": ""
    },
    "linkedin": "",
    "github": "",
    "portfolio": ""
  },
  "work_experience": [
    {
      "id": "",
      "job_title": "",
      "company": "",
      "location": "",
      "start_date": "",
      "end_date": "",
      "description": "",
      "achievements": []
    }
  ],
  "education": [
    {
      "id": "",
      "institution": "",
      "degree": "",
      "field_of_study": "",
      "start_date": "",
      "end_date": "",
      "grade": ""
    }
  ],
  "projects": [
    {
      "id": "",
      "title": "",
      "role": "",
      "description": "",
      "technologies": [],
      "link": ""
    }
  ],
  "skills": [
    {
      "id": "",
      "name": "",
      "level": ""
    }
  ],
  "certifications": [
    {
      "id": "",
      "name": "",
      "issuer": "",
      "issue_date": "",
      "expiry_date": "",
      "credential_url": ""
    }
  ],
  "languages": [
    {
      "id": "",
      "language": "",
      "proficiency": ""
    }
  ],
  "interests": [],
  "last_updated": ""
}

Final Validation:
- Verify all dates are in MM/YYYY format
- Verify all dropdown values match exactly
- Verify all array items have unique "id" fields
- Verify output is valid JSON only
`;

export function buildResumePrompt(resumeText: string): string {
  return `${RESUME_SCHEMA_PROMPT}\nResume:\n${resumeText}`;
}

export async function parseResumeText(resumeText: string): Promise<unknown> {
  const prompt = buildResumePrompt(resumeText);
  return generateJsonFromPrompt({ prompt });
}
