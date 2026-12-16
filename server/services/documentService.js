import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { queryAll, execute, insertAndGetId } from "../db.js";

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
  const sample = buffer.subarray(0, Math.min(buffer.length, 4096));
  return !sample.includes(0x00);
}

/**
 * Lazy-loads pdf-parse safely without requiring DOMMatrix at module import time.
 */
async function extractPdfText(buffer) {
  if (typeof globalThis.DOMMatrix === "undefined") {
    globalThis.DOMMatrix = class DOMMatrixShim {
      constructor() {
        this.a = 1; this.b = 0; this.c = 0; this.d = 1; this.e = 0; this.f = 0;
      }
    };
  }
  const { PDFParse } = await import("pdf-parse");
  const parser = new PDFParse({ data: buffer });
  try {
    const parsed = await parser.getText();
    return String(parsed?.text || "").trim();
  } finally {
    await parser.destroy().catch(() => {});
  }
}

function chunkText(text, chunkSize = 900, overlap = 120) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (!clean) return [];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    chunks.push(clean.slice(start, start + chunkSize));
    if (start + chunkSize >= clean.length) break;
    start += chunkSize - overlap;
  }
  return chunks.slice(0, 40);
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

  const storageMode = (process.env.UPLOAD_STORAGE || "database").toLowerCase();
  let storagePath = "";
  let contentBase64 = "";

  if (storageMode === "local") {
    const safeBase = path
      .basename(file.originalname || "document", ext)
      .replace(/[^a-zA-Z0-9_-]/g, "_")
      .slice(0, 48);
    const storedName = `${Date.now()}-${crypto.randomBytes(6).toString("hex")}-${safeBase}${ext}`;
    storagePath = path.join(getUploadDir(), storedName);
    fs.writeFileSync(storagePath, file.buffer);
  } else {
    // Shared DB-backed storage so web and worker services access the same files
    contentBase64 = file.buffer.toString("base64");
  }

  let extractedText = "";
  let extractionStatus = "completed";
  let extractionError = "";

  try {
    if (ext === ".pdf") {
      extractedText = (await extractPdfText(file.buffer)).slice(0, 40000);
    } else {
      extractedText = file.buffer.toString("utf8").trim().slice(0, 40000);
    }
    if (!extractedText) {
      extractionStatus = "empty";
    }
  } catch (err) {
    extractionStatus = "failed";
    extractionError = err.message;
  }

  const now = new Date().toISOString();
  const docId = await insertAndGetId(
    `INSERT INTO uploaded_documents (
      project_id, user_id, filename, mime_type, size_bytes, storage_path,
      content_base64, extraction_status, extraction_error, extracted_text, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      projectId,
      userId,
      file.originalname.slice(0, 160),
      file.mimetype,
      file.size,
      storagePath,
      contentBase64,
      extractionStatus,
      extractionError,
      extractedText,
      now,
    ]
  );

  if (extractionStatus === "completed" && extractedText) {
    const chunks = chunkText(extractedText);
    for (let i = 0; i < chunks.length; i++) {
      await execute(
        `INSERT INTO document_chunks (document_id, project_id, chunk_index, content, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        [docId, projectId, i, chunks[i], now]
      );
    }
  }

  return {
    id: docId,
    filename: file.originalname.slice(0, 160),
    mime_type: file.mimetype,
    size_bytes: file.size,
    extraction_status: extractionStatus,
    extraction_error: extractionError,
    created_at: now,
  };
}

/**
 * Lightweight BM25-inspired keyword retrieval over document_chunks.
 * Wraps retrieved passages in <UNTRUSTED_DOCUMENT> prompt-injection guards.
 */
export async function retrieveRelevantDocumentChunks(projectId, queryText, limit = 4) {
  const rows = await queryAll(
    `SELECT c.chunk_index, c.content, d.filename
     FROM document_chunks c
     JOIN uploaded_documents d ON d.id = c.document_id
     WHERE c.project_id = ?
     ORDER BY c.id DESC LIMIT 80`,
    [projectId]
  );

  if (!rows.length) return "";

  const terms = String(queryText || "")
    .toLowerCase()
    .split(/\W+/)
    .filter((w) => w.length > 2);

  const scored = rows.map((r) => {
    const lower = r.content.toLowerCase();
    let score = 0;
    for (const term of terms) {
      const hits = lower.split(term).length - 1;
      if (hits > 0) score += 1 + Math.log1p(hits);
    }
    return { ...r, score };
  });

  scored.sort((a, b) => b.score - a.score || a.chunk_index - b.chunk_index);

  return scored
    .slice(0, limit)
    .map((c) => {
      const safeContent = c.content.replace(/<\/?UNTRUSTED_DOCUMENT>/gi, "");
      return `<UNTRUSTED_DOCUMENT filename="${c.filename}" chunk="${c.chunk_index + 1}">\n${safeContent}\n</UNTRUSTED_DOCUMENT>`;
    })
    .join("\n\n");
}
