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
  if (!origin || !origin.startsWith("https://")) return false;
  const allowed = new Set([
    env.APP_ORIGIN,
    "https://back-up-mewkki.pages.dev",
    ...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(value => value.trim()) : []),
  ].filter(Boolean));
  return allowed.has(origin);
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
  const blocked = new Set([
    "html", "htm", "xhtml", "svg", "xml", "js", "mjs", "cjs", "jsx", "ts", "tsx",
    "exe", "dll", "com", "msi", "scr", "bat", "cmd", "ps1", "psm1", "psd1", "sh",
    "vbs", "vbe", "wsf", "wsh", "hta", "jar", "class", "apk", "appx", "msix",
    "php", "phtml", "asp", "aspx", "jsp", "py", "pl", "rb", "lua", "wasm",
    "lnk", "url", "reg", "scf", "cpl", "gadget", "chm", "ps1xml",
    "docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "ppsm", "potm", "sldm",
  ]);
  if (blocked.has(ext)) throw new Error("ไม่อนุญาตให้อัปโหลดไฟล์ชนิดนี้");

  const executableSignature =
    (head[0] === 0x4d && head[1] === 0x5a) ||
    (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) ||
    (head[0] === 0x23 && head[1] === 0x21) ||
    starts(0xfe, 0xed, 0xfa, 0xce) || starts(0xce, 0xfa, 0xed, 0xfe) ||
    starts(0xcf, 0xfa, 0xed, 0xfe) || starts(0xfe, 0xed, 0xfa, 0xcf);
  if (executableSignature) throw new Error("ตรวจพบรูปแบบไฟล์ที่สามารถเรียกใช้คำสั่งได้ ไม่อนุญาตให้อัปโหลด");

  let detected = null;
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) detected = { kind: "PDF", mime: SAFE_MIME_BY_KIND.pdf };
  else if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) detected = { kind: "รูปภาพ", mime: "image/png" };
  else if (starts(0xff, 0xd8, 0xff)) detected = { kind: "รูปภาพ", mime: "image/jpeg" };
  else if (starts(0x47, 0x49, 0x46, 0x38)) detected = { kind: "รูปภาพ", mime: "image/gif" };
  else if (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46
    && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) {
    detected = { kind: "รูปภาพ", mime: "image/webp" };
  } else if (starts(0x50, 0x4b, 0x03, 0x04) && ext === "docx"
    && containsAscii(bytes, "word/document.xml") && containsAscii(bytes, "[Content_Types].xml")
    && !containsAscii(bytes, "vbaProject.bin")) {
    detected = { kind: "Word", mime: SAFE_MIME_BY_KIND.word };
  } else if (starts(0x50, 0x4b, 0x03, 0x04) && ext === "xlsx"
    && containsAscii(bytes, "xl/workbook.xml") && containsAscii(bytes, "[Content_Types].xml")
    && !containsAscii(bytes, "vbaProject.bin")) {
    detected = { kind: "Excel", mime: SAFE_MIME_BY_KIND.excel };
  }

  const extensionKind = {
    pdf: "PDF", png: "รูปภาพ", jpg: "รูปภาพ", jpeg: "รูปภาพ", gif: "รูปภาพ", webp: "รูปภาพ",
    docx: "Word", xlsx: "Excel",
  };
  if (Object.hasOwn(extensionKind, ext) && detected?.kind !== extensionKind[ext]) {
    throw new Error("ชนิดไฟล์ไม่ตรงกับเนื้อหาจริง หรือไฟล์เสียหาย");
  }
  if (detected) return detected;

  // Unknown formats are stored only as opaque downloads, never rendered inline.
  return { kind: "อื่นๆ", mime: "application/octet-stream" };
}

function contentDisposition(name, inline) {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_") || "document";
  const encoded = encodeURIComponent(name).replace(/['()]/g, escape).replace(/\*/g, "%2A");
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

const folderSchemaReady = new WeakMap();
async function ensureFolderSchema(db) {
  let ready = folderSchemaReady.get(db);
  if (!ready) {
    ready = (async () => {
      await db.prepare("CREATE TABLE IF NOT EXISTS document_folders (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#D69A36', icon TEXT NOT NULL DEFAULT 'folder', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_folders_owner ON document_folders(owner_id, created_at)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_folder_items (document_id TEXT PRIMARY KEY, folder_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_folder_items_folder ON document_folder_items(owner_id, folder_id)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_upload_limits (owner_id TEXT NOT NULL, window_started_at INTEGER NOT NULL, attempts INTEGER NOT NULL CHECK(attempts > 0), PRIMARY KEY(owner_id, window_started_at))").run();
    })();
    folderSchemaReady.set(db, ready);
    ready.catch(() => folderSchemaReady.delete(db));
  }
  await ready;
}

function folderDto(row) { return { id: row.id, name: row.name, color: row.color, icon: row.icon, fileCount: Number(row.file_count || 0), createdAt: row.created_at, updatedAt: row.updated_at }; }

function documentDto(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    mimeType: row.mime_type,
    size: Number(row.size_bytes),
    sha256: row.sha256,
    pinned: Boolean(row.pinned),
    folderId: row.folder_id || null,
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


function b2Ready(env) {
  return Boolean(env.B2_KEY_ID && env.B2_APPLICATION_KEY && env.B2_BUCKET_NAME && env.B2_ENDPOINT && env.B2_REGION);
}
function awsEncode(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
async function hmacSha256(key, value) {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value)));
}
function hex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function b2Request(env, method, key, body, contentType) {
  if (!b2Ready(env)) throw new Error("Backblaze B2 storage is not configured");
  const endpoint = new URL(env.B2_ENDPOINT.startsWith("http") ? env.B2_ENDPOINT : "https://" + env.B2_ENDPOINT);
  const encodedKey = String(key).split("/").map(awsEncode).join("/");
  const canonicalUri = "/" + awsEncode(env.B2_BUCKET_NAME) + "/" + encodedKey;
  const url = new URL(endpoint.origin + canonicalUri);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", body || new Uint8Array())));
  const canonicalHeaders = "host:" + url.host + "\n" +
    "x-amz-content-sha256:" + payloadHash + "\n" +
    "x-amz-date:" + amzDate + "\n";
  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = method + "\n" + canonicalUri + "\n\n" +
    canonicalHeaders + signedHeaders + "\n" + payloadHash;
  const scope = dateStamp + "/" + env.B2_REGION + "/s3/aws4_request";
  const stringToSign = "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" +
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRequest))));
  const secret = new TextEncoder().encode("AWS4" + env.B2_APPLICATION_KEY);
  const dateKey = await hmacSha256(secret, dateStamp);
  const regionKey = await hmacSha256(dateKey, env.B2_REGION);
  const serviceKey = await hmacSha256(regionKey, "s3");
  const signingKey = await hmacSha256(serviceKey, "aws4_request");
  const signature = hex(await hmacSha256(signingKey, stringToSign));
  const headers = {
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
    "Authorization": "AWS4-HMAC-SHA256 Credential=" + env.B2_KEY_ID + "/" + scope +
      ", SignedHeaders=" + signedHeaders + ", Signature=" + signature,
  };
  if (contentType) headers["Content-Type"] = contentType;
  return fetch(url.toString(), { method, headers, body: method === "PUT" ? body : undefined });
}
async function putStoredObject(env, key, bytes, options = {}) {
  const response = await b2Request(env, "PUT", key, bytes, options.contentType || "application/octet-stream");
  if (!response.ok) throw new Error("Backblaze B2 upload failed (" + response.status + ")");
}
async function getStoredObject(env, key) {
  const response = await b2Request(env, "GET", key);
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Backblaze B2 download failed (" + response.status + ")");
  return { body: response.body, size: Number(response.headers.get("Content-Length") || 0) };
}
async function deleteStoredObject(env, key) {
  const response = await b2Request(env, "DELETE", key);
  if (!response.ok && response.status !== 404) throw new Error("Backblaze B2 delete failed (" + response.status + ")");
}

async function purgeExpiredDocuments(env, batchSize = 100) {
  if (!env.DB) return { skipped: true, purged: 0 };
  await env.DB.prepare("DELETE FROM document_upload_limits WHERE window_started_at < ?").bind(Date.now() - 24 * 60 * 60 * 1000).run().catch(() => {});
  if (!b2Ready(env)) return { skipped: true, purged: 0 };
  const now = new Date().toISOString();
  const rows = await env.DB.prepare("SELECT id, owner_id, storage_key FROM documents WHERE deleted_at IS NOT NULL AND purge_at IS NOT NULL AND purge_at <= ? ORDER BY purge_at ASC LIMIT ?").bind(now, Math.min(Math.max(batchSize, 1), 500)).all();
  let purged = 0;
  for (const row of rows.results || []) {
    try {
      await deleteStoredObject(env, row.storage_key);
      await env.DB.prepare("DELETE FROM documents WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL AND purge_at <= ?").bind(row.id, row.owner_id, now).run();
      purged += 1;
    } catch (error) { console.error("document purge failed", row.id, error); }
  }
  return { skipped: false, purged };
}

async function handleDocumentRequest(request, env, user) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/documents") && !path.startsWith("/api/folders")) return null;

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  if (!user) return responseJson(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  if (!env.DB) {
    return responseJson(request, env, { error: "ฐานข้อมูลยังไม่พร้อม" }, 503);
  }

  const db = env.DB;
  await ensureFolderSchema(db);
  const needsObjectStorage = (path === "/api/documents" && request.method === "POST") || path.endsWith("/content") || path.endsWith("/permanent");
  if (needsObjectStorage && !b2Ready(env)) {
    return responseJson(request, env, { error: "ระบบจัดเก็บไฟล์ยังไม่พร้อม กรุณาตรวจสอบการตั้งค่า Backblaze B2" }, 503);
  }
  const now = new Date().toISOString();


  if (path === "/api/folders" && request.method === "GET") {
    const rows = await db.prepare("SELECT f.*,(SELECT COUNT(*) FROM document_folder_items i JOIN documents d ON d.id=i.document_id WHERE i.folder_id=f.id AND i.owner_id=f.owner_id AND d.deleted_at IS NULL) AS file_count FROM document_folders f WHERE f.owner_id=? ORDER BY f.name COLLATE NOCASE").bind(user.id).all();
    return responseJson(request, env, { folders: (rows.results || []).map(folderDto) });
  }
  if (path === "/api/folders" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === "string" ? safeName(body.name) : "";
    const color = typeof body?.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : "#D69A36";
    const icon = typeof body?.icon === "string" && /^[a-z0-9-]{1,40}$/.test(body.icon) ? body.icon : "folder";
    if (!name) return responseJson(request, env, { error: "กรุณาระบุชื่อโฟลเดอร์" }, 400);
    const id = uuid();
    await db.prepare("INSERT INTO document_folders(id,owner_id,name,color,icon,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").bind(id,user.id,name,color,icon,now,now).run();
    return responseJson(request, env, { folder: folderDto({ id,name,color,icon,file_count:0,created_at:now,updated_at:now }) }, 201);
  }
  const folderMatch = path.match(/^\/api\/folders\/([0-9a-f-]{36})$/i);
  if (folderMatch) {
    const folderId = folderMatch[1];
    const folder = await db.prepare("SELECT * FROM document_folders WHERE id=? AND owner_id=?").bind(folderId,user.id).first();
    if (!folder) return responseJson(request, env, { error: "ไม่พบโฟลเดอร์" }, 404);
    if (request.method === "PATCH") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) return responseJson(request,env,{error:"ข้อมูลไม่ถูกต้อง"},400);
      const updates=[], values=[];
      if (Object.hasOwn(body,"name")) { const name=typeof body.name==="string"?safeName(body.name):""; if(!name)return responseJson(request,env,{error:"ชื่อโฟลเดอร์ไม่ถูกต้อง"},400); updates.push("name=?"); values.push(name); }
      if (Object.hasOwn(body,"color")) { if(typeof body.color!=="string"||!/^#[0-9a-f]{6}$/i.test(body.color))return responseJson(request,env,{error:"สีไม่ถูกต้อง"},400); updates.push("color=?"); values.push(body.color); }
      if (Object.hasOwn(body,"icon")) { if(typeof body.icon!=="string"||!/^[a-z0-9-]{1,40}$/.test(body.icon))return responseJson(request,env,{error:"ไอคอนไม่ถูกต้อง"},400); updates.push("icon=?"); values.push(body.icon); }
      if (!updates.length)return responseJson(request,env,{error:"ไม่มีข้อมูลที่ต้องการแก้ไข"},400);
      updates.push("updated_at=?"); values.push(now,folderId,user.id);
      await db.prepare("UPDATE document_folders SET "+updates.join(",")+" WHERE id=? AND owner_id=?").bind(...values).run();
      const updated=await db.prepare("SELECT f.*,(SELECT COUNT(*) FROM document_folder_items i JOIN documents d ON d.id=i.document_id WHERE i.folder_id=f.id AND i.owner_id=f.owner_id AND d.deleted_at IS NULL) AS file_count FROM document_folders f WHERE f.id=? AND f.owner_id=?").bind(folderId,user.id).first();
      return responseJson(request,env,{folder:folderDto(updated)});
    }
    if (request.method === "DELETE") {
      await db.batch([
        db.prepare("DELETE FROM document_folder_items WHERE folder_id=? AND owner_id=?").bind(folderId,user.id),
        db.prepare("DELETE FROM document_folders WHERE id=? AND owner_id=?").bind(folderId,user.id)
      ]);
      return responseJson(request,env,{ok:true});
    }
    return responseJson(request,env,{error:"ไม่รองรับคำขอนี้"},405);
  }

  if (path === "/api/documents/stats" && request.method === "GET") {
    const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
    const [row, activeNames, trashNames] = await Promise.all([
      db.prepare("SELECT SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS total_count,SUM(CASE WHEN deleted_at IS NULL AND pinned=1 THEN 1 ELSE 0 END) AS pinned_count,SUM(CASE WHEN deleted_at IS NULL AND updated_at>=? THEN 1 ELSE 0 END) AS recent_count,SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash_count FROM documents WHERE owner_id=?").bind(cutoff,user.id).first(),
      db.prepare("SELECT name FROM documents WHERE owner_id=? AND deleted_at IS NULL").bind(user.id).all(),
      db.prepare("SELECT name FROM documents WHERE owner_id=? AND deleted_at IS NOT NULL").bind(user.id).all(),
    ]);
    const countExtensions = (rows) => {
      const counts = new Map();
      for (const item of rows.results || []) {
        const name = String(item.name || "");
        const dot = name.lastIndexOf(".");
        const ext = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLocaleLowerCase("en-US") : "ไม่มีนามสกุล";
        counts.set(ext, (counts.get(ext) || 0) + 1);
      }
      return Array.from(counts, ([extension, count]) => ({ extension, count }))
        .sort((a, b) => b.count - a.count || a.extension.localeCompare(b.extension, "en"));
    };
    return responseJson(request,env,{
      total:Number(row?.total_count||0),
      pinned:Number(row?.pinned_count||0),
      recent:Number(row?.recent_count||0),
      trash:Number(row?.trash_count||0),
      extensions:countExtensions(activeNames),
      trashExtensions:countExtensions(trashNames),
    });
  }

  if (path === "/api/documents" && request.method === "GET") {
    const includeDeleted = url.searchParams.get("trash") === "1";
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 500);
    const cursor = url.searchParams.get("before") || null;
    const rows = await db.prepare(
      `SELECT documents.*,(SELECT folder_id FROM document_folder_items i WHERE i.document_id=documents.id AND i.owner_id=documents.owner_id) AS folder_id FROM documents WHERE owner_id = ? AND ${includeDeleted ? "deleted_at IS NOT NULL" : "deleted_at IS NULL"}
       AND (? IS NULL OR created_at < ?) ORDER BY created_at DESC, id DESC LIMIT ?`,
    ).bind(user.id, cursor, cursor, limit).all();
    return responseJson(request, env, { documents: (rows.results || []).map(documentDto) });
  }

  if (path === "/api/documents" && request.method === "POST") {
    const windowStartedAt = Math.floor(Date.now() / 600000) * 600000;
    const uploadLimit = await db.prepare(
      "INSERT INTO document_upload_limits(owner_id,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(owner_id,window_started_at) DO UPDATE SET attempts=attempts+1 RETURNING attempts"
    ).bind(user.id, windowStartedAt).first();
    if (Number(uploadLimit?.attempts || 0) > 40) {
      const retryAfter = Math.max(1, Math.ceil((windowStartedAt + 600000 - Date.now()) / 1000));
      const response = responseJson(request, env, { error: "อัปโหลดถี่เกินไป กรุณารอสักครู่แล้วลองใหม่" }, 429);
      const headers = new Headers(response.headers);
      headers.set("Retry-After", String(retryAfter));
      return new Response(response.body, { status: 429, headers });
    }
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
      await putStoredObject(env, key, bytes, { contentType: detected.mime });
      await db.prepare(
        `INSERT INTO documents
         (id, owner_id, name, original_name, kind, mime_type, size_bytes, sha256, storage_key, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).bind(id, user.id, name, safeName(file.name), detected.kind, detected.mime, file.size, digest, key, now, now).run();
    } catch (error) {
      await deleteStoredObject(env, key).catch(() => {});
      if (String(error).includes("UNIQUE")) {
        return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว" }, 409);
      }
      throw error;
    }
    const row = await db.prepare("SELECT documents.*,NULL AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
    return responseJson(request, env, { document: documentDto(row) }, 201);
  }

  const match = path.match(/^\/api\/documents\/([0-9a-f-]{36})(?:\/(restore|permanent|content))?$/i);
  if (!match) return responseJson(request, env, { error: "ไม่พบเส้นทางนี้" }, 404);
  const [, id, action] = match;
  const row = await ownedDocument(db, user.id, id, action === "restore" || action === "permanent");
  if (!row) return responseJson(request, env, { error: "ไม่พบเอกสาร" }, 404);

  if (action === "content" && request.method === "GET") {
    if (row.deleted_at) return responseJson(request, env, { error: "เอกสารอยู่ในถังขยะ" }, 410);
    const object = await getStoredObject(env, row.storage_key);
    if (!object) return responseJson(request, env, { error: "ไม่พบไฟล์ในพื้นที่จัดเก็บ" }, 404);
    const inline = row.kind === "PDF" || row.kind === "รูปภาพ";
    const headers = new Headers(corsHeaders(request, env));
    headers.set("Content-Type", row.mime_type);
    headers.set("Content-Length", String(object.size));
    headers.set("Content-Disposition", contentDisposition(row.name, inline));
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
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
    await deleteStoredObject(env, row.storage_key);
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
    if (Object.hasOwn(body, "folderId")) {
      if (body.folderId !== null && typeof body.folderId !== "string") return responseJson(request,env,{error:"โฟลเดอร์ไม่ถูกต้อง"},400);
      if (body.folderId) {
        const target = await db.prepare("SELECT id FROM document_folders WHERE id=? AND owner_id=?").bind(body.folderId,user.id).first();
        if (!target) return responseJson(request,env,{error:"ไม่พบโฟลเดอร์ปลายทาง"},404);
      }
      await db.prepare("DELETE FROM document_folder_items WHERE document_id=? AND owner_id=?").bind(id,user.id).run();
      if (body.folderId) await db.prepare("INSERT INTO document_folder_items(document_id,folder_id,owner_id,created_at) VALUES(?,?,?,?)").bind(id,body.folderId,user.id,now).run();
      await db.prepare("UPDATE documents SET updated_at=? WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(now,id,user.id).run();
    }
    if (!updates.length) {
      const current = await db.prepare("SELECT documents.*,(SELECT folder_id FROM document_folder_items i WHERE i.document_id=documents.id AND i.owner_id=documents.owner_id) AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
      return responseJson(request,env,{document:documentDto(current)});
    }
    updates.push("updated_at=?"); values.push(now, id, user.id);
    await db.prepare(`UPDATE documents SET ${updates.join(",")} WHERE id=? AND owner_id=? AND deleted_at IS NULL`).bind(...values).run();
    const updated = await db.prepare("SELECT documents.*,(SELECT folder_id FROM document_folder_items i WHERE i.document_id=documents.id AND i.owner_id=documents.owner_id) AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
    return responseJson(request, env, { document: documentDto(updated) });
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

--e6e356f3389bcc3edd3ab093c9c9f93b19f05236755c811c2c5e19c23b8a
Content-Disposition: form-data; name="index.js"; filename="index.js"
Content-Type: application/javascript+module

import { handleDocumentRequest, purgeExpiredDocuments } from "./documents.js";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const PASSWORD_ITERATIONS = 100_000;

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = new Set([
    env.APP_ORIGIN,
    "https://back-up-mewkki.pages.dev",
    "https://money102.onrender.com",
    "https://money102-cloudflare.pages.dev",
    ...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(value => value.trim()) : []),
  ].filter(Boolean));
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (allowed.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(request, env, value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Permissions-Policy": "camera=(), microphone=(), geolocation=()", ...corsHeaders(request, env) },
  });
}

const authSchemaReady = new WeakMap();
async function ensureSchema(db) {
  let ready = authSchemaReady.get(db);
  if (!ready) {
    ready = (async () => {
      await db.prepare("CREATE TABLE IF NOT EXISTS app_users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS app_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON app_sessions(user_id)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS auth_rate_limits (bucket_key TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL CHECK(attempts>0))").run();
    })();
    authSchemaReady.set(db, ready);
    ready.catch(() => authSchemaReady.delete(db));
  }
  await ready;
}

function toBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function randomBytes(size) { return crypto.getRandomValues(new Uint8Array(size)); }
async function sha256(value) {
  return toBase64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: PASSWORD_ITERATIONS }, key, 256);
  return new Uint8Array(bits);
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let index = 0; index < a.length; index++) difference |= a[index] ^ b[index];
  return difference === 0;
}
async function parseBody(request) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 16_384) return null;
  try {
    const raw = await request.text();
    if (raw.length > 65_536) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}
async function checkAuthRateLimit(db, request, email, now = Date.now()) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const cutoff = now - 15 * 60 * 1000;
  const ipKey = await sha256("auth-ip:" + ip + ":signin");
  const identityKey = await sha256("auth-identity:" + ip + ":" + email + ":signin");
  const consume = async (key, limit) => {
    const row = await db.prepare(
      "INSERT INTO auth_rate_limits(bucket_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts",
    ).bind(key, now, cutoff, cutoff).first();
    return Number(row?.attempts || 0) <= limit;
  };
  const ipAllowed = await consume(ipKey, 30);
  const identityAllowed = await consume(identityKey, 8);
  if (randomBytes(1)[0] === 0) {
    await db.prepare("DELETE FROM auth_rate_limits WHERE window_started_at < ?").bind(now - 24 * 60 * 60 * 1000).run();
  }
  return ipAllowed && identityAllowed;
}
async function issueSession(db, user) {
  const token = toBase64Url(randomBytes(32));
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  await db.prepare("DELETE FROM app_sessions WHERE expires_at<=?").bind(now).run();
  await db.prepare("INSERT INTO app_sessions(token_hash,user_id,expires_at,created_at) VALUES(?,?,?,?)")
    .bind(tokenHash, user.id, now + SESSION_TTL_SECONDS, new Date().toISOString()).run();
  return { token, user };
}
async function getAuthenticatedUser(request, env) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;

  // Auth sessions live in the existing money102-api D1 database, not the
  // document metadata DB. Bind that same database as AUTH_DB and validate
  // the hashed bearer token locally to avoid cross-Worker fetch failures.
  const token = authorization.slice(7).trim();
  if (token.length < 30 || token.length > 200 || !env.AUTH_DB) return null;

  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  return env.AUTH_DB.prepare(
    "SELECT u.id,u.email FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?"
  ).bind(tokenHash, now).first();
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(purgeExpiredDocuments(env));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    try {
      await ensureSchema(env.DB);
      if (url.pathname === "/health" && request.method === "GET") {
        return json(request, env, { ok: true, service: "backupmilky-documents-preview-api", auth: env.AUTH_API_URL ? "existing-auth-worker" : "cloudflare-d1" });
      }

      if (url.pathname.startsWith("/api/auth/") && env.AUTH_API_URL) {
        const target = new URL(url.pathname + url.search, env.AUTH_API_URL);
        return await fetch(new Request(target, request));
      }

      if (url.pathname.startsWith("/api/documents") || url.pathname.startsWith("/api/folders")) {
        const user = await getAuthenticatedUser(request, env);
        const documentResponse = await handleDocumentRequest(request, env, user);
        if (documentResponse) return documentResponse;
      }

      if (url.pathname === "/api/auth/signup" && request.method === "POST") {
        return json(request, env, { error: "การสมัครสมาชิกถูกปิดใช้งาน กรุณาเข้าสู่ระบบด้วยบัญชีเดิม" }, 403);
      }
      if (url.pathname === "/api/auth/signin" && request.method === "POST") {
        const body = await parseBody(request);
        const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body?.password === "string" ? body.password : "";
        if (!email || !password || email.length > 254 || password.length > 128) {
          return json(request, env, { error: "กรุณากรอกอีเมลและรหัสผ่านให้ถูกต้อง" }, 400);
        }
        if (!await checkAuthRateLimit(env.DB, request, email)) {
          return json(request, env, { error: "พยายามเข้าสู่ระบบหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่" }, 429);
        }
        const row = await env.DB.prepare("SELECT id,email,password_salt,password_hash FROM app_users WHERE email=?").bind(email).first();
        if (!row) return json(request, env, { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        const actualHash = await passwordHash(password, fromBase64Url(row.password_salt));
        if (!constantTimeEqual(actualHash, fromBase64Url(row.password_hash))) {
          return json(request, env, { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        }
        return json(request, env, await issueSession(env.DB, { id: row.id, email: row.email }));
      }
      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, env);
        return user ? json(request, env, { user }) : json(request, env, { error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);
      }
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        const authorization = request.headers.get("Authorization") || "";
        if (authorization.startsWith("Bearer ")) {
          const token = authorization.slice(7).trim();
          if (token.length >= 30 && token.length <= 200) {
            await env.DB.prepare("DELETE FROM app_sessions WHERE token_hash=?").bind(await sha256(token)).run();
          }
        }
        return json(request, env, { ok: true });
      }
      return json(request, env, { error: "Not found" }, 404);
    } catch (error) {
      console.error("money102-api request failed", error);
      return json(request, env, { error: "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่ภายหลัง" }, 500);
    }
  },
};