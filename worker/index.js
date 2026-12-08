import { handleDocumentRequest, purgeExpiredDocuments } from "./documents.js";

const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const PASSWORD_ITERATIONS = 100_000;

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = new Set([env.APP_ORIGIN, "https://money102.onrender.com", "https://money102-cloudflare.pages.dev", "http://localhost:5173", "http://127.0.0.1:5173"].filter(Boolean));
  let isBackupPagesOrigin = false;
  try {
    const parsedOrigin = new URL(origin);
    isBackupPagesOrigin = parsedOrigin.protocol === "https:" && (parsedOrigin.hostname === "back-up-mewkki.pages.dev" || parsedOrigin.hostname.endsWith(".back-up-mewkki.pages.dev"));
  } catch { /* invalid Origin */ }
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (allowed.has(origin) || isBackupPagesOrigin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(request, env, value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...corsHeaders(request, env) },
  });
}

async function ensureSchema(db) {
  await db.prepare("CREATE TABLE IF NOT EXISTS app_users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS app_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON app_sessions(user_id)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS auth_rate_limits (bucket_key TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL CHECK(attempts>0))").run();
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
  const user = await env.AUTH_DB.prepare(
    "SELECT u.id,u.email,u.is_admin,u.disabled_at FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?"
  ).bind(tokenHash, now).first();
  return user && !user.disabled_at ? { ...user, isAdmin: Boolean(user.is_admin) } : null;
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


      if (url.pathname.startsWith("/api/admin/")) {
        const user = await getAuthenticatedUser(request, env);
        if (!user) return json(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
        if (!user.isAdmin) return json(request, env, { error: "ไม่มีสิทธิ์เข้าถึงระบบหลังบ้าน" }, 403);
        if (url.pathname === "/api/admin/overview" && request.method === "GET") {
          const [documents, folders, owners, storage] = await Promise.all([
            env.DB.prepare("SELECT COUNT(*) AS total,SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS active,SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash FROM documents").first(),
            env.DB.prepare("SELECT COUNT(*) AS total FROM document_folders").first(),
            env.DB.prepare("SELECT COUNT(DISTINCT owner_id) AS total FROM documents").first(),
            env.DB.prepare("SELECT COALESCE(SUM(size_bytes),0) AS bytes FROM documents WHERE deleted_at IS NULL").first()
          ]);
          return json(request, env, { documents: { total:Number(documents?.total||0),active:Number(documents?.active||0),trash:Number(documents?.trash||0) }, folders:Number(folders?.total||0), owners:Number(owners?.total||0), storageBytes:Number(storage?.bytes||0), r2Configured:Boolean(env.DOCUMENTS), databaseConfigured:Boolean(env.DB), authDatabaseConfigured:Boolean(env.AUTH_DB) });
        }
        if (url.pathname === "/api/admin/documents" && request.method === "GET") {
          const limit = Math.min(Math.max(Number(url.searchParams.get("limit")||100),1),250);
          const rows = await env.DB.prepare("SELECT d.id,d.owner_id,d.name,d.kind,d.mime_type,d.size_bytes,d.pinned,d.created_at,d.updated_at,d.deleted_at,d.purge_at,(SELECT f.name FROM document_folder_items i JOIN document_folders f ON f.id=i.folder_id AND f.owner_id=i.owner_id WHERE i.document_id=d.id AND i.owner_id=d.owner_id LIMIT 1) AS folder_name FROM documents d ORDER BY d.created_at DESC LIMIT ?").bind(limit).all();
          return json(request, env, { documents:(rows.results||[]).map(row=>({id:row.id,ownerId:row.owner_id,name:row.name,kind:row.kind,mimeType:row.mime_type,size:Number(row.size_bytes),pinned:Boolean(row.pinned),createdAt:row.created_at,updatedAt:row.updated_at,deletedAt:row.deleted_at,purgeAt:row.purge_at,folderName:row.folder_name||null})) });
        }
        if (url.pathname === "/api/admin/folders" && request.method === "GET") {
          const rows = await env.DB.prepare("SELECT f.id,f.owner_id,f.name,f.color,f.icon,f.created_at,f.updated_at,COUNT(CASE WHEN d.deleted_at IS NULL THEN 1 END) AS file_count FROM document_folders f LEFT JOIN document_folder_items i ON i.folder_id=f.id AND i.owner_id=f.owner_id LEFT JOIN documents d ON d.id=i.document_id AND d.owner_id=i.owner_id GROUP BY f.id ORDER BY f.created_at DESC LIMIT 250").all();
          return json(request, env, { folders:(rows.results||[]).map(row=>({id:row.id,ownerId:row.owner_id,name:row.name,color:row.color,icon:row.icon,createdAt:row.created_at,updatedAt:row.updated_at,fileCount:Number(row.file_count||0)})) });
        }
        return json(request, env, { error: "ไม่รองรับคำขอนี้" }, 404);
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
