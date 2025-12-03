import { Router } from "express";
import multer from "multer";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { supabase } from "../config/supabase.js";
import { extractTextFromBuffer } from "../utils/extractor.js";
import { parseResumeText } from "../utils/resumeParser.js";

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

      const { error: userUpdateError } = await supabase
        .from("users")
        .update({ resume_id: resumeRow.id })
        .eq("id", user.id);

      if (userUpdateError) {
        res.status(500).json({ message: "Failed to link resume to user" });
        return;
      }

      res.status(201).json({ resume: resumeRow, parsed: parsedData });
    } catch (error) {
      console.error("Resume upload error:", error);
      res.status(500).json({ message: "Failed to upload and parse resume" });
    }
  }
);

router.put(
  "/parsed",
  requireAuth,
  async (req: AuthenticatedRequest, res) => {
    try {
      const user = req.user;
      if (!user) {
        res.status(401).json({ message: "Unauthorized" });
        return;
      }

      const body = req.body as { parsed?: unknown } | undefined;
      if (!body?.parsed) {
        res.status(400).json({ message: "parsed payload is required" });
        return;
      }

      const { data: userRow, error: userError } = await supabase
        .from("users")
        .select("resume_id")
        .eq("id", user.id)
        .single();

      if (userError) {
        console.error("Failed to look up user for parsed resume save:", userError);
        res.status(500).json({ message: "Failed to look up user" });
        return;
      }

      if (!userRow?.resume_id) {
        res.status(404).json({ message: "No resume found for user" });
        return;
      }

      const { data: updatedResume, error: updateError } = await supabase
        .from("resumes")
        .update({
          parsed_data: body.parsed,
          parsing_status: "completed",
        })
        .eq("id", userRow.resume_id)
        .eq("user_id", user.id)
        .select()
        .single();

      if (updateError || !updatedResume) {
        console.error("Failed to update parsed resume data:", updateError);
        res.status(500).json({ message: "Failed to save parsed resume" });
        return;
      }

      res.status(200).json({ resume: updatedResume });
    } catch (error) {
      console.error("Resume parsed data save error:", error);
      res.status(500).json({ message: "Failed to save parsed resume" });
    }
  }
);

export { router as resumesRouter };
