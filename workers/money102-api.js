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
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, OPTIONS",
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

async function ensureSchema(db, env) {
  await db.prepare("CREATE TABLE IF NOT EXISTS app_users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL)").run();
  try { await db.prepare("ALTER TABLE app_users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0").run(); } catch { /* column already exists */ }
  try { await db.prepare("ALTER TABLE app_users ADD COLUMN disabled_at TEXT").run(); } catch { /* column already exists */ }
  await db.prepare("CREATE TABLE IF NOT EXISTS admin_audit_logs (id TEXT PRIMARY KEY,actor_id TEXT NOT NULL,action TEXT NOT NULL,target_id TEXT,details TEXT,created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS app_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL)").run();
  await db.prepare("CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON app_sessions(user_id)").run();
  await db.prepare("CREATE TABLE IF NOT EXISTS auth_rate_limits (bucket_key TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL CHECK(attempts>0))").run();
  if (env.ADMIN_EMAIL) await db.prepare("UPDATE app_users SET is_admin=1 WHERE lower(email)=lower(?)").bind(env.ADMIN_EMAIL.trim()).run();
  const adminCount = await db.prepare("SELECT COUNT(*) AS count FROM app_users WHERE is_admin=1").first();
  const userCount = await db.prepare("SELECT COUNT(*) AS count FROM app_users").first();
  if (Number(adminCount?.count || 0) === 0 && Number(userCount?.count || 0) === 1) {
    await db.prepare("UPDATE app_users SET is_admin=1 WHERE id=(SELECT id FROM app_users ORDER BY created_at ASC LIMIT 1)").run();
  }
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
async function getAuthenticatedUser(request, db) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (token.length < 30 || token.length > 200) return null;
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  const user = await db.prepare("SELECT u.id,u.email,u.is_admin,u.disabled_at FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?")
    .bind(tokenHash, now).first();
  return user && !user.disabled_at ? { ...user, isAdmin: Boolean(user.is_admin) } : null;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    try {
      await ensureSchema(env.DB, env);
      if (url.pathname === "/health" && request.method === "GET") {
        return json(request, env, { ok: true, service: "money102-auth-api", auth: "cloudflare-d1" });
      }


      if (url.pathname.startsWith("/api/admin/")) {
        const actor = await getAuthenticatedUser(request, env.DB);
        if (!actor) return json(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
        if (!actor.is_admin) return json(request, env, { error: "ไม่มีสิทธิ์เข้าถึงระบบหลังบ้าน" }, 403);
        const audit = async (action, targetId = null, details = null) => {
          await env.DB.prepare("INSERT INTO admin_audit_logs(id,actor_id,action,target_id,details,created_at) VALUES(?,?,?,?,?,?)")
            .bind(crypto.randomUUID(), actor.id, action, targetId, details ? JSON.stringify(details) : null, new Date().toISOString()).run();
        };
        if (url.pathname === "/api/admin/users" && request.method === "GET") {
          const rows = await env.DB.prepare("SELECT u.id,u.email,u.created_at,u.is_admin,u.disabled_at,(SELECT COUNT(*) FROM app_sessions s WHERE s.user_id=u.id AND s.expires_at>?) AS active_sessions FROM app_users u ORDER BY u.created_at DESC").bind(Math.floor(Date.now()/1000)).all();
          return json(request, env, { users: rows.results || [] });
        }
        if (url.pathname === "/api/admin/summary" && request.method === "GET") {
          const users = await env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN disabled_at IS NULL THEN 1 ELSE 0 END) AS active, SUM(is_admin) AS admins FROM app_users").first();
          const sessions = await env.DB.prepare("SELECT COUNT(*) AS total FROM app_sessions WHERE expires_at>?").bind(Math.floor(Date.now()/1000)).first();
          const logs = await env.DB.prepare("SELECT id,action,target_id,details,created_at FROM admin_audit_logs ORDER BY created_at DESC LIMIT 12").all();
          return json(request, env, { users: { total: Number(users?.total||0), active: Number(users?.active||0), admins: Number(users?.admins||0) }, sessions: Number(sessions?.total||0), activity: logs.results || [] });
        }
        if (url.pathname === "/api/admin/users" && request.method === "POST") {
          const body = await request.json().catch(() => null);
          const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
          const password = typeof body?.password === "string" ? body.password : "";
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json(request, env, { error: "อีเมลไม่ถูกต้อง" }, 400);
          if (password.length < 10 || password.length > 128) return json(request, env, { error: "รหัสผ่านต้องมี 10–128 ตัวอักษร" }, 400);
          const exists = await env.DB.prepare("SELECT id FROM app_users WHERE email=?").bind(email).first();
          if (exists) return json(request, env, { error: "อีเมลนี้มีบัญชีอยู่แล้ว" }, 409);
          const salt = randomBytes(16);
          const hash = await passwordHash(password, salt);
          const id = crypto.randomUUID();
          await env.DB.prepare("INSERT INTO app_users(id,email,password_salt,password_hash,created_at,is_admin) VALUES(?,?,?,?,?,?)")
            .bind(id,email,toBase64Url(salt),toBase64Url(hash),new Date().toISOString(),body?.isAdmin ? 1 : 0).run();
          await audit("user.created", id, { email, isAdmin: Boolean(body?.isAdmin) });
          return json(request, env, { user: { id,email,is_admin: Boolean(body?.isAdmin),disabled_at:null,active_sessions:0 } }, 201);
        }
        const userMatch = url.pathname.match(new RegExp("^/api/admin/users/([0-9a-f-]{36})$", "i"));
        if (userMatch && request.method === "PATCH") {
          const targetId = userMatch[1];
          const body = await request.json().catch(() => null);
          const target = await env.DB.prepare("SELECT id,email,is_admin,disabled_at FROM app_users WHERE id=?").bind(targetId).first();
          if (!target) return json(request, env, { error: "ไม่พบบัญชีผู้ใช้" }, 404);
          if (body?.isAdmin !== undefined) {
            if (!body.isAdmin && target.is_admin) {
              const admins = await env.DB.prepare("SELECT COUNT(*) AS count FROM app_users WHERE is_admin=1 AND disabled_at IS NULL").first();
              if (Number(admins?.count||0) <= 1) return json(request, env, { error: "ต้องมีผู้ดูแลระบบอย่างน้อยหนึ่งบัญชี" }, 409);
            }
            await env.DB.prepare("UPDATE app_users SET is_admin=? WHERE id=?").bind(body.isAdmin ? 1 : 0,targetId).run();
            await audit(body.isAdmin ? "user.admin_granted" : "user.admin_revoked", targetId, { email: target.email });
          }
          if (body?.disabled !== undefined) {
            if (body.disabled && target.id === actor.id) return json(request, env, { error: "ไม่สามารถระงับบัญชีที่กำลังใช้งานอยู่" }, 409);
            await env.DB.prepare("UPDATE app_users SET disabled_at=? WHERE id=?").bind(body.disabled ? new Date().toISOString() : null,targetId).run();
            if (body.disabled) await env.DB.prepare("DELETE FROM app_sessions WHERE user_id=?").bind(targetId).run();
            await audit(body.disabled ? "user.suspended" : "user.reactivated", targetId, { email: target.email });
          }
          if (typeof body?.password === "string" && body.password.length) {
            if (body.password.length < 10 || body.password.length > 128) return json(request, env, { error: "รหัสผ่านต้องมี 10–128 ตัวอักษร" }, 400);
            const salt = randomBytes(16);
            const hash = await passwordHash(body.password, salt);
            await env.DB.prepare("UPDATE app_users SET password_salt=?,password_hash=? WHERE id=?").bind(toBase64Url(salt),toBase64Url(hash),targetId).run();
            await env.DB.prepare("DELETE FROM app_sessions WHERE user_id=?").bind(targetId).run();
            await audit("user.password_reset", targetId, { email: target.email });
          }
          const updated = await env.DB.prepare("SELECT id,email,created_at,is_admin,disabled_at FROM app_users WHERE id=?").bind(targetId).first();
          return json(request, env, { user: updated });
        }
        if (url.pathname === "/api/admin/activity" && request.method === "GET") {
          const rows = await env.DB.prepare("SELECT l.id,l.action,l.target_id,l.details,l.created_at,u.email AS actor_email FROM admin_audit_logs l LEFT JOIN app_users u ON u.id=l.actor_id ORDER BY l.created_at DESC LIMIT 100").all();
          return json(request, env, { activity: rows.results || [] });
        }
        return json(request, env, { error: "ไม่รองรับคำขอนี้" }, 404);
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
        const row = await env.DB.prepare("SELECT id,email,password_salt,password_hash,is_admin,disabled_at FROM app_users WHERE email=?").bind(email).first();
        if (!row || row.disabled_at) return json(request, env, { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        const actualHash = await passwordHash(password, fromBase64Url(row.password_salt));
        if (!constantTimeEqual(actualHash, fromBase64Url(row.password_hash))) {
          return json(request, env, { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        }
        return json(request, env, await issueSession(env.DB, { id: row.id, email: row.email, isAdmin: Boolean(row.is_admin) }));
      }
      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, env.DB);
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
      console.error("money102-auth-api request failed", error);
      return json(request, env, { error: "เกิดข้อผิดพลาดภายในระบบ กรุณาลองใหม่ภายหลัง" }, 500);
    }
  },
};
