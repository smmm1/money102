const MAX_FILE_BYTES = 50 * 1024 * 1024;

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = new Set([env.APP_ORIGIN, "https://money102.onrender.com", "https://money102-cloudflare.pages.dev", "http://localhost:5173", "http://127.0.0.1:5173"].filter(Boolean));
  let backupPages = false;
  try {
    const parsed = new URL(origin);
    backupPages = parsed.protocol === "https:" && (parsed.hostname === "back-up-mewkki.pages.dev" || parsed.hostname.endsWith(".back-up-mewkki.pages.dev"));
  } catch {}
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, X-File-Name",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  });
  if (allowed.has(origin) || backupPages) headers.set("Access-Control-Allow-Origin", origin);
  return headers;
}
function json(request, env, value, status = 200) {
  const headers = corsHeaders(request, env);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(value), { status, headers });
}

function cleanName(value) {
  return String(value || "").replace(/[\/\\\u0000-\u001f\u007f]/g, "_").trim().slice(0, 240);
}

function entry(row) {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    parentId: row.parent_id || null,
    size: Number(row.size || 0),
    modified: row.modified_at,
    deleted: Boolean(row.deleted_at),
    storageId: row.kind === "file" ? row.id : undefined,
    mimeType: row.mime_type,
  };
}

async function rowFor(db, userId, id) {
  return db.prepare("SELECT id,user_id,parent_id,name,kind,mime_type,size,object_key,created_at,modified_at,deleted_at FROM app_files WHERE id=? AND user_id=?")
    .bind(id, userId).first();
}

async function validParent(db, userId, parentId) {
  if (!parentId) return true;
  return Boolean(await db.prepare("SELECT id FROM app_files WHERE id=? AND user_id=? AND kind='folder' AND deleted_at IS NULL")
    .bind(parentId, userId).first());
}

async function nameAvailable(db, userId, parentId, name, exceptId = "") {
  const found = await db.prepare("SELECT id FROM app_files WHERE user_id=? AND IFNULL(parent_id,'')=IFNULL(?,'') AND lower(name)=lower(?) AND deleted_at IS NULL AND id<>? LIMIT 1")
    .bind(userId, parentId, name, exceptId).first();
  return !found;
}

async function bodyJson(request) {
  try {
    const raw = await request.text();
    if (raw.length > 16384) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

function contentDisposition(name) {
  const fallback = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return "inline; filename=\"" + fallback + "\"; filename*=UTF-8''" + encodeURIComponent(name);
}

export async function handleCloudFileRequest(request, env, user) {
  const url = new URL(request.url);
  const db = env.DB;
  const bucket = env.FILES_BUCKET;
  if (!bucket) return json(request, env, { error: "ยังไม่ได้ตั้งค่า R2 file storage binding (FILES_BUCKET)" }, 503);

  if (url.pathname === "/api/files" && request.method === "GET") {
    const result = await db.prepare("SELECT id,user_id,parent_id,name,kind,mime_type,size,object_key,created_at,modified_at,deleted_at FROM app_files WHERE user_id=? ORDER BY modified_at DESC")
      .bind(user.id).all();
    return json(request, env, { files: (result.results || []).map(entry) });
  }

  if (url.pathname === "/api/files" && request.method === "POST") {
    const body = await bodyJson(request);
    const name = cleanName(body?.name);
    const parentId = typeof body?.parentId === "string" && body.parentId ? body.parentId : null;
    if (body?.kind !== "folder" || !name || name !== String(body.name).trim()) {
      return json(request, env, { error: "ข้อมูลโฟลเดอร์ไม่ถูกต้อง" }, 400);
    }
    if (!await validParent(db, user.id, parentId)) return json(request, env, { error: "ไม่พบโฟลเดอร์ปลายทาง" }, 404);
    if (!await nameAvailable(db, user.id, parentId, name)) return json(request, env, { error: "มีชื่อรายการนี้ในโฟลเดอร์แล้ว" }, 409);
    const id = typeof body.id === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(body.id) ? body.id : crypto.randomUUID();
    const now = new Date().toISOString();
    await db.prepare("INSERT INTO app_files(id,user_id,parent_id,name,kind,mime_type,size,object_key,created_at,modified_at,deleted_at) VALUES(?,?,?,?, 'folder','application/octet-stream',0,NULL,?,?,NULL)")
      .bind(id, user.id, parentId, name, now, now).run();
    return json(request, env, { file: entry(await rowFor(db, user.id, id)) }, 201);
  }

  if (url.pathname === "/api/files/upload" && request.method === "POST") {
    let form;
    try { form = await request.formData(); } catch { return json(request, env, { error: "ข้อมูลอัปโหลดไม่ถูกต้อง" }, 400); }
    const file = form.get("file");
    if (!(file instanceof File)) return json(request, env, { error: "ไม่พบไฟล์ที่ต้องการอัปโหลด" }, 400);
    if (!cleanName(file.name)) return json(request, env, { error: "ชื่อไฟล์ไม่ถูกต้อง" }, 400);
    if (file.size > MAX_FILE_BYTES) return json(request, env, { error: "ไฟล์มีขนาดเกิน 50 MB" }, 413);
    const name = cleanName(file.name);
    const parentValue = form.get("parentId");
    const parentId = typeof parentValue === "string" && parentValue ? parentValue : null;
    if (!await validParent(db, user.id, parentId)) return json(request, env, { error: "ไม่พบโฟลเดอร์ปลายทาง" }, 404);
    if (!await nameAvailable(db, user.id, parentId, name)) return json(request, env, { error: "มีชื่อไฟล์นี้ในโฟลเดอร์แล้ว" }, 409);
    const idValue = form.get("id");
    const id = typeof idValue === "string" && /^[a-zA-Z0-9_-]{1,100}$/.test(idValue) ? idValue : crypto.randomUUID();
    const objectKey = user.id + "/" + id;
    const now = new Date().toISOString();
    const mimeType = (file.type || "application/octet-stream").slice(0, 255);
    await bucket.put(objectKey, file.stream(), { httpMetadata: { contentType: mimeType } });
    try {
      await db.prepare("INSERT INTO app_files(id,user_id,parent_id,name,kind,mime_type,size,object_key,created_at,modified_at,deleted_at) VALUES(?,?,?,?, 'file',?,?,?,?,?,NULL)")
        .bind(id, user.id, parentId, name, mimeType, file.size, objectKey, now, now).run();
    } catch (error) {
      await bucket.delete(objectKey);
      throw error;
    }
    return json(request, env, { file: entry(await rowFor(db, user.id, id)) }, 201);
  }

  const contentMatch = url.pathname.match(/^\/api\/files\/([a-zA-Z0-9_-]{1,100})\/content$/);
  if (contentMatch && request.method === "GET") {
    const row = await rowFor(db, user.id, contentMatch[1]);
    if (!row || row.kind !== "file" || row.deleted_at || !row.object_key) return json(request, env, { error: "ไม่พบไฟล์" }, 404);
    const object = await bucket.get(row.object_key);
    if (!object) return json(request, env, { error: "ไม่พบเนื้อหาไฟล์ในคลังจัดเก็บ" }, 404);
    const headers = corsHeaders(request, env);
    headers.set("Content-Type", row.mime_type || "application/octet-stream");
    headers.set("Content-Disposition", contentDisposition(row.name));
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    if (object.size != null) headers.set("Content-Length", String(object.size));
    if (object.httpEtag) headers.set("ETag", object.httpEtag);
    return new Response(object.body, { headers });
  }

  if (contentMatch && request.method === "PUT") {
    const row = await rowFor(db, user.id, contentMatch[1]);
    if (!row || row.kind !== "file" || row.deleted_at || !row.object_key) return json(request, env, { error: "ไม่พบไฟล์" }, 404);
    const bytes = await request.arrayBuffer();
    const length = bytes.byteLength;
    if (length > MAX_FILE_BYTES) return json(request, env, { error: "ไฟล์มีขนาดเกิน 50 MB" }, 413);
    const mimeType = (request.headers.get("Content-Type") || "application/octet-stream").slice(0, 255);
    await bucket.put(row.object_key, bytes, { httpMetadata: { contentType: mimeType } });
    const now = new Date().toISOString();
    await db.prepare("UPDATE app_files SET size=?,mime_type=?,modified_at=? WHERE id=? AND user_id=?")
      .bind(length, mimeType, now, row.id, user.id).run();
    return json(request, env, { file: entry(await rowFor(db, user.id, row.id)) });
  }

  const fileMatch = url.pathname.match(/^\/api\/files\/([a-zA-Z0-9_-]{1,100})$/);
  if (fileMatch && request.method === "PATCH") {
    const row = await rowFor(db, user.id, fileMatch[1]);
    if (!row) return json(request, env, { error: "ไม่พบรายการ" }, 404);
    const body = await bodyJson(request);
    if (!body) return json(request, env, { error: "ข้อมูลไม่ถูกต้อง" }, 400);
    const name = body.name === undefined ? row.name : cleanName(body.name);
    const parentId = body.parentId === undefined ? row.parent_id : (typeof body.parentId === "string" && body.parentId ? body.parentId : null);
    if (!name || name !== String(name).trim()) return json(request, env, { error: "ชื่อรายการไม่ถูกต้อง" }, 400);
    if (!await validParent(db, user.id, parentId)) return json(request, env, { error: "ไม่พบโฟลเดอร์ปลายทาง" }, 404);
    if (row.kind === "folder" && parentId) {
      const cycle = await db.prepare("WITH RECURSIVE descendants(id) AS (SELECT id FROM app_files WHERE id=? AND user_id=? UNION ALL SELECT f.id FROM app_files f JOIN descendants d ON f.parent_id=d.id WHERE f.user_id=?) SELECT id FROM descendants WHERE id=? LIMIT 1")
        .bind(row.id, user.id, user.id, parentId).first();
      if (cycle) return json(request, env, { error: "ไม่สามารถย้ายโฟลเดอร์เข้าไปในตัวเองหรือโฟลเดอร์ย่อยได้" }, 409);
    }
    if (!await nameAvailable(db, user.id, parentId, name, row.id)) return json(request, env, { error: "มีชื่อรายการนี้ในโฟลเดอร์แล้ว" }, 409);
    const deletedAt = body.deleted === true ? new Date().toISOString() : body.deleted === false ? null : row.deleted_at;
    const now = new Date().toISOString();
    await db.prepare("UPDATE app_files SET name=?,parent_id=?,deleted_at=?,modified_at=? WHERE id=? AND user_id=?")
      .bind(name, parentId, deletedAt, now, row.id, user.id).run();
    return json(request, env, { file: entry(await rowFor(db, user.id, row.id)) });
  }

  if (fileMatch && request.method === "DELETE") {
    const row = await rowFor(db, user.id, fileMatch[1]);
    if (!row) return json(request, env, { error: "ไม่พบรายการ" }, 404);
    if (row.kind === "folder") {
      const child = await db.prepare("SELECT id FROM app_files WHERE user_id=? AND parent_id=? LIMIT 1").bind(user.id, row.id).first();
      if (child) return json(request, env, { error: "โฟลเดอร์ยังมีรายการอยู่ กรุณาลบรายการภายในก่อน" }, 409);
    }
    if (row.object_key) await bucket.delete(row.object_key);
    await db.prepare("DELETE FROM app_files WHERE id=? AND user_id=?").bind(row.id, user.id).run();
    return json(request, env, { ok: true, id: row.id });
  }

  return json(request, env, { error: "Not found" }, 404);
}
