import { Router } from "express";
import multer from "multer";
import type { AuthenticatedRequest } from "../middleware/auth.js";
import { requireAuth } from "../middleware/auth.js";
import { supabase } from "../config/supabase.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
});

async function parseResumeWithAI(_file: Express.Multer.File): Promise<any> {
  return null;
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

export { router as resumesRouter };
