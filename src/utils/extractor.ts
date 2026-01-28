import pdfParse from "pdf-parse";
import mammoth from "mammoth";

/**
 * Extract text from uploaded resume files (PDF or DOCX) using an in-memory Buffer.
 * Mirrors the behavior of the legacy extractTextFromFile helper but avoids
 * writing to disk.
 */
export async function extractTextFromBuffer(
  buffer: Buffer,
  originalFilename: string | null = null,
  mimetype: string | null = null
): Promise<string> {
  let fileType: string | undefined;

  if (mimetype) {
    if (mimetype === "application/pdf") {
      fileType = "pdf";
    } else if (
      mimetype ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    ) {
      fileType = "docx";
    }
  } else if (originalFilename) {
    fileType = originalFilename.split(".").pop()?.toLowerCase();
  }

  if (fileType === "pdf") {
    const data = await pdfParse(buffer);
    return data.text.trim();
  }

  if (fileType === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  throw new Error("Unsupported file type. Please upload PDF or DOCX.");
}
