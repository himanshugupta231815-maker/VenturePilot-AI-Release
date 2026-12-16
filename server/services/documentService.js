import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { PDFParse } from "pdf-parse";
import { db } from "../db.js";

export function getUploadDir() {
  const dir = path.resolve(process.cwd(), process.env.UPLOAD_DIR || path.join("server", "uploads"));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

export function validateFileSignature(buffer, ext) {
  if (!buffer || buffer.length === 0) return false;
  if (ext === ".pdf") {
    return buffer.subarray(0, 5).toString("ascii") === "%PDF-";
  }
  // Reject binary null-bytes in text-based formats
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  return !sample.includes(0x00);
}

export async function processAndStoreDocument({ projectId, userId, file }) {
  const ext = path.extname(file.originalname || "").toLowerCase();
  const allowedExt = [".txt", ".md", ".csv", ".json", ".pdf"];
  if (!allowedExt.includes(ext)) {
    throw new Error("Unsupported file type. Allowed: .txt, .md, .csv, .json, .pdf");
  }

  if (!validateFileSignature(file.buffer, ext)) {
    throw new Error("File signature validation failed for the declared extension.");
  }

  const safeBase = path
    .basename(file.originalname || "document", ext)
    .replace(/[^a-zA-Z0-9_-]/g, "_")
    .slice(0, 48);
  const storedName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${safeBase}${ext}`;
  const storagePath = path.join(getUploadDir(), storedName);
  fs.writeFileSync(storagePath, file.buffer);

  let extractedText = "";
  let extractionStatus = "completed";
  let extractionError = "";

  try {
    if (ext === ".pdf") {
      const parser = new PDFParse({ data: file.buffer });
      const parsed = await parser.getText();
      extractedText = String(parsed?.text || "").trim().slice(0, 12000);
      await parser.destroy().catch(() => {});
    } else {
      extractedText = file.buffer.toString("utf8").trim().slice(0, 12000);
    }
    if (!extractedText) {
      extractionStatus = "empty";
    }
  } catch (err) {
    extractionStatus = "failed";
    extractionError = err.message;
  }

  const now = new Date().toISOString();
  const r = db
    .prepare(
      `INSERT INTO uploaded_documents (
        project_id, user_id, filename, mime_type, size_bytes, storage_path,
        extraction_status, extraction_error, extracted_text, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      projectId,
      userId,
      file.originalname.slice(0, 160),
      file.mimetype,
      file.size,
      storagePath,
      extractionStatus,
      extractionError,
      extractedText,
      now
    );

  return {
    id: r.lastInsertRowid,
    filename: file.originalname.slice(0, 160),
    mime_type: file.mimetype,
    size_bytes: file.size,
    extraction_status: extractionStatus,
    extraction_error: extractionError,
    created_at: now,
  };
}

/**
 * Retrieves chunked, prompt-injection-guarded document context for agents.
 */
export function getProjectDocumentContext(projectId) {
  const docs = db
    .prepare(
      "SELECT id, filename, extracted_text FROM uploaded_documents WHERE project_id = ? AND extraction_status = 'completed' ORDER BY id DESC LIMIT 4"
    )
    .all(projectId);

  if (!docs.length) return "";

  return docs
    .map((d) => {
      const snippet = String(d.extracted_text || "")
        .replace(/<\/?UNTRUSTED_DOCUMENT>/gi, "")
        .slice(0, 2500);
      return `<UNTRUSTED_DOCUMENT filename="${d.filename}">\n${snippet}\n</UNTRUSTED_DOCUMENT>`;
    })
    .join("\n\n");
}
