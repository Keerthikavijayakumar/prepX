import { generateJsonFromPrompt } from "./geminiClient.js";

const RESUME_SCHEMA_PROMPT = `
System:
You are an expert resume parser designed for structured data extraction.
You must extract only information that explicitly appears in the resume.
You must not infer or guess any information.

Task:
Extract the resume into the exact JSON structure below.
All fields must exist.
If a field is missing, leave it blank as "", false, or [].

Additional strict rules:

Allowed enumerations:

- skills.level may only be: "beginner", "intermediate", "expert", or "".
- languages.proficiency may only be: "basic", "conversational", "fluent", "native", or "".
- work_experience.currently_working must be a boolean (true or false).
- No invented achievements, no invented data.

Extraction Rules

You must:
- extract only explicit text in the resume
- not infer companies, dates, education, or skills
- not create fictional skills
- not guess contact info
- not hallucinate achievements
- keep ordering consistent
- output only JSON, with no explanation

Output Schema:
{
  "basic_info": {
    "first_name": "",
    "last_name": "",
    "full_name": "",
    "email": "",
    "phone": "",
    "linkedin": "",
    "github": "",
    "portfolio": "",
    "location": {
      "city": "",
      "state": "",
      "country": ""
    },
    "summary": ""
  },
  "work_experience": [
    {
      "job_title": "",
      "company": "",
      "location": "",
      "start_date": "",
      "end_date": "",
      "currently_working": false,
      "description": "",
      "achievements": []
    }
  ],
  "education": [
    {
      "institution": "",
      "degree": "",
      "field_of_study": "",
      "start_date": "",
      "end_date": "",
      "grade": "",
      "location": ""
    }
  ],
  "skills": [
    {
      "name": "",
      "level": "",
      "category": ""
    }
  ],
  "projects": [
    {
      "title": "",
      "description": "",
      "technologies": [],
      "role": "",
      "link": ""
    }
  ],
  "certifications": [
    {
      "name": "",
      "issuer": "",
      "issue_date": "",
      "expiry_date": "",
      "credential_id": "",
      "credential_url": ""
    }
  ],
  "languages": [
    {
      "language": "",
      "proficiency": ""
    }
  ],
  "publications": [
    {
      "title": "",
      "publisher": "",
      "publication_date": "",
      "url": ""
    }
  ],
  "awards": [
    {
      "title": "",
      "issuer": "",
      "date": "",
      "description": ""
    }
  ],
  "interests": []
}

Required conditions:

- You must not add fields outside this schema.
- You must not omit any schema fields.
- You must not output commentary.
- You must not output example data.
- You must output strictly valid JSON only.
`;

export function buildResumePrompt(resumeText: string): string {
  return `${RESUME_SCHEMA_PROMPT}\nResume:\n${resumeText}`;
}

export async function parseResumeText(resumeText: string): Promise<unknown> {
  const prompt = buildResumePrompt(resumeText);
  return generateJsonFromPrompt({ prompt });
}
