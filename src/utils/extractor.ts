import { PDFExtract } from "pdf.js-extract";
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
    const pdfExtract = new PDFExtract();
    const options = {};

    const data = await pdfExtract.extractBuffer(buffer, options as unknown as any);

    let extractedText = "";
    if (data && data.pages) {
      for (const page of data.pages) {
        if (page.content) {
          for (const item of page.content) {
            if ((item as any).str) {
              extractedText += (item as any).str + " ";
            }
          }
          extractedText += "\n\n";
        }
      }
    }

    return extractedText.trim();
  }

  if (fileType === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  }

  throw new Error("Unsupported file type. Please upload PDF or DOCX.");
}
