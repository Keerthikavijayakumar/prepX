import fs from "fs";
import mammoth from "mammoth";
import { PDFExtract } from "pdf.js-extract";

/**
 * Extract text from uploaded files (PDF or DOCX)
 * @param filePath - Path to the uploaded file
 * @param originalFilename - Original filename with extension
 * @param mimetype - MIME type of the file
 * @returns Extracted text content
 */
export async function extractTextFromFile(
  filePath: string,
  originalFilename: string | null = null,
  mimetype: string | null = null
): Promise<string> {
  const buffer = fs.readFileSync(filePath);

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
  } else {
    fileType = filePath.split(".").pop()?.toLowerCase();
  }

  if (fileType === "pdf") {
    try {
      const pdfExtract = new PDFExtract();
      const options = {};

      const data = await pdfExtract.extractBuffer(buffer, options as unknown as any);

      let extractedText = "";
      if (data && data.pages) {
        for (const page of data.pages) {
          if (page.content) {
            for (const item of page.content) {
              if (item.str) {
                extractedText += item.str + " ";
              }
            }
            extractedText += "\n\n";
          }
        }
      }

      return extractedText.trim();
    } catch (error: any) {
      console.error("Error extracting PDF text:", error);
      throw new Error(`Failed to extract text from PDF: ${error.message}`);
    }
  } else if (fileType === "docx") {
    const result = await mammoth.extractRawText({ buffer });
    return result.value;
  } else {
    throw new Error("Unsupported file type. Please upload PDF or DOCX.");
  }
}
