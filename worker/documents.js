const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_NAME_LENGTH = 180;
const TRASH_RETENTION_DAYS = 30;

const SAFE_MIME_BY_KIND = {
  pdf: "application/pdf",
  image: null,
  word: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  other: "application/octet-stream",
};

function responseJson(request, env, value, status = 200) {
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
  };
  if (isAllowedOrigin(origin, env)) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(value), { status, headers });
}

function isAllowedOrigin(origin, env) {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    if (url.protocol !== "https:") return false;
    return origin === env.APP_ORIGIN
      || url.hostname === "back-up-mewkki.pages.dev"
      || url.hostname.endsWith(".back-up-mewkki.pages.dev");
  } catch {
    return false;
  }
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (isAllowedOrigin(origin, env)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function uuid() {
  return crypto.randomUUID();
}

function safeName(input) {
  return input.normalize("NFC").replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, MAX_NAME_LENGTH);
}

function extension(name) {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : "";
}

function containsAscii(bytes, value) {
  const needle = new TextEncoder().encode(value);
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

async function classifyFile(file, bytes) {
  const ext = extension(file.name);
  const head = bytes.subarray(0, 16);
  const starts = (...values) => values.every((value, index) => head[index] === value);

  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) {
    return { kind: "PDF", mime: SAFE_MIME_BY_KIND.pdf };
  }
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) {
    return { kind: "รูปภาพ", mime: "image/png" };
  }
  if (starts(0xff, 0xd8, 0xff)) return { kind: "รูปภาพ", mime: "image/jpeg" };
  if (starts(0x47, 0x49, 0x46, 0x38)) return { kind: "รูปภาพ", mime: "image/gif" };
  if (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46
    && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) {
    return { kind: "รูปภาพ", mime: "image/webp" };
  }

  // Office Open XML files are ZIP containers. The server treats them as downloads;
  // a later content-inspection stage can distinguish DOCX from XLSX internally.
  if (starts(0x50, 0x4b, 0x03, 0x04) && ext === "docx"
    && containsAscii(bytes, "word/document.xml") && containsAscii(bytes, "[Content_Types].xml")) {
    return { kind: "Word", mime: SAFE_MIME_BY_KIND.word };
  }
  if (starts(0x50, 0x4b, 0x03, 0x04) && ext === "xlsx"
    && containsAscii(bytes, "xl/workbook.xml") && containsAscii(bytes, "[Content_Types].xml")) {
    return { kind: "Excel", mime: SAFE_MIME_BY_KIND.excel };
  }

  const blocked = new Set(["html", "htm", "svg", "js", "mjs", "cjs", "xhtml", "xml", "exe", "dll", "bat", "cmd", "ps1", "sh", "com", "msi", "scr"]);
  if (blocked.has(ext)) throw new Error("ไม่อนุญาตให้อัปโหลดไฟล์ชนิดนี้");
  return { kind: "อื่นๆ", mime: "application/octet-stream" };
}

function contentDisposition(name, inline) {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_") || "document";
  const encoded = encodeURIComponent(name).replace(/['()]/g, escape).replace(/\*/g, "%2A");
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

function documentDto(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    mimeType: row.mime_type,
    size: Number(row.size_bytes),
    sha256: row.sha256,
    pinned: Boolean(row.pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    purgeAt: row.purge_at,
  };
}

async function ownedDocument(db, userId, id, includeDeleted = false) {
  return db.prepare(
    `SELECT * FROM documents WHERE id = ? AND owner_id = ? ${includeDeleted ? "" : "AND deleted_at IS NULL"}`,
  ).bind(id, userId).first();
}

async function purgeExpiredDocuments(env, batchSize = 100) {
  if (!env.DB || !env.DOCUMENTS) return { skipped: true, purged: 0 };
  const now = new Date().toISOString();
  const rows = await env.DB.prepare("SELECT id, owner_id, storage_key FROM documents WHERE deleted_at IS NOT NULL AND purge_at IS NOT NULL AND purge_at <= ? ORDER BY purge_at ASC LIMIT ?").bind(now, Math.min(Math.max(batchSize, 1), 500)).all();
  let purged = 0;
  for (const row of rows.results || []) {
    try {
      await env.DOCUMENTS.delete(row.storage_key);
      await env.DB.prepare("DELETE FROM documents WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL AND purge_at <= ?").bind(row.id, row.owner_id, now).run();
      purged += 1;
    } catch (error) { console.error("document purge failed", row.id, error); }
  }
  return { skipped: false, purged };
}

async function handleDocumentRequest(request, env, user) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/documents")) return null;

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  if (!user) return responseJson(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  if (!env.DB) {
    return responseJson(request, env, { error: "ฐานข้อมูลยังไม่พร้อม" }, 503);
  }

  const db = env.DB;
  const needsObjectStorage = (path === "/api/documents" && request.method === "POST") || path.endsWith("/content") || path.endsWith("/permanent");
  if (needsObjectStorage && !env.DOCUMENTS) {
    return responseJson(request, env, { error: "ระบบจัดเก็บไฟล์ยังไม่พร้อม กรุณาตั้งค่า R2 binding DOCUMENTS ก่อน" }, 503);
  }
  const now = new Date().toISOString();

  if (path === "/api/documents" && request.method === "GET") {
    const includeDeleted = url.searchParams.get("trash") === "1";
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 50), 1), 100);
    const cursor = url.searchParams.get("before") || null;
    const rows = await db.prepare(
      `SELECT * FROM documents WHERE owner_id = ? AND ${includeDeleted ? "deleted_at IS NOT NULL" : "deleted_at IS NULL"}
       AND (? IS NULL OR created_at < ?) ORDER BY created_at DESC, id DESC LIMIT ?`,
    ).bind(user.id, cursor, cursor, limit).all();
    return responseJson(request, env, { documents: (rows.results || []).map(documentDto) });
  }

  if (path === "/api/documents" && request.method === "POST") {
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_FILE_BYTES + 128 * 1024) return responseJson(request, env, { error: "ไฟล์มีขนาดเกิน 25 MB" }, 413);
    let form;
    try { form = await request.formData(); } catch {
      return responseJson(request, env, { error: "รูปแบบข้อมูลอัปโหลดไม่ถูกต้อง" }, 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return responseJson(request, env, { error: "ไม่พบไฟล์ที่ต้องการอัปโหลด" }, 400);
    if (file.size < 1) return responseJson(request, env, { error: "ไม่สามารถอัปโหลดไฟล์ว่างได้" }, 400);
    if (file.size > MAX_FILE_BYTES) return responseJson(request, env, { error: "ไฟล์มีขนาดเกิน 25 MB" }, 413);

    const name = safeName(typeof form.get("name") === "string" ? form.get("name") : file.name);
    if (!name) return responseJson(request, env, { error: "ชื่อไฟล์ไม่ถูกต้อง" }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    let detected;
    try { detected = await classifyFile(file, bytes); } catch (error) {
      return responseJson(request, env, { error: error.message }, 415);
    }
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
      .map(value => value.toString(16).padStart(2, "0")).join("");
    const duplicate = await db.prepare(
      "SELECT id FROM documents WHERE owner_id = ? AND sha256 = ? AND deleted_at IS NULL LIMIT 1",
    ).bind(user.id, digest).first();
    if (duplicate) return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว", duplicateId: duplicate.id }, 409);

    const id = uuid();
    const key = `private/${user.id}/${id}`;
    try {
      await env.DOCUMENTS.put(key, bytes, {
        httpMetadata: { contentType: detected.mime, cacheControl: "private, no-store" },
        customMetadata: { ownerId: user.id, documentId: id, sha256: digest },
      });
      await db.prepare(
        `INSERT INTO documents
         (id, owner_id, name, original_name, kind, mime_type, size_bytes, sha256, storage_key, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).bind(id, user.id, name, safeName(file.name), detected.kind, detected.mime, file.size, digest, key, now, now).run();
    } catch (error) {
      await env.DOCUMENTS.delete(key).catch(() => {});
      if (String(error).includes("UNIQUE")) {
        return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว" }, 409);
      }
      throw error;
    }
    const row = await ownedDocument(db, user.id, id);
    return responseJson(request, env, { document: documentDto(row) }, 201);
  }

  const match = path.match(/^\/api\/documents\/([0-9a-f-]{36})(?:\/(restore|permanent|content))?$/i);
  if (!match) return responseJson(request, env, { error: "ไม่พบเส้นทางนี้" }, 404);
  const [, id, action] = match;
  const row = await ownedDocument(db, user.id, id, action === "restore" || action === "permanent");
  if (!row) return responseJson(request, env, { error: "ไม่พบเอกสาร" }, 404);

  if (action === "content" && request.method === "GET") {
    if (row.deleted_at) return responseJson(request, env, { error: "เอกสารอยู่ในถังขยะ" }, 410);
    const object = await env.DOCUMENTS.get(row.storage_key);
    if (!object) return responseJson(request, env, { error: "ไม่พบไฟล์ในพื้นที่จัดเก็บ" }, 404);
    const inline = row.kind === "PDF" || row.kind === "รูปภาพ";
    const headers = new Headers(corsHeaders(request, env));
    headers.set("Content-Type", row.mime_type);
    headers.set("Content-Length", String(object.size));
    headers.set("Content-Disposition", contentDisposition(row.name, inline));
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    return new Response(object.body, { headers });
  }

  if (action === "restore" && request.method === "POST") {
    if (!row.deleted_at) return responseJson(request, env, { error: "เอกสารนี้ยังไม่ได้อยู่ในถังขยะ" }, 409);
    await db.prepare("UPDATE documents SET deleted_at=NULL,purge_at=NULL,updated_at=? WHERE id=? AND owner_id=?")
      .bind(now, id, user.id).run();
    return responseJson(request, env, { ok: true });
  }

  if (action === "permanent" && request.method === "DELETE") {
    if (!row.deleted_at) return responseJson(request, env, { error: "ต้องย้ายเอกสารไปถังขยะก่อนลบถาวร" }, 409);
    await env.DOCUMENTS.delete(row.storage_key);
    await db.prepare("DELETE FROM documents WHERE id=? AND owner_id=? AND deleted_at IS NOT NULL").bind(id, user.id).run();
    return responseJson(request, env, { ok: true });
  }

  if (!action && request.method === "PATCH") {
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 16_384) return responseJson(request, env, { error: "ข้อมูลมีขนาดใหญ่เกินไป" }, 413);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return responseJson(request, env, { error: "ข้อมูลไม่ถูกต้อง" }, 400);
    const updates = [];
    const values = [];
    if (Object.hasOwn(body, "name")) {
      if (typeof body.name !== "string" || !safeName(body.name)) return responseJson(request, env, { error: "ชื่อเอกสารไม่ถูกต้อง" }, 400);
      updates.push("name=?"); values.push(safeName(body.name));
    }
    if (Object.hasOwn(body, "pinned")) {
      if (typeof body.pinned !== "boolean") return responseJson(request, env, { error: "สถานะปักหมุดไม่ถูกต้อง" }, 400);
      updates.push("pinned=?"); values.push(body.pinned ? 1 : 0);
    }
    if (!updates.length) return responseJson(request, env, { error: "ไม่มีข้อมูลที่ต้องการแก้ไข" }, 400);
    updates.push("updated_at=?"); values.push(now, id, user.id);
    await db.prepare(`UPDATE documents SET ${updates.join(",")} WHERE id=? AND owner_id=? AND deleted_at IS NULL`).bind(...values).run();
    return responseJson(request, env, { document: documentDto(await ownedDocument(db, user.id, id)) });
  }

  if (!action && request.method === "DELETE") {
    if (row.deleted_at) return responseJson(request, env, { error: "เอกสารอยู่ในถังขยะแล้ว" }, 409);
    const purgeAt = new Date(Date.now() + TRASH_RETENTION_DAYS * 86400000).toISOString();
    await db.prepare("UPDATE documents SET pinned=0,deleted_at=?,purge_at=?,updated_at=? WHERE id=? AND owner_id=?")
      .bind(now, purgeAt, now, id, user.id).run();
    return responseJson(request, env, { ok: true, purgeAt });
  }

  return responseJson(request, env, { error: "ไม่รองรับคำขอนี้" }, 405);
}

export { handleDocumentRequest, purgeExpiredDocuments };
