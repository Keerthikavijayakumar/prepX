import express, { type Request, type Response } from "express";
import multer from "multer";
import fs from "fs";
import { extractTextFromFile } from "../utils/extractor.js";
import { extractResumeData } from "../utils/geminiClient.js";
import { supabase } from "../utils/supabaseClient.js";

const router = express.Router();
const upload = multer({ dest: "uploads/" });

router.post(
  "/upload",
  upload.single("resume"),
  async (req: Request, res: Response): Promise<void> => {
    try {
      const file = req.file;
      if (!file) {
        res.status(400).json({ success: false, error: "No file uploaded" });
        return;
      }

      const { path: filePath, originalname, mimetype } = file;

      const text = await extractTextFromFile(filePath, originalname, mimetype);

      const jsonData = await extractResumeData(text);

      console.log("jsonData", jsonData);

      // const { data, error } = await supabase
      //   .from("candidates")
      //   .insert([{ resume_data: jsonData }]);
      // if (error) throw error;

      fs.unlinkSync(filePath);

      res.json({ success: true, parsed: jsonData });
    } catch (err: any) {
      console.error(err);
      res
        .status(500)
        .json({ success: false, error: err?.message ?? "Unknown error" });
    }
  }
);

export default router;
