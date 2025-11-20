import { GoogleGenerativeAI } from "@google/generative-ai";
import { ENV } from "../config/env.js";

const genAI = new GoogleGenerativeAI(ENV.GEMINI_API_KEY);

export async function extractResumeData(resumeText: string): Promise<unknown> {
  const prompt = `
  You are an expert resume parser. 
  Extract this resume into structured JSON with the following fields:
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
  "interests": [],
  "last_updated": ""
 }

  Return only valid JSON without extra text.
  Resume:
  ${resumeText}
  `;

  const model = genAI.getGenerativeModel({ model: "gemini-2.5-flash" });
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
