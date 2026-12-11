const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
const PASSWORD_ITERATIONS = 100_000;

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const allowed = new Set([
    env.APP_ORIGIN,
    "https://back-up-mewkki.pages.dev",
    "https://money102-cloudflare.pages.dev",
    ...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(value => value.trim()) : []),
  ].filter(Boolean));
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PUT, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  const previewOrigin = /^https:\/\/([a-z0-9-]+\.)?back-up-mewkki\.pages\.dev$/.test(origin);
  if (allowed.has(origin) || previewOrigin) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(request, env, value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY", "Referrer-Policy": "no-referrer", "Permissions-Policy": "camera=(), microphone=(), geolocation=()", ...corsHeaders(request, env) },
  });
}

const schemaReady = new WeakMap();
async function ensureSchema(db) {
  let ready = schemaReady.get(db);
  if (!ready) {
    ready = (async () => {
      await db.prepare("CREATE TABLE IF NOT EXISTS app_users (id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,password_salt TEXT NOT NULL,password_hash TEXT NOT NULL,created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS app_sessions (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL,expires_at INTEGER NOT NULL,created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_app_sessions_user ON app_sessions(user_id)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS access_logs (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,action TEXT NOT NULL,ip_address TEXT,country TEXT,region TEXT,city TEXT,timezone TEXT,user_agent TEXT,created_at TEXT NOT NULL) ").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_access_logs_user_created ON access_logs(user_id,created_at DESC)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS site_access_logs (id TEXT PRIMARY KEY,user_id TEXT,action TEXT NOT NULL,ip_address TEXT,country TEXT,region TEXT,city TEXT,timezone TEXT,user_agent TEXT,page_path TEXT,created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_site_access_logs_created ON site_access_logs(created_at DESC)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS auth_rate_limits (bucket_key TEXT PRIMARY KEY,window_started_at INTEGER NOT NULL,attempts INTEGER NOT NULL CHECK(attempts>0))").run();
    })();
    schemaReady.set(db, ready);
    ready.catch(() => schemaReady.delete(db));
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
  const identityKey = await sha256("auth-identity:" + email + ":signin");
  const consume = async (key, limit) => {
    const row = await db.prepare(
      "INSERT INTO auth_rate_limits(bucket_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts",
    ).bind(key, now, cutoff, cutoff).first();
    return Number(row?.attempts || 0) <= limit;
  };
  const ipAllowed = await consume(ipKey, 30);
  const identityAllowed = await consume(identityKey, 12);
  if (randomBytes(1)[0] === 0) {
    await db.prepare("DELETE FROM auth_rate_limits WHERE window_started_at < ?").bind(now - 24 * 60 * 60 * 1000).run();
  }
  return ipAllowed && identityAllowed;
}


async function parseLargeBody(request, maxBytes = 12 * 1024 * 1024) {
  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > maxBytes) return null;
  try {
    const raw = await request.text();
    if (new TextEncoder().encode(raw).byteLength > maxBytes) return null;
    const value = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch { return null; }
}

async function checkAIRequestLimit(db, userId, now = Date.now()) {
  const key = await sha256("gemini-user:" + userId);
  const windowStart = Math.floor(now / 60000) * 60000;
  const row = await db.prepare(
    "INSERT INTO auth_rate_limits(bucket_key,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(bucket_key) DO UPDATE SET attempts=CASE WHEN window_started_at<=? THEN 1 ELSE attempts+1 END,window_started_at=CASE WHEN window_started_at<=? THEN excluded.window_started_at ELSE window_started_at END RETURNING attempts"
  ).bind(key, windowStart, windowStart - 60000, windowStart - 60000).first();
  return Number(row?.attempts || 0) <= 12;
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

async function recordAccessLog(db, request, userId, action) {
  const cf = request.cf || {};
  await db.prepare("INSERT INTO access_logs(id,user_id,action,ip_address,country,region,city,timezone,user_agent,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), userId, action, request.headers.get("CF-Connecting-IP") || null, cf.country || null, cf.region || null, cf.city || null, cf.timezone || null, request.headers.get("User-Agent") || null, new Date().toISOString()).run();
}

async function getAuthenticatedUser(request, db) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (token.length < 30 || token.length > 200) return null;
  const tokenHash = await sha256(token);
  const now = Math.floor(Date.now() / 1000);
  return db.prepare("SELECT u.id,u.email FROM app_sessions s JOIN app_users u ON u.id=s.user_id WHERE s.token_hash=? AND s.expires_at>?")
    .bind(tokenHash, now).first();
}

export default {
  async scheduled(controller, env, ctx) {
    const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();
    const now = Math.floor(Date.now() / 1000);
    const rateCutoff = Date.now() - 24 * 60 * 60 * 1000;
    ctx.waitUntil(Promise.all([
      env.DB.prepare("DELETE FROM site_access_logs WHERE created_at < ?").bind(cutoff).run(),
      env.DB.prepare("DELETE FROM access_logs WHERE created_at < ?").bind(cutoff).run(),
      env.DB.prepare("DELETE FROM app_sessions WHERE expires_at <= ?").bind(now).run(),
      env.DB.prepare("DELETE FROM auth_rate_limits WHERE window_started_at < ?").bind(rateCutoff).run(),
    ]));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
    try {
      await ensureSchema(env.DB);
      if (url.pathname === "/health" && request.method === "GET") {
        return json(request, env, { ok: true, service: "money102-auth-api", auth: "cloudflare-d1" });
      }


      if (url.pathname === "/api/ai/generate" && request.method === "POST") {
        const user = await getAuthenticatedUser(request, env.DB);
        if (!user) return json(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
        if (!env.AI_API_KEY) return json(request, env, { error: "ยังไม่ได้ตั้งค่า Gemini API Key บน AI Worker" }, 503);
        if (!await checkAIRequestLimit(env.DB, user.id)) return json(request, env, { error: "ใช้งาน AI บ่อยเกินไป กรุณารอสักครู่แล้วลองใหม่" }, 429);
        const body = await parseLargeBody(request);
        if (!Array.isArray(body?.contents) || body.contents.length < 1 || body.contents.length > 8) return json(request, env, { error: "รูปแบบคำขอ AI ไม่ถูกต้องหรือมีขนาดใหญ่เกินไป" }, 400);
        const safeContents = body.contents.map(item => ({
          role: item?.role === "model" ? "model" : "user",
          parts: Array.isArray(item?.parts) ? item.parts.slice(0, 24).map(part => {
            if (typeof part?.text === "string") return { text: part.text.slice(0, 120000) };
            if (part?.inline_data && typeof part.inline_data.data === "string" && typeof part.inline_data.mime_type === "string" && part.inline_data.data.length <= 8 * 1024 * 1024 && /^(application\/pdf|image\/(png|jpeg|webp|heic))$/i.test(part.inline_data.mime_type)) {
              return { inline_data: { mime_type: part.inline_data.mime_type, data: part.inline_data.data } };
            }
            return null;
          }).filter(Boolean) : [],
        })).filter(item => item.parts.length);
        if (!safeContents.length) return json(request, env, { error: "ไม่พบเนื้อหาที่ส่งให้ AI" }, 400);
        const systemInstructionText = Array.isArray(body.systemInstruction?.parts) ? body.systemInstruction.parts.filter(part => typeof part?.text === "string").map(part => part.text.slice(0, 4000)).join("\n").slice(0, 4000) : "";
        const config = body.generationConfig && typeof body.generationConfig === "object" ? body.generationConfig : {};
        const generationConfig = {
          temperature: Math.max(0, Math.min(1, Number(config.temperature ?? 0.2))),
          maxOutputTokens: Math.max(256, Math.min(8192, Number(config.maxOutputTokens ?? 4096))),
          ...(config.responseMimeType === "application/json" ? { responseMimeType: "application/json" } : {}),
        };
        if (generationConfig.responseMimeType && config.responseSchema && typeof config.responseSchema === "object") generationConfig.responseSchema = config.responseSchema;
        const model = typeof env.GEMINI_MODEL === "string" && /^[a-zA-Z0-9._-]{3,80}$/.test(env.GEMINI_MODEL) ? env.GEMINI_MODEL : "gemini-3.8-flash";
        const target = "https://generativelanguage.googleapis.com/v1beta/models/" + model + ":generateContent?key=" + encodeURIComponent(env.AI_API_KEY);
        let upstream;
        try {
          upstream = await fetch(target, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contents: safeContents, ...(systemInstructionText ? { systemInstruction: { parts: [{ text: systemInstructionText }] } } : {}), generationConfig }) });
        } catch (error) {
          const requestId = crypto.randomUUID();
          console.error("Gemini network failure", { requestId, userId: user.id, model, name: error?.name || "Error" });
          return json(request, env, { error: "เชื่อมต่อ Google Gemini ไม่สำเร็จ ตรวจสอบการเชื่อมต่อจาก AI Worker", code: "GEMINI_FETCH_FAILED", requestId }, 502);
        }
        const raw = await upstream.text();
        let result = {};
        try { result = raw ? JSON.parse(raw) : {}; } catch {}
        if (!upstream.ok) {
          const providerMessage = typeof result?.error?.message === "string" ? result.error.message.slice(0, 300) : "";
          const code = upstream.status === 429 ? "GEMINI_QUOTA" : upstream.status === 403 ? "GEMINI_PERMISSION_DENIED" : upstream.status === 401 ? "GEMINI_API_KEY_REJECTED" : upstream.status === 404 ? "GEMINI_MODEL_NOT_FOUND" : upstream.status === 400 ? "GEMINI_INVALID_REQUEST" : "GEMINI_HTTP_ERROR";
          const safeMessage = upstream.status === 429 ? "โควตา Gemini เต็มหรือใช้งานถี่เกินไป" : upstream.status === 403 ? "Google Gemini ปฏิเสธสิทธิ์ของ API Key หรือโปรเจกต์" : upstream.status === 401 ? "Google Gemini ไม่ยอมรับ API Key" : upstream.status === 404 ? "ไม่พบโมเดล Gemini ที่ตั้งค่าไว้: " + model : upstream.status === 400 ? "รูปแบบคำขอไม่ตรงกับ Gemini API" : "Gemini ตอบกลับด้วยข้อผิดพลาด";
          console.error("Gemini request failed", { status: upstream.status, userId: user.id, model, code, providerMessage });
          return json(request, env, { error: safeMessage + " (HTTP " + upstream.status + ")" + (providerMessage ? ": " + providerMessage : ""), code, model }, upstream.status === 429 ? 429 : 502);
        }
        if (!raw || !Array.isArray(result?.candidates)) {
          const requestId = crypto.randomUUID();
          console.error("Gemini returned invalid payload", { requestId, userId: user.id, model, contentType: upstream.headers.get("content-type") || "", bytes: raw.length });
          return json(request, env, { error: "Gemini ส่งข้อมูลตอบกลับที่อ่านไม่ได้", code: "GEMINI_INVALID_RESPONSE", requestId }, 502);
        }
        if (!result.candidates.length) {
          const requestId = crypto.randomUUID();
          console.error("Gemini returned no candidates", { requestId, userId: user.id, model, promptFeedback: result.promptFeedback?.blockReason || null });
          return json(request, env, { error: "Gemini ไม่ได้สร้างคำตอบ อาจติดตัวกรองความปลอดภัยหรือคำขอว่าง", code: "GEMINI_EMPTY_CANDIDATES", requestId }, 502);
        }
        return json(request, env, { candidates: result.candidates, usageMetadata: result.usageMetadata || null, modelVersion: result.modelVersion || model });
      }

      if (url.pathname === "/api/site/visit" && request.method === "POST") {
        const body = await parseBody(request);
        const pagePath = typeof body?.page_path === "string" ? body.page_path.slice(0, 160) : "/";
        const user = await getAuthenticatedUser(request, env.DB);
        const cf = request.cf || {};
        await env.DB.prepare("INSERT INTO site_access_logs(id,user_id,action,ip_address,country,region,city,timezone,user_agent,page_path,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(), user?.id || null, "page_view", request.headers.get("CF-Connecting-IP") || null, cf.country || null, cf.region || null, cf.city || null, cf.timezone || null, request.headers.get("User-Agent") || null, pagePath.startsWith("/") ? pagePath : "/", new Date().toISOString()).run();
        return json(request, env, { ok: true });
      }

      if (url.pathname === "/api/auth/owner/overview" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, env.DB);
        if (!user) return json(request, env, { error: "กรุณาเข้าสู่ระบบก่อน" }, 401);
        if (String(user.email).toLowerCase() !== "s2mtha16@gmail.com") return json(request, env, { error: "ไม่มีสิทธิ์เข้าถึงหลังบ้านเว็บไซต์" }, 403);
        const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const [totals, today, unique, recent] = await Promise.all([
          env.DB.prepare("SELECT COUNT(*) AS total FROM site_access_logs").first(),
          env.DB.prepare("SELECT COUNT(*) AS total FROM site_access_logs WHERE created_at>=?").bind(since).first(),
          env.DB.prepare("SELECT COUNT(DISTINCT ip_address) AS total FROM site_access_logs WHERE created_at>=? AND ip_address IS NOT NULL").bind(since).first(),
          env.DB.prepare("SELECT id,action,ip_address,country,region,city,timezone,user_agent,page_path,email,created_at FROM (SELECT s.id,s.action,s.ip_address,s.country,s.region,s.city,s.timezone,s.user_agent,s.page_path,u.email,s.created_at FROM site_access_logs s LEFT JOIN app_users u ON u.id=s.user_id UNION ALL SELECT a.id,a.action,a.ip_address,a.country,a.region,a.city,a.timezone,a.user_agent,NULL AS page_path,u.email,a.created_at FROM access_logs a LEFT JOIN app_users u ON u.id=a.user_id WHERE a.action IN ('login','logout')) ORDER BY created_at DESC LIMIT 200").all(),
        ]);
        return json(request, env, { stats: { totalVisits: Number(totals?.total || 0), visits24h: Number(today?.total || 0), uniqueIps24h: Number(unique?.total || 0) }, logs: recent.results || [] });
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
        if (!row) {
          await passwordHash(password, new Uint8Array(16));
          return json(request, env, { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        }
        const actualHash = await passwordHash(password, fromBase64Url(row.password_salt));
        if (!constantTimeEqual(actualHash, fromBase64Url(row.password_hash))) {
          return json(request, env, { error: "อีเมลหรือรหัสผ่านไม่ถูกต้อง" }, 401);
        }
        const session = await issueSession(env.DB, { id: row.id, email: row.email });
        await recordAccessLog(env.DB, request, row.id, "login");
        return json(request, env, session);
      }
      if (url.pathname === "/api/auth/me" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, env.DB);
        if (!user) return json(request, env, { error: "เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่" }, 401);
        await recordAccessLog(env.DB, request, user.id, "website_access");
        return json(request, env, { user });
      }
      if (url.pathname === "/api/auth/access-logs" && request.method === "GET") {
        const user = await getAuthenticatedUser(request, env.DB);
        if (!user) return json(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
        const rows = await env.DB.prepare("SELECT id,action,ip_address,country,region,city,timezone,user_agent,created_at FROM access_logs WHERE user_id=? ORDER BY created_at DESC LIMIT 50").bind(user.id).all();
        return json(request, env, { logs: rows.results || [] });
      }
      if (url.pathname === "/api/auth/logout" && request.method === "POST") {
        const authorization = request.headers.get("Authorization") || "";
        if (authorization.startsWith("Bearer ")) {
          const token = authorization.slice(7).trim();
          if (token.length >= 30 && token.length <= 200) {
            const session = await env.DB.prepare("SELECT user_id FROM app_sessions WHERE token_hash=?").bind(await sha256(token)).first();
            if (session?.user_id) await recordAccessLog(env.DB, request, session.user_id, "logout");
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
