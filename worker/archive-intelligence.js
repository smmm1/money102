import { getStoredObject, classifyFile, readBoundedRequestBody, putStoredObject, deleteStoredObject } from "./documents.js";

const schemaReady = new WeakMap();
const encoder = new TextEncoder();

function json(request, env, body, status = 200, extraHeaders = {}) {
  const origin = request.headers.get("Origin") || "";
  const allowed = new Set([env.APP_ORIGIN, "https://back-up-mewkki.pages.dev", "https://money102.onrender.com", "https://money102-cloudflare.pages.dev", ...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(v => v.trim()) : [])].filter(Boolean));
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin",
    ...extraHeaders,
  };
  if (origin && allowed.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(body), { status, headers });
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function randomToken(size = 32) { return bytesToBase64Url(crypto.getRandomValues(new Uint8Array(size))); }
async function encryptShareToken(token, secret) {
  if (!secret || secret.length < 16) throw new Error("B2_APPLICATION_KEY is not configured or is too short");
  const keyBytes = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
  const key = await crypto.subtle.importKey("raw", keyBytes, {name:"AES-GCM"}, false, ["encrypt"]);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv}, key, encoder.encode(token)));
  const packed = new Uint8Array(iv.length + encrypted.length);
  packed.set(iv); packed.set(encrypted,iv.length);
  return bytesToBase64Url(packed);
}
async function decryptShareToken(value, secret) {
  if (!value || !secret || secret.length < 16) return null;
  try {
    const packed = Uint8Array.from(atob(value.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-value.length%4)%4)), c=>c.charCodeAt(0));
    const keyBytes = await crypto.subtle.digest("SHA-256", encoder.encode(secret));
    const key = await crypto.subtle.importKey("raw", keyBytes, {name:"AES-GCM"}, false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({name:"AES-GCM",iv:packed.slice(0,12)},key,packed.slice(12));
    return new TextDecoder().decode(plain);
  } catch { return null; }
}
async function digest(value) {
  const bytes = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return bytesToBase64Url(new Uint8Array(bytes));
}
async function passwordDigest(password, salt) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const result = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 160000 }, key, 256);
  return new Uint8Array(result);
}
function equalBytes(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
function uuid() { return crypto.randomUUID(); }
function safeFileName(value) { return String(value || "document").split(String.fromCharCode(92)).join("_").replace(/[\/"]/g, "_").replace(/[\x00-\x1f\x7f]/g, "_").slice(0, 180); }

async function ensureSchema(db) {
  let ready = schemaReady.get(db);
  if (!ready) {
    ready = (async () => {
      await db.prepare("CREATE TABLE IF NOT EXISTS document_tags (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,name TEXT NOT NULL,color TEXT NOT NULL DEFAULT '#78927B',created_at TEXT NOT NULL,UNIQUE(owner_id,name))").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_tags_owner ON document_tags(owner_id,name COLLATE NOCASE)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_tag_items (document_id TEXT NOT NULL,tag_id TEXT NOT NULL,owner_id TEXT NOT NULL,created_at TEXT NOT NULL,PRIMARY KEY(document_id,tag_id))").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_tag_items_tag ON document_tag_items(owner_id,tag_id)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_tag_items_document ON document_tag_items(owner_id,document_id)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_activity (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,document_id TEXT,document_name TEXT NOT NULL,action TEXT NOT NULL,details_json TEXT NOT NULL DEFAULT '{}',created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_activity_owner_created ON document_activity(owner_id,created_at DESC)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_activity_document ON document_activity(owner_id,document_id,created_at DESC)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_search_index (document_id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,extracted_text TEXT NOT NULL DEFAULT '',indexed_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_search_owner ON document_search_index(owner_id)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_shares (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,document_id TEXT NOT NULL,token_hash TEXT NOT NULL UNIQUE,password_salt TEXT,password_hash TEXT,expires_at TEXT NOT NULL,allow_download INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL,revoked_at TEXT,access_count INTEGER NOT NULL DEFAULT 0,last_accessed_at TEXT)").run();
      const shareColumns = await db.prepare("PRAGMA table_info(document_shares)").all();
      const existingShareColumns = new Set((shareColumns.results || []).map(column => column.name));
      for (const [column, definition] of [["page_view_count","INTEGER NOT NULL DEFAULT 0"],["preview_count","INTEGER NOT NULL DEFAULT 0"],["download_count","INTEGER NOT NULL DEFAULT 0"]]) {
        if (!existingShareColumns.has(column)) await db.prepare("ALTER TABLE document_shares ADD COLUMN "+column+" "+definition).run();
      }
      if (!existingShareColumns.has("token_encrypted")) await db.prepare("ALTER TABLE document_shares ADD COLUMN token_encrypted TEXT").run();
      if (!existingShareColumns.has("share_origin")) await db.prepare("ALTER TABLE document_shares ADD COLUMN share_origin TEXT").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_shares_owner ON document_shares(owner_id,created_at DESC)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_shares_expiry ON document_shares(expires_at) WHERE revoked_at IS NULL").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_share_access (token_hash TEXT PRIMARY KEY,share_id TEXT NOT NULL,expires_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_share_access_expiry ON document_share_access(expires_at)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS public_upload_limits (key_hash TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_share_unlock_limits (key_hash TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS archive_upload_requests (id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,folder_id TEXT,token_hash TEXT NOT NULL UNIQUE,title TEXT NOT NULL,description TEXT NOT NULL DEFAULT '',expires_at TEXT NOT NULL,created_at TEXT NOT NULL,closed_at TEXT,upload_count INTEGER NOT NULL DEFAULT 0,last_uploaded_at TEXT)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_archive_upload_requests_owner ON archive_upload_requests(owner_id,created_at DESC)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_archive_upload_requests_expiry ON archive_upload_requests(expires_at,closed_at)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS archive_upload_request_limits (key_hash TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL)").run();
    })();
    schemaReady.set(db, ready);
    ready.catch(() => schemaReady.delete(db));
  }
  await ready;
}

async function addActivity(db, ownerId, documentId, documentName, action, details = {}) {
  await db.prepare("INSERT INTO document_activity(id,owner_id,document_id,document_name,action,details_json,created_at) VALUES(?,?,?,?,?,?,?)")
    .bind(uuid(), ownerId, documentId || null, String(documentName || "เอกสาร").slice(0, 180), action, JSON.stringify(details).slice(0, 2000), new Date().toISOString()).run();
}

export async function recordDocumentActivity(request, env, user, response) {
  if (!user || !response?.ok || !env.DB) return;
  const url = new URL(request.url);
  if (!url.pathname.startsWith("/api/documents")) return;
  try {
    await ensureSchema(env.DB);
    const method = request.method;
    const path = url.pathname;
    if (path.endsWith("/content") && method === "GET") {
      const id = path.split("/").filter(Boolean).at(-2);
      const row = await env.DB.prepare("SELECT id,name FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
      if (row) await addActivity(env.DB,user.id,row.id,row.name,"viewed");
      return;
    }
    let payload = {};
    if (method === "POST" && path === "/api/documents") payload = await response.clone().json().catch(() => ({}));
    if (method === "PATCH") payload = await request.clone().json().catch(() => ({}));
    const id = method === "POST" && path === "/api/documents" ? payload.document?.id : path.match(/^\/api\/documents\/([0-9a-f-]{36})/i)?.[1];
    if (!id) return;
    const row = await env.DB.prepare("SELECT id,name FROM documents WHERE id=? AND owner_id=? UNION SELECT id,name FROM (SELECT id,name FROM document_activity WHERE document_id=? AND owner_id=? ORDER BY created_at DESC LIMIT 1)").bind(id,user.id,id,user.id).first();
    const name = payload.document?.name || row?.name || "เอกสาร";
    let action = "";
    if (method === "POST" && path === "/api/documents") action = "uploaded";
    else if (path.endsWith("/restore")) action = "restored";
    else if (path.endsWith("/permanent")) action = "permanently_deleted";
    else if (method === "DELETE") action = "moved_to_trash";
    else if (method === "PATCH") action = Object.hasOwn(payload,"name") ? "renamed" : Object.hasOwn(payload,"pinned") ? "pin_changed" : Object.hasOwn(payload,"folderId") ? "moved" : "updated";
    if (action) await addActivity(env.DB,user.id,id,name,action,method === "PATCH" ? payload : {});
    if (action === "permanently_deleted") {
      await env.DB.batch([
        env.DB.prepare("DELETE FROM document_tag_items WHERE document_id=? AND owner_id=?").bind(id,user.id),
        env.DB.prepare("DELETE FROM document_search_index WHERE document_id=? AND owner_id=?").bind(id,user.id),
        env.DB.prepare("UPDATE document_shares SET revoked_at=? WHERE document_id=? AND owner_id=? AND revoked_at IS NULL").bind(new Date().toISOString(),id,user.id),
        env.DB.prepare("DELETE FROM document_share_access WHERE share_id IN (SELECT id FROM document_shares WHERE document_id=? AND owner_id=?)").bind(id,user.id),
      ]);
    }
  } catch (error) {
    console.error("archive_activity_write_failed", error instanceof Error ? error.message : String(error));
  }
}

export async function handleArchiveIntelligenceRequest(request, env, user) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/archive/")) return null;
  if (!user) return json(request,env,{error:"กรุณาเข้าสู่ระบบใหม่"},401);
  if (!env.DB) return json(request,env,{error:"ฐานข้อมูลยังไม่พร้อม"},503);
  const db = env.DB;
  await ensureSchema(db);
  const now = new Date().toISOString();

  const indexMatch = path.match(/^\/api\/archive\/index\/([0-9a-f-]{36})$/i);
  if (indexMatch && request.method === "POST") {
    const documentId = indexMatch[1];
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 2 * 1024 * 1024) return json(request,env,{error:"ข้อความสำหรับจัดทำดัชนีมีขนาดใหญ่เกินไป"},413);
    const doc = await db.prepare("SELECT name,size_bytes FROM documents WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(documentId,user.id).first();
    if (!doc) return json(request,env,{error:"ไม่พบเอกสาร"},404);
    if (Number(doc.size_bytes) > 25 * 1024 * 1024) return json(request,env,{error:"ไฟล์มีขนาดเกิน 25 MB ไม่สามารถจัดทำดัชนีผ่านเบราว์เซอร์ได้"},415);
    const body = await request.json().catch(()=>null);
    if (typeof body?.text !== "string" || body.text.length > 500000) return json(request,env,{error:"ข้อความสำหรับค้นหาไม่ถูกต้องหรือยาวเกินไป"},400);
    const extracted = body.text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g," ").slice(0,500000);
    await db.prepare("INSERT INTO document_search_index(document_id,owner_id,extracted_text,indexed_at) VALUES(?,?,?,?) ON CONFLICT(document_id) DO UPDATE SET extracted_text=excluded.extracted_text,indexed_at=excluded.indexed_at")
      .bind(documentId,user.id,extracted,now).run();
    return json(request,env,{ok:true,indexedCharacters:extracted.length});
  }

  if (path === "/api/archive/search" && request.method === "GET") {
    const q = (url.searchParams.get("q") || "").trim().slice(0,100);
    const kind = (url.searchParams.get("kind") || "").trim().slice(0,30);
    const extension = (url.searchParams.get("ext") || "").trim().replace(/^\./,"").toLowerCase().slice(0,12);
    const from = url.searchParams.get("from") || "";
    const to = url.searchParams.get("to") || "";
    const minBytesRaw = url.searchParams.get("minBytes");
    const maxBytesRaw = url.searchParams.get("maxBytes");
    const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value+"T00:00:00Z"));
    if (kind && !["PDF","Excel","Word","รูปภาพ","อื่นๆ"].includes(kind)) return json(request,env,{error:"ประเภทไฟล์ไม่ถูกต้อง"},400);
    if (extension && !/^[a-z0-9]{1,12}$/.test(extension)) return json(request,env,{error:"นามสกุลไฟล์ไม่ถูกต้อง"},400);
    if ((from && !validDate(from)) || (to && !validDate(to)) || (from && to && from>to)) return json(request,env,{error:"ช่วงวันที่ไม่ถูกต้อง"},400);
    const minBytes = minBytesRaw === null || minBytesRaw === "" ? null : Number(minBytesRaw);
    const maxBytes = maxBytesRaw === null || maxBytesRaw === "" ? null : Number(maxBytesRaw);
    if ((minBytes !== null && (!Number.isSafeInteger(minBytes) || minBytes < 0)) || (maxBytes !== null && (!Number.isSafeInteger(maxBytes) || maxBytes < 0)) || (minBytes !== null && maxBytes !== null && minBytes>maxBytes)) {
      return json(request,env,{error:"ช่วงขนาดไฟล์ไม่ถูกต้อง"},400);
    }
    const conditions = [];
    const values = [user.id];
    if (q) {
      const like = "%"+q.replace(/[\\%_]/g,"\\$&")+"%";
      conditions.push("(d.name LIKE ? ESCAPE '\\' COLLATE NOCASE OR d.kind LIKE ? ESCAPE '\\' COLLATE NOCASE OR d.mime_type LIKE ? ESCAPE '\\' COLLATE NOCASE OR si.extracted_text LIKE ? ESCAPE '\\' COLLATE NOCASE OR EXISTS (SELECT 1 FROM document_tag_items ti JOIN document_tags t ON t.id=ti.tag_id WHERE ti.document_id=d.id AND ti.owner_id=d.owner_id AND t.name LIKE ? ESCAPE '\\' COLLATE NOCASE) OR EXISTS (SELECT 1 FROM document_folder_items fi JOIN document_folders f ON f.id=fi.folder_id AND f.owner_id=fi.owner_id WHERE fi.document_id=d.id AND fi.owner_id=d.owner_id AND f.name LIKE ? ESCAPE '\\' COLLATE NOCASE))");
      values.push(like,like,like,like,like,like);
    }
    if (kind) { conditions.push("d.kind=?"); values.push(kind); }
    if (extension) { conditions.push("LOWER(d.name) LIKE ?"); values.push("%."+extension); }
    if (from) { conditions.push("d.created_at>=?"); values.push(from+"T00:00:00.000Z"); }
    if (to) { const nextDay=new Date(Date.parse(to+"T00:00:00.000Z")+86400000).toISOString(); conditions.push("d.created_at<?"); values.push(nextDay); }
    if (minBytes !== null) { conditions.push("d.size_bytes>=?"); values.push(minBytes); }
    if (maxBytes !== null) { conditions.push("d.size_bytes<=?"); values.push(maxBytes); }
    const sql = `
      SELECT d.id,d.name,d.kind,d.mime_type,d.size_bytes,d.sha256,d.created_at,d.updated_at,
        (SELECT folder_id FROM document_folder_items i WHERE i.document_id=d.id AND i.owner_id=d.owner_id) AS folder_id,
        (SELECT GROUP_CONCAT(t.name, ', ') FROM document_tag_items ti JOIN document_tags t ON t.id=ti.tag_id AND t.owner_id=ti.owner_id WHERE ti.document_id=d.id AND ti.owner_id=d.owner_id) AS tags
      FROM documents d LEFT JOIN document_search_index si ON si.document_id=d.id AND si.owner_id=d.owner_id
      WHERE d.owner_id=? AND d.deleted_at IS NULL ${conditions.length ? "AND "+conditions.join(" AND ") : ""}
      ORDER BY d.updated_at DESC LIMIT 100
    `;
    const rows = await db.prepare(sql).bind(...values).all();
    return json(request,env,{results:rows.results || [],query:q});
  }

  if (path === "/api/archive/tags" && request.method === "GET") {
    const rows = await db.prepare("SELECT t.*,COUNT(i.document_id) AS file_count FROM document_tags t LEFT JOIN document_tag_items i ON i.tag_id=t.id AND i.owner_id=t.owner_id WHERE t.owner_id=? GROUP BY t.id ORDER BY t.name COLLATE NOCASE").bind(user.id).all();
    return json(request,env,{tags:rows.results || []});
  }
  if (path === "/api/archive/tags" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === "string" ? body.name.trim().normalize("NFC").slice(0,40) : "";
    const color = typeof body?.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : "#78927B";
    if (!name || /[\u0000-\u001f\u007f]/.test(name)) return json(request,env,{error:"ชื่อป้ายกำกับไม่ถูกต้อง"},400);
    const id = uuid();
    try {
      await db.prepare("INSERT INTO document_tags(id,owner_id,name,color,created_at) VALUES(?,?,?,?,?)").bind(id,user.id,name,color,now).run();
    } catch { return json(request,env,{error:"มีป้ายกำกับชื่อนี้แล้ว"},409); }
    return json(request,env,{tag:{id,name,color,file_count:0,created_at:now}},201);
  }

  const tagMatch = path.match(/^\/api\/archive\/tags\/([0-9a-f-]{36})$/i);
  if (tagMatch) {
    const id = tagMatch[1];
    const tag = await db.prepare("SELECT * FROM document_tags WHERE id=? AND owner_id=?").bind(id,user.id).first();
    if (!tag) return json(request,env,{error:"ไม่พบป้ายกำกับ"},404);
    if (request.method === "PATCH") {
      const body = await request.json().catch(() => null);
      const name = typeof body?.name === "string" ? body.name.trim().normalize("NFC").slice(0,40) : tag.name;
      const color = typeof body?.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : tag.color;
      if (!name || /[\u0000-\u001f\u007f]/.test(name)) return json(request,env,{error:"ชื่อป้ายกำกับไม่ถูกต้อง"},400);
      try { await db.prepare("UPDATE document_tags SET name=?,color=? WHERE id=? AND owner_id=?").bind(name,color,id,user.id).run(); }
      catch { return json(request,env,{error:"มีป้ายกำกับชื่อนี้แล้ว"},409); }
      return json(request,env,{tag:{...tag,name,color}});
    }
    if (request.method === "DELETE") {
      await db.batch([
        db.prepare("DELETE FROM document_tag_items WHERE tag_id=? AND owner_id=?").bind(id,user.id),
        db.prepare("DELETE FROM document_tags WHERE id=? AND owner_id=?").bind(id,user.id),
      ]);
      return json(request,env,{ok:true});
    }
    return json(request,env,{error:"ไม่รองรับคำขอนี้"},405);
  }

  const tagDocs = path.match(/^\/api\/archive\/documents\/([0-9a-f-]{36})\/tags$/i);
  if (tagDocs && request.method === "PUT") {
    const documentId = tagDocs[1];
    const doc = await db.prepare("SELECT id FROM documents WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(documentId,user.id).first();
    if (!doc) return json(request,env,{error:"ไม่พบเอกสาร"},404);
    const body = await request.json().catch(() => null);
    if (!Array.isArray(body?.tagIds) || body.tagIds.length > 30 || body.tagIds.some(id => typeof id !== "string")) return json(request,env,{error:"รายการป้ายกำกับไม่ถูกต้อง"},400);
    const ids = [...new Set(body.tagIds)];
    if (ids.length) {
      const placeholders = ids.map(() => "?").join(",");
      const valid = await db.prepare(`SELECT id FROM document_tags WHERE owner_id=? AND id IN (${placeholders})`).bind(user.id,...ids).all();
      if ((valid.results || []).length !== ids.length) return json(request,env,{error:"พบป้ายกำกับที่ไม่มีสิทธิ์ใช้งาน"},403);
    }
    const statements = [db.prepare("DELETE FROM document_tag_items WHERE document_id=? AND owner_id=?").bind(documentId,user.id)];
    for (const id of ids) statements.push(db.prepare("INSERT INTO document_tag_items(document_id,tag_id,owner_id,created_at) VALUES(?,?,?,?)").bind(documentId,id,user.id,now));
    await db.batch(statements);
    return json(request,env,{ok:true,tagIds:ids});
  }

  if (path === "/api/archive/activity" && request.method === "GET") {
    const requestedLimit = Number(url.searchParams.get("limit") || 1000);
    const limit = Number.isInteger(requestedLimit) ? Math.min(1000,Math.max(1,requestedLimit)) : 1000;
    const requestedDays = Number(url.searchParams.get("timelineDays") || 365);
    const timelineDays = Number.isInteger(requestedDays) ? Math.min(730,Math.max(1,requestedDays)) : 365;
    const since = new Date(Date.now()-timelineDays*86400000).toISOString();
    const [rows,timelineRows] = await Promise.all([
      db.prepare("SELECT id,document_id,document_name,action,details_json,created_at FROM document_activity WHERE owner_id=? ORDER BY created_at DESC LIMIT ?").bind(user.id,limit).all(),
      db.prepare("SELECT date(created_at) AS day,COUNT(*) AS count FROM document_activity WHERE owner_id=? AND created_at>=? GROUP BY date(created_at) ORDER BY day ASC").bind(user.id,since).all(),
    ]);
    return json(request,env,{
      activity:(rows.results || []).map(row=>({...row,details:JSON.parse(row.details_json || "{}")})),
      timeline:(timelineRows.results || []).map(row=>({day:row.day,count:Number(row.count)||0})),
      timelineDays,
      activityLimit:limit,
    });
  }

  if (path === "/api/archive/analytics" && request.method === "GET") {
    const [summary,kinds,largest,duplicates] = await Promise.all([
      db.prepare("SELECT COUNT(*) AS files,COALESCE(SUM(size_bytes),0) AS bytes,COALESCE(AVG(size_bytes),0) AS average_bytes,COALESCE(MAX(size_bytes),0) AS largest_bytes FROM documents WHERE owner_id=? AND deleted_at IS NULL").bind(user.id).first(),
      db.prepare("SELECT kind,COUNT(*) AS files,COALESCE(SUM(size_bytes),0) AS bytes FROM documents WHERE owner_id=? AND deleted_at IS NULL GROUP BY kind ORDER BY bytes DESC").bind(user.id).all(),
      db.prepare("SELECT id,name,kind,size_bytes,updated_at FROM documents WHERE owner_id=? AND deleted_at IS NULL ORDER BY size_bytes DESC LIMIT 10").bind(user.id).all(),
      db.prepare("SELECT sha256,COUNT(*) AS copies,COALESCE(SUM(size_bytes),0) AS bytes FROM documents WHERE owner_id=? AND deleted_at IS NULL GROUP BY sha256 HAVING COUNT(*)>1 ORDER BY bytes DESC LIMIT 20").bind(user.id).all(),
    ]);
    const dupes = (duplicates.results || []).reduce((sum,row)=>sum + Number(row.bytes || 0) * (Number(row.copies || 1) - 1) / Number(row.copies || 1),0);
    return json(request,env,{summary:summary || {files:0,bytes:0,average_bytes:0,largest_bytes:0},kinds:kinds.results || [],largest:largest.results || [],duplicateGroups:duplicates.results || [],potentialDuplicateBytes:dupes});
  }


  if (path === "/api/archive/upload-requests" && request.method === "GET") {
    const rows = await db.prepare("SELECT r.id,r.folder_id,r.title,r.description,r.expires_at,r.created_at,r.closed_at,r.upload_count,r.last_uploaded_at,COALESCE(f.name,'คลังหลัก') AS folder_name FROM archive_upload_requests r LEFT JOIN document_folders f ON f.id=r.folder_id AND f.owner_id=r.owner_id WHERE r.owner_id=? ORDER BY r.created_at DESC LIMIT 100").bind(user.id).all();
    return json(request,env,{requests:rows.results || []});
  }
  if (path === "/api/archive/upload-requests" && request.method === "POST") {
    const body = await request.json().catch(()=>null);
    const title = typeof body?.title === "string" ? body.title.trim().slice(0,100) : "";
    const description = typeof body?.description === "string" ? body.description.trim().slice(0,500) : "";
    const folderId = typeof body?.folderId === "string" && body.folderId ? body.folderId : null;
    const hours = Number(body?.expiresInHours ?? 168);
    if (!title || !Number.isInteger(hours) || hours < 1 || hours > 720) return json(request,env,{error:"กรุณาระบุชื่อคำขอและวันหมดอายุให้ถูกต้อง"},400);
    if (folderId) {
      const folder = await db.prepare("SELECT id FROM document_folders WHERE id=? AND owner_id=?").bind(folderId,user.id).first();
      if (!folder) return json(request,env,{error:"ไม่พบโฟลเดอร์ปลายทาง"},404);
    }
    const id=uuid(), token=randomToken(32), tokenHash=await digest(token), expiresAt=new Date(Date.now()+hours*3600000).toISOString();
    await db.prepare("INSERT INTO archive_upload_requests(id,owner_id,folder_id,token_hash,title,description,expires_at,created_at) VALUES(?,?,?,?,?,?,?,?)").bind(id,user.id,folderId,tokenHash,title,description,expiresAt,now).run();
    const origin=request.headers.get("Origin")||"";
    const allowed=new Set([env.APP_ORIGIN,"https://back-up-mewkki.pages.dev",...(typeof env.ALLOWED_ORIGINS==="string"?env.ALLOWED_ORIGINS.split(",").map(v=>v.trim()):[])].filter(Boolean));
    const base=(origin&&allowed.has(origin)?origin:env.APP_ORIGIN||"https://back-up-mewkki.pages.dev").replace(/\/+$/,"");
    await addActivity(db,user.id,null,title,"upload_request_created",{expiresAt,folderId});
    return json(request,env,{uploadRequest:{id,title,description,folderId,expiresAt,url:base+"/request/"+token}},201);
  }
  const uploadRequestMatch=path.match(/^\/api\/archive\/upload-requests\/([0-9a-f-]{36})(?:\/(close|reopen))?$/i);
  if (uploadRequestMatch && ["DELETE","POST"].includes(request.method)) {
    const [,id,action]=uploadRequestMatch;
    const row=await db.prepare("SELECT id,title,closed_at,expires_at,upload_count FROM archive_upload_requests WHERE id=? AND owner_id=?").bind(id,user.id).first();
    if(!row) return json(request,env,{error:"ไม่พบคำขอรับไฟล์"},404);
    if(request.method==="DELETE"){
      await addActivity(db,user.id,null,row.title,"upload_request_deleted",{requestId:id,uploadCount:row.upload_count||0});
      await db.prepare("DELETE FROM archive_upload_requests WHERE id=? AND owner_id=?").bind(id,user.id).run();
      return json(request,env,{ok:true,deleted:true});
    } else if(action==="close"){
      await db.prepare("UPDATE archive_upload_requests SET closed_at=? WHERE id=? AND owner_id=?").bind(now,id,user.id).run();
    } else if(action==="reopen"){
      if(row.expires_at<=now) return json(request,env,{error:"ลิงก์หมดอายุแล้ว ไม่สามารถเปิดรับซ้ำได้"},409);
      await db.prepare("UPDATE archive_upload_requests SET closed_at=NULL WHERE id=? AND owner_id=?").bind(id,user.id).run();
    } else return json(request,env,{error:"ไม่รองรับคำขอนี้"},405);
    return json(request,env,{ok:true});
  }


  if (uploadRequestMatch && request.method === "PATCH") {
    const id = uploadRequestMatch[1];
    const row = await db.prepare("SELECT id,expires_at,closed_at FROM archive_upload_requests WHERE id=? AND owner_id=?").bind(id,user.id).first();
    if (!row) return json(request,env,{error:"ไม่พบคำขอรับไฟล์"},404);
    const body = await request.json().catch(() => null);
    if (!body || (body.expiresInHours === undefined && body.closed === undefined)) return json(request,env,{error:"ไม่มีข้อมูลที่ต้องการเปลี่ยน"},400);
    let expiresAt = row.expires_at;
    if (body.expiresInHours !== undefined) {
      const hours = Number(body.expiresInHours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 720) return json(request,env,{error:"ระยะเวลาต้องอยู่ระหว่าง 1–720 ชั่วโมง"},400);
      expiresAt = new Date(Date.now()+hours*3600000).toISOString();
    }
    if (body.closed !== undefined && typeof body.closed !== "boolean") return json(request,env,{error:"สถานะลิงก์ไม่ถูกต้อง"},400);
    const closedAt = body.closed === undefined ? row.closed_at : (body.closed ? now : null);
    await db.prepare("UPDATE archive_upload_requests SET expires_at=?,closed_at=? WHERE id=? AND owner_id=?").bind(expiresAt,closedAt,id,user.id).run();
    await addActivity(db,user.id,null,"ลิงก์รับไฟล์",body.closed === undefined ? "upload_request_expiry_changed" : (body.closed ? "upload_request_closed" : "upload_request_reopened"),{requestId:id,expiresAt});
    return json(request,env,{ok:true,expiresAt,closedAt});
  }

  if (path === "/api/archive/shares" && request.method === "GET") {
    const rows = await db.prepare("SELECT s.id,s.document_id,COALESCE(d.name,s.document_id) AS document_name,s.expires_at,s.allow_download,s.created_at,s.revoked_at,s.access_count,s.page_view_count,s.preview_count,s.download_count,s.last_accessed_at,s.token_encrypted,s.share_origin,(s.password_hash IS NOT NULL) AS password_protected FROM document_shares s LEFT JOIN documents d ON d.id=s.document_id AND d.owner_id=s.owner_id WHERE s.owner_id=? ORDER BY s.created_at DESC LIMIT 100").bind(user.id).all();
    const shares = await Promise.all((rows.results || []).map(async row => {
      const token = await decryptShareToken(row.token_encrypted,env.B2_APPLICATION_KEY);
      const {token_encrypted,share_origin,...safeRow} = row;
      return {...safeRow,share_url:token ? (share_origin || env.APP_ORIGIN || "https://back-up-mewkki.pages.dev").replace(/\/+$/,"")+"/share/"+token : null};
    }));
    return json(request,env,{shares});
  }

  if (path === "/api/archive/shares" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    const documentId = typeof body?.documentId === "string" ? body.documentId : "";
    const requestedHours = Number(body?.expiresInHours ?? 24);
    if (!Number.isFinite(requestedHours)) return json(request,env,{error:"ระยะเวลาหมดอายุไม่ถูกต้อง"},400);
    const hours = Math.min(720,Math.max(1,Math.floor(requestedHours)));
    const password = typeof body?.password === "string" ? body.password : "";
    const allowDownload = body?.allowDownload === true;
    if (password && (password.length < 8 || password.length > 128)) return json(request,env,{error:"รหัสผ่านต้องมีความยาว 8–128 ตัวอักษร"},400);
    const doc = await db.prepare("SELECT id,name FROM documents WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(documentId,user.id).first();
    if (!doc) return json(request,env,{error:"ไม่พบเอกสารหรือเอกสารอยู่ในถังขยะ"},404);
    const id = uuid();
    const token = randomToken(32);
    const tokenHash = await digest(token);
    let salt = null, passHash = null;
    if (password) {
      salt = randomToken(16);
      passHash = bytesToBase64Url(await passwordDigest(password,Uint8Array.from(atob(salt.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-salt.length%4)%4)),c=>c.charCodeAt(0))));
    }
    const expiresAt = new Date(Date.now() + hours * 3600000).toISOString();
    const requestOrigin = request.headers.get("Origin") || "";
    const allowedShareOrigins = new Set([env.APP_ORIGIN,"https://back-up-mewkki.pages.dev","https://money102.onrender.com","https://money102-cloudflare.pages.dev",...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(v=>v.trim()) : [])].filter(Boolean));
    const base = (requestOrigin && allowedShareOrigins.has(requestOrigin) ? requestOrigin : env.APP_ORIGIN || "https://back-up-mewkki.pages.dev").replace(/\/+$/,"");
    const encryptedToken = await encryptShareToken(token,env.B2_APPLICATION_KEY);
    await db.prepare("INSERT INTO document_shares(id,owner_id,document_id,token_hash,password_salt,password_hash,expires_at,allow_download,created_at,token_encrypted,share_origin) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,user.id,documentId,tokenHash,salt,passHash,expiresAt,allowDownload?1:0,now,encryptedToken,base).run();
    await addActivity(db,user.id,documentId,doc.name,"share_created",{expiresAt,allowDownload,passwordProtected:Boolean(password)});
    return json(request,env,{share:{id,documentId,documentName:doc.name,token,url:base+"/share/"+token,expiresAt,allowDownload,passwordProtected:Boolean(password)}},201);
  }

  const shareMatch = path.match(/^\/api\/archive\/shares\/([^/]{1,512})$/);
  let shareId = null;
  if (shareMatch) {
    try { shareId = decodeURIComponent(shareMatch[1]); } catch { return json(request,env,{error:"รหัสลิงก์ไม่ถูกต้อง"},400); }
    if (!/^[A-Za-z0-9._~-]{1,200}$/.test(shareId)) return json(request,env,{error:"รหัสลิงก์ไม่ถูกต้อง"},400);
  }
  if (shareMatch && request.method === "PATCH") {
    const id = shareId;
    const row = await db.prepare("SELECT id,expires_at,revoked_at,allow_download FROM document_shares WHERE id=? AND owner_id=?").bind(id,user.id).first();
    if (!row) return json(request,env,{error:"ไม่พบลิงก์แชร์"},404);
    const body = await request.json().catch(() => null);
    if (!body || (body.expiresInHours === undefined && body.active === undefined && body.allowDownload === undefined)) return json(request,env,{error:"ไม่มีข้อมูลที่ต้องการเปลี่ยน"},400);
    let expiresAt = row.expires_at;
    if (body.expiresInHours !== undefined) {
      const hours = Number(body.expiresInHours);
      if (!Number.isInteger(hours) || hours < 1 || hours > 720) return json(request,env,{error:"ระยะเวลาต้องอยู่ระหว่าง 1–720 ชั่วโมง"},400);
      expiresAt = new Date(Date.now()+hours*3600000).toISOString();
    }
    if (body.active !== undefined && typeof body.active !== "boolean") return json(request,env,{error:"สถานะลิงก์ไม่ถูกต้อง"},400);
    if (body.allowDownload !== undefined && typeof body.allowDownload !== "boolean") return json(request,env,{error:"สิทธิ์ดาวน์โหลดไม่ถูกต้อง"},400);
    const revokedAt = body.active === undefined ? row.revoked_at : (body.active ? null : now);
    const allowDownload = body.allowDownload === undefined ? row.allow_download : (body.allowDownload ? 1 : 0);
    await db.prepare("UPDATE document_shares SET expires_at=?,revoked_at=?,allow_download=? WHERE id=? AND owner_id=?").bind(expiresAt,revokedAt,allowDownload,id,user.id).run();
    await addActivity(db,user.id,null,"ลิงก์แชร์",body.active === undefined ? "share_settings_changed" : (body.active ? "share_reopened" : "share_paused"),{shareId:id,expiresAt,allowDownload:Boolean(allowDownload)});
    return json(request,env,{ok:true,expiresAt,active:!revokedAt,allowDownload:Boolean(allowDownload)});
  }
  if (shareMatch && request.method === "DELETE") {
    const id = shareId;
    const row = await db.prepare("SELECT id,document_id FROM document_shares WHERE id=? AND owner_id=?").bind(id,user.id).first();
    if (!row) return json(request,env,{error:"ไม่พบลิงก์แชร์"},404);
    await addActivity(db,user.id,row.document_id,"ลิงก์แชร์","share_deleted",{shareId:id});
    await env.DB.batch([
      env.DB.prepare("DELETE FROM document_share_access WHERE share_id=?").bind(id),
      env.DB.prepare("DELETE FROM document_shares WHERE id=? AND owner_id=?").bind(id,user.id)
    ]);
    return json(request,env,{ok:true,deleted:true});
  }

  return json(request,env,{error:"ไม่รองรับคำขอนี้"},404);
}

export async function cleanupExpiredArchiveShares(env) {
  if (!env.DB) return;
  const now = new Date().toISOString();
  await ensureSchema(env.DB);
  await env.DB.prepare("DELETE FROM document_share_access WHERE expires_at<=?").bind(now).run();
  await env.DB.prepare("DELETE FROM document_share_unlock_limits WHERE window_started_at<?").bind(Date.now()-86400000).run();
  await env.DB.prepare("DELETE FROM public_upload_limits WHERE window_started_at<?").bind(Date.now()-86400000).run();
  await env.DB.prepare("DELETE FROM document_activity WHERE created_at<?").bind(new Date(Date.now()-365*86400000).toISOString()).run();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM document_tag_items WHERE NOT EXISTS (SELECT 1 FROM documents d WHERE d.id=document_tag_items.document_id AND d.owner_id=document_tag_items.owner_id)"),
    env.DB.prepare("DELETE FROM document_search_index WHERE NOT EXISTS (SELECT 1 FROM documents d WHERE d.id=document_search_index.document_id AND d.owner_id=document_search_index.owner_id)"),
    env.DB.prepare("UPDATE document_shares SET revoked_at=? WHERE revoked_at IS NULL AND NOT EXISTS (SELECT 1 FROM documents d WHERE d.id=document_shares.document_id AND d.owner_id=document_shares.owner_id)").bind(now),
    env.DB.prepare("DELETE FROM document_share_access WHERE share_id IN (SELECT id FROM document_shares WHERE revoked_at IS NOT NULL)"),
  ]);
}

export async function handlePublicShareRequest(request, env) {
  const url = new URL(request.url);
  const match = url.pathname.match(/^\/api\/public-shares\/([A-Za-z0-9_-]{30,80})(?:\/(unlock|content))?$/);
  if (!match) return null;
  if (!env.DB) return json(request,env,{error:"ระบบแชร์ยังไม่พร้อม"},503);
  const token = match[1], action = match[2] || "";
  await ensureSchema(env.DB);
  const tokenHash = await digest(token);
  const now = new Date().toISOString();
  const share = await env.DB.prepare("SELECT s.*,d.name,d.mime_type,d.size_bytes,d.storage_key,d.deleted_at FROM document_shares s LEFT JOIN documents d ON d.id=s.document_id AND d.owner_id=s.owner_id WHERE s.token_hash=?").bind(tokenHash).first();
  if (!share) return json(request,env,{code:"share_not_found",error:"ไม่พบลิงก์ไฟล์นี้"},404);
  if (share.revoked_at) return json(request,env,{code:"share_revoked",error:"เจ้าของไฟล์ปิดสิทธิ์การเข้าถึงแล้ว"},410);
  if (share.expires_at <= now) return json(request,env,{code:"share_expired",error:"ลิงก์นี้หมดอายุแล้ว"},410);
  if (share.deleted_at || !share.name || !share.storage_key) return json(request,env,{code:"share_unavailable",error:"ไฟล์ต้นฉบับไม่พร้อมให้ใช้งาน"},410);

  if (!action && request.method === "GET") {
    await env.DB.prepare("UPDATE document_shares SET last_accessed_at=?,page_view_count=page_view_count+1 WHERE id=?").bind(now,share.id).run();
    return json(request,env,{share:{name:share.name,mimeType:share.mime_type,size:share.size_bytes,expiresAt:share.expires_at,passwordRequired:Boolean(share.password_hash),allowDownload:Boolean(share.allow_download)}});
  }

  if (action === "unlock" && request.method === "POST") {
    if (!share.password_hash) return json(request,env,{error:"ลิงก์นี้ไม่ได้ตั้งรหัสผ่าน"},400);
    const body = await request.json().catch(()=>null);
    const password = typeof body?.password === "string" ? body.password : "";
    if (password.length < 8 || password.length > 128 || !share.password_salt) return json(request,env,{error:"รหัสผ่านไม่ถูกต้อง"},400);
    const windowStartedAt = Math.floor(Date.now()/900000)*900000;
    const ip = request.headers.get("CF-Connecting-IP") || "unknown";
    const rateKey = await digest("share-unlock:"+share.id+":"+ip);
    const rate = await env.DB.prepare("INSERT INTO document_share_unlock_limits(key_hash,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts")
      .bind(rateKey,windowStartedAt,windowStartedAt-900000,windowStartedAt-900000).first();
    if (Number(rate?.attempts || 0) > 8) {
      const retryAfter = Math.max(1,Math.ceil((windowStartedAt+900000-Date.now())/1000));
      return json(request,env,{error:"ลองรหัสผ่านหลายครั้งเกินไป กรุณารอแล้วลองใหม่"},429,{"Retry-After":String(retryAfter)});
    }
    const salt = Uint8Array.from(atob(share.password_salt.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-share.password_salt.length%4)%4)),c=>c.charCodeAt(0));
    const actual = await passwordDigest(password,salt);
    const expected = Uint8Array.from(atob(share.password_hash.replace(/-/g,"+").replace(/_/g,"/")+"=".repeat((4-share.password_hash.length%4)%4)),c=>c.charCodeAt(0));
    if (!equalBytes(actual,expected)) return json(request,env,{error:"รหัสผ่านไม่ถูกต้อง"},401);
    await env.DB.prepare("DELETE FROM document_share_unlock_limits WHERE key_hash=?").bind(rateKey).run();
    const access = randomToken(32);
    const accessHash = await digest(access);
    const expires = new Date(Date.now()+10*60*1000).toISOString();
    await env.DB.prepare("INSERT INTO document_share_access(token_hash,share_id,expires_at) VALUES(?,?,?)").bind(accessHash,share.id,expires).run();
    return json(request,env,{accessToken:access,expiresAt:expires});
  }

  if (action === "content" && request.method === "GET") {
    if (share.password_hash) {
      const authorization = request.headers.get("Authorization") || "";
      const access = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
      if (!access) return json(request,env,{error:"กรุณาปลดล็อกลิงก์ก่อน"},401);
      const accessHash = await digest(access);
      const session = await env.DB.prepare("SELECT token_hash FROM document_share_access WHERE token_hash=? AND share_id=? AND expires_at>?").bind(accessHash,share.id,now).first();
      if (!session) return json(request,env,{error:"สิทธิ์เข้าถึงหมดอายุ กรุณาปลดล็อกใหม่"},401);
    }
    const download = url.searchParams.get("download") === "1";
    if (download && !share.allow_download) return json(request,env,{error:"เจ้าของลิงก์ไม่อนุญาตให้ดาวน์โหลด"},403);
    const object = await getStoredObject(env,share.storage_key);
    if (!object?.body) return json(request,env,{error:"ไม่พบไฟล์ต้นฉบับ"},404);
    await env.DB.prepare("UPDATE document_shares SET access_count=access_count+1,last_accessed_at=?,preview_count=preview_count+? ,download_count=download_count+? WHERE id=?").bind(now,download?0:1,download?1:0,share.id).run();
    const origin = request.headers.get("Origin") || "";
    const allowedOrigins = new Set([env.APP_ORIGIN,"https://back-up-mewkki.pages.dev","https://money102.onrender.com","https://money102-cloudflare.pages.dev",...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(v=>v.trim()) : [])].filter(Boolean));
    return new Response(object.body,{status:object.status || 200,headers:{
      "Content-Type":share.mime_type || "application/octet-stream",
      "Content-Length":String(object.size || share.size_bytes),
      "Content-Disposition":(download?"attachment":"inline")+"; filename*=UTF-8''"+encodeURIComponent(safeFileName(share.name)),
      "Cache-Control":"private, no-store",
      "X-Content-Type-Options":"nosniff",
      "Referrer-Policy":"no-referrer",
      "Content-Security-Policy":"default-src 'none'; sandbox",
      "Vary":"Origin",
      "Access-Control-Expose-Headers":"Content-Disposition, Content-Length",
      ...(origin && allowedOrigins.has(origin) ? {"Access-Control-Allow-Origin":origin} : {}),
    }});
  }
  return json(request,env,{error:"ไม่รองรับคำขอนี้"},405);
}


export async function handlePublicUploadRequest(request, env) {
  const url=new URL(request.url);
  const match=url.pathname.match(/^\/api\/public-upload-requests\/([A-Za-z0-9_-]{30,80})(?:\/(upload))?$/);
  if(!match) return null;
  if(!env.DB) return json(request,env,{error:"ระบบรับไฟล์ยังไม่พร้อม"},503);
  await ensureSchema(env.DB);
  const token=match[1], action=match[2]||"";
  const tokenHash=await digest(token), now=new Date().toISOString();
  const row=await env.DB.prepare("SELECT r.*,COALESCE(f.name,'คลังหลัก') AS folder_name FROM archive_upload_requests r LEFT JOIN document_folders f ON f.id=r.folder_id AND f.owner_id=r.owner_id WHERE r.token_hash=?").bind(tokenHash).first();
  if(!row || row.closed_at || row.expires_at<=now) return json(request,env,{error:"ลิงก์รับไฟล์หมดอายุหรือปิดรับแล้ว"},404);
  if(!action && request.method==="GET") return json(request,env,{request:{title:row.title,description:row.description,folderName:row.folder_name,expiresAt:row.expires_at,maxFileBytes:20*1024*1024}});
  if(action==="upload" && request.method==="POST"){
    const uploadWindow=Math.floor(Date.now()/900000)*900000;
    const visitor=request.headers.get("CF-Connecting-IP")||"unknown";
    const uploadKey=await digest("public-upload:"+row.id+":"+visitor);
    const attempt=await env.DB.prepare("INSERT INTO public_upload_limits(key_hash,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN window_started_at=? THEN attempts+1 ELSE 1 END, window_started_at=? RETURNING attempts").bind(uploadKey,uploadWindow,uploadWindow,uploadWindow).first();
    if(Number(attempt?.attempts||0)>20){
      const retryAfter=Math.max(1,Math.ceil((uploadWindow+900000-Date.now())/1000));
      return new Response(JSON.stringify({error:"ส่งไฟล์ถี่เกินไป กรุณารอสักครู่แล้วลองใหม่"}),{status:429,headers:{"Content-Type":"application/json","Retry-After":String(retryAfter)}});
    }
    const maxBytes=20*1024*1024, contentLength=Number(request.headers.get("Content-Length")||0);
    if(contentLength>maxBytes+128*1024) return json(request,env,{error:"ไฟล์มีขนาดเกิน 20 MB"},413);
    const ip=request.headers.get("CF-Connecting-IP")||"unknown";
    const windowStartedAt=Math.floor(Date.now()/600000)*600000;
    const limitKey=await digest("upload-request:"+row.id+":"+ip);
    const limit=await env.DB.prepare("INSERT INTO archive_upload_request_limits(key_hash,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(key_hash) DO UPDATE SET attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts").bind(limitKey,windowStartedAt,windowStartedAt-600000,windowStartedAt-600000).first();
    if(Number(limit?.attempts||0)>8) return json(request,env,{error:"อัปโหลดถี่เกินไป กรุณารอ 10 นาทีแล้วลองใหม่"},429,{"Retry-After":"600"});
    let form;
    try{
      const bytes=await readBoundedRequestBody(request,maxBytes+128*1024);
      form=await new Request(request.url,{method:"POST",headers:request.headers,body:bytes}).formData();
    }catch(e){const large=e instanceof Error&&e.message.includes("เกินกำหนด");return json(request,env,{error:large?"ไฟล์มีขนาดเกิน 20 MB":"รูปแบบข้อมูลอัปโหลดไม่ถูกต้อง"},large?413:400);}
    const file=form.get("file");
    if(!(file instanceof File)||file.size<1) return json(request,env,{error:"ไม่พบไฟล์หรือไฟล์ว่าง"},400);
    if(file.size>maxBytes) return json(request,env,{error:"ไฟล์มีขนาดเกิน 20 MB"},413);
    const name=String(file.name||"").normalize("NFC").replace(/[\/\r\n"]/g,"_").replace(/[\x00-\x1f\x7f]/g,"_").trim().slice(0,180);
    if(!name) return json(request,env,{error:"ชื่อไฟล์ไม่ถูกต้อง"},400);
    const bytes=new Uint8Array(await file.arrayBuffer());
    let detected;
    try{detected=await classifyFile(file,bytes);}catch(e){return json(request,env,{error:e instanceof Error?e.message:"ไม่อนุญาตไฟล์ชนิดนี้"},415);}
    const sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))).map(v=>v.toString(16).padStart(2,"0")).join("");
    const duplicate=await env.DB.prepare("SELECT id FROM documents WHERE owner_id=? AND sha256=? AND deleted_at IS NULL LIMIT 1").bind(row.owner_id,sha256).first();
    // Same bytes already received: accept quietly so the uploader cannot learn what is already in the archive.
    if(duplicate) return json(request,env,{ok:true,name,size:file.size,duplicate:true},200);
    const documentId=uuid(), storageKey="private/"+row.owner_id+"/"+documentId, createdAt=new Date().toISOString();
    let stored=false, inserted=false;
    try{
      await putStoredObject(env,storageKey,bytes,{contentType:detected.mime}); stored=true;
      const documentInsert=env.DB.prepare("INSERT INTO documents(id,owner_id,name,original_name,kind,mime_type,size_bytes,sha256,storage_key,pinned,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,0,?,?)").bind(documentId,row.owner_id,name,name,detected.kind,detected.mime,file.size,sha256,storageKey,createdAt,createdAt);
      if(row.folder_id){
        const folderLink=env.DB.prepare("INSERT INTO document_folder_items(document_id,folder_id,owner_id,created_at) VALUES(?,?,?,?)").bind(documentId,row.folder_id,row.owner_id,createdAt);
        await env.DB.batch([documentInsert,folderLink]);
      } else {
        await documentInsert.run();
      }
      inserted=true;
      await env.DB.prepare("UPDATE archive_upload_requests SET upload_count=upload_count+1,last_uploaded_at=? WHERE id=? AND closed_at IS NULL AND expires_at>?").bind(createdAt,row.id,createdAt).run();
      await addActivity(env.DB,row.owner_id,documentId,name,"uploaded_via_request",{requestId:row.id,requestTitle:row.title,sizeBytes:file.size});
      return json(request,env,{ok:true,name,size:file.size},201);
    }catch(e){
      // Undo both halves so no half-saved row is left behind: the database row first, then the stored file.
      if(inserted) await env.DB.batch([env.DB.prepare("DELETE FROM document_folder_items WHERE document_id=?").bind(documentId),env.DB.prepare("DELETE FROM documents WHERE id=? AND owner_id=?").bind(documentId,row.owner_id)]).catch(()=>{});
      if(stored) await deleteStoredObject(env,storageKey).catch(()=>{});
      console.error("public_upload_request_failed",e instanceof Error?e.message:String(e));
      return json(request,env,{error:"รับไฟล์ไม่สำเร็จ กรุณาลองใหม่"},502);
    }
  }
  return json(request,env,{error:"ไม่รองรับคำขอนี้"},405);
}
