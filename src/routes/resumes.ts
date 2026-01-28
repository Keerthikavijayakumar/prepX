import { Router } from "express";
import multer from "multer";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { supabase } from "../config/supabase.js";
import { extractTextFromBuffer } from "../utils/extractor.js";
import { parseResumeText } from "../utils/resumeParser.js";
import { calculateProfileCompletion, getMissingProfileItems } from "../utils/profileUtils.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

async function parseResumeWithAI(file: Express.Multer.File): Promise<any> {
  try {
    const text = await extractTextFromBuffer(
      file.buffer,
      file.originalname,
      file.mimetype
    );

    const parsed = await parseResumeText(text);
    return parsed;
  } catch (error) {
    console.error("Resume parsing error:", error);
    return null;
  }
}

function getObjectPathFromUrl(
  storageUrl: string | null,
  bucket: string
): string | null {
  if (!storageUrl) return null;

  try {
    // If this is already a relative storage path, return as-is
    if (!/^https?:\/\//.test(storageUrl)) {
      return storageUrl;
    }

    const url = new URL(storageUrl);
    const marker = `/${bucket}/`;
    const bucketIndex = url.pathname.indexOf(marker);

    if (bucketIndex === -1) {
      return null;
    }

    // Strip everything up to and including `/{bucket}/`
    return url.pathname.slice(bucketIndex + marker.length);
  } catch {
    return null;
  }
}

const router = Router();

// GET /api/resume/current - Get current resume metadata
router.get(
  "/current",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ success: false, message: "Unauthorized" });
        return;
      }

      const { data: userRow, error: userError } = await supabase
        .from("users")
        .select("resume_id")
        .eq("id", user.id)
        .single();

      if (userError) {
        console.error("Failed to look up user for resume fetch:", userError);
        res.status(500).json({ success: false, message: "Failed to look up user" });
        return;
      }

      if (!userRow?.resume_id) {
        res.status(404).json({ success: false, message: "No resume found" });
        return;
      }

      const { data: resume, error: resumeError } = await supabase
        .from("resumes")
        .select("id, file_name, created_at, file_size, file_type")
        .eq("id", userRow.resume_id)
        .eq("user_id", user.id)
        .single();

      if (resumeError || !resume) {
        console.error("Failed to fetch resume:", resumeError);
        res.status(404).json({ success: false, message: "No resume found" });
        return;
      }

      res.status(200).json({
        success: true,
        resume: {
          resume_id: resume.id,
          filename: resume.file_name,
          uploaded_at: resume.created_at,
          file_size: resume.file_size,
          file_type: resume.file_type
        }
      });
    } catch (error) {
      console.error("Resume metadata fetch error:", error);
      res.status(500).json({ success: false, message: "Failed to fetch resume metadata" });
    }
  }
);

// GET /api/resume - Get full resume data (for backward compatibility)
router.get(
  "/",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const { data: userRow, error: userError } = await supabase
        .from("users")
        .select("resume_id")
        .eq("id", user.id)
        .single();

      if (userError) {
        console.error("Failed to look up user for resume fetch:", userError);
        res.status(500).json({ message: "Failed to look up user" });
        return;
      }

      if (!userRow?.resume_id) {
        res.status(404).json({ message: "No resume found for user" });
        return;
      }

      const { data: resume, error: resumeError } = await supabase
        .from("resumes")
        .select("*")
        .eq("id", userRow.resume_id)
        .eq("user_id", user.id)
        .single();

      if (resumeError || !resume) {
        console.error("Failed to fetch resume:", resumeError);
        res.status(500).json({ message: "Failed to fetch resume" });
        return;
      }

      res.status(200).json({ 
        resume, 
        parsed: resume.parsed_data,
        completion_percentage: resume.completion_percentage || 0
      });
    } catch (error) {
      console.error("Resume fetch error:", error);
      res.status(500).json({ message: "Failed to fetch resume" });
    }
  }
);

router.post(
  "/",
  requireAuth,
  upload.single("file"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const file = req.file as Express.Multer.File | undefined;
      if (!file) {
        res.status(400).json({ message: "file is required" });
        return;
      }

      const bucket = process.env.SUPABASE_RESUMES_BUCKET ?? "resumes";

      // Ensure only one resume per user: remove any existing resume rows and files
      const { data: existingResumes, error: existingResumeError } = await supabase
        .from("resumes")
        .select("id, storage_url")
        .eq("user_id", user.id);

      if (existingResumeError) {
        console.error("Failed to look up existing resumes:", existingResumeError);
      } else if (existingResumes && existingResumes.length > 0) {
        const pathsToRemove = existingResumes
          .map((row: { storage_url: string | null }) =>
            getObjectPathFromUrl(row.storage_url, bucket)
          )
          .filter((p): p is string => Boolean(p));

        if (pathsToRemove.length > 0) {
          const { error: removeError } = await supabase.storage
            .from(bucket)
            .remove(pathsToRemove);

          if (removeError) {
            console.error(
              "Failed to remove existing resume files from storage:",
              removeError
            );
          }
        }

        const { error: deleteError } = await supabase
          .from("resumes")
          .delete()
          .eq("user_id", user.id);

        if (deleteError) {
          console.error("Failed to delete existing resume records:", deleteError);
        }
      }

      const objectPath = `${user.id}/${Date.now()}-${file.originalname}`;

      const { error: uploadError } = await supabase.storage
        .from(bucket)
        .upload(objectPath, file.buffer, {
          contentType: file.mimetype,
        });

      if (uploadError) {
        console.error("Failed to upload resume file to Supabase storage:", {
          bucket,
          objectPath,
          error: uploadError,
        });
        res.status(500).json({ message: "Failed to upload resume file" });
        return;
      }

      const { data: publicUrlData } = supabase.storage
        .from(bucket)
        .getPublicUrl(objectPath);

      const storageUrl = publicUrlData.publicUrl ?? objectPath;

      const parsedData = await parseResumeWithAI(file);
      const parsingStatus = parsedData ? "completed" : "pending";

      const { data: resumeRow, error: resumeError } = await supabase
        .from("resumes")
        .insert({
          user_id: user.id,
          storage_url: storageUrl,
          file_name: file.originalname,
          file_size: file.size,
          file_type: file.mimetype,
          parsed_data: parsedData,
          parsing_status: parsingStatus,
        })
        .select()
        .single();

      if (resumeError || !resumeRow) {
        res.status(500).json({ message: "Failed to create resume record" });
        return;
      }

      // Calculate completion percentage and missing items
      const completionPercentage = parsedData ? calculateProfileCompletion(parsedData) : 0;
      const missingItems = parsedData ? getMissingProfileItems(parsedData) : [];

      // Update users table with resume_id AND profile_data
      const { error: userUpdateError } = await supabase
        .from("users")
        .update({ 
          resume_id: resumeRow.id,
          profile_data: parsedData,
          profile_completion_percentage: completionPercentage,
          profile_last_updated: new Date().toISOString()
        })
        .eq("id", user.id);

      if (userUpdateError) {
        console.error("Failed to update user with resume data:", userUpdateError);
        res.status(500).json({ message: "Failed to link resume to user" });
        return;
      }

      res.status(201).json({ 
        success: true,
        message: "Resume uploaded and parsed successfully",
        resume_id: resumeRow.id,
        resume_filename: file.originalname,
        parsed: parsedData,
        completion_percentage: completionPercentage,
        missing_items: missingItems
      });
    } catch (error) {
      console.error("Resume upload error:", error);
      res.status(500).json({ message: "Failed to upload and parse resume" });
    }
  }
);

export { router as resumesRouter };
