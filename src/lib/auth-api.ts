export type SessionUser = { id: string; email: string };
export type AuthSession = { token: string; user: SessionUser };

type ApiError = { error?: string };

export class AuthApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "AuthApiError";
    this.status = status;
  }
}

export const SESSION_STORAGE_KEY = "backupmilky.session";

/** Only an explicit 401 means the stored session is invalid. Network and server errors are retryable. */
export function isExpiredSessionError(error: unknown): boolean {
  return error instanceof AuthApiError && error.status === 401;
}

type ApiEnvironment = {
  VITE_CLOUDFLARE_API_URL?: string;
  VITE_AUTH_API_URL?: string;
};

function apiEnvironment(): ApiEnvironment {
  return (import.meta as ImportMeta & { env?: ApiEnvironment }).env || {};
}

export function getApiBaseUrl(): string {
  return (apiEnvironment().VITE_CLOUDFLARE_API_URL || "").replace(/\/+$/, "");
}

export function getAuthApiBaseUrl(): string {
  const env = apiEnvironment();
  return (env.VITE_AUTH_API_URL || env.VITE_CLOUDFLARE_API_URL || "").replace(/\/+$/, "");
}

async function authRequest<T>(baseUrl: string, path: string, init: RequestInit = {}): Promise<T> {
  if (!baseUrl) throw new AuthApiError("ยังไม่ได้ตั้งค่า URL ของ API", 0);
  let response: Response;
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...init,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new AuthApiError("เชื่อมต่อเซิร์ฟเวอร์ไม่ได้ กรุณาตรวจสอบอินเทอร์เน็ต", 0);
  }
  const payload = await response.json().catch(() => ({})) as ApiError & Partial<AuthSession>;
  if (!response.ok) {
    throw new AuthApiError(payload.error || `เข้าสู่ระบบไม่สำเร็จ (HTTP ${response.status})`, response.status);
  }
  return payload as T;
}

export async function signIn(email: string, password: string): Promise<AuthSession> {
  const session = await authRequest<AuthSession>(getAuthApiBaseUrl(), "/api/auth/signin", {
    method: "POST",
    body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
  });
  if (!session.token || !session.user?.id) {
    throw new AuthApiError("เซิร์ฟเวอร์ส่งข้อมูล session ไม่ครบ", 502);
  }
  sessionStorage.setItem(SESSION_STORAGE_KEY, session.token);
  return session;
}

export async function validateSession(): Promise<SessionUser> {
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY);
  if (!token) throw new AuthApiError("กรุณาเข้าสู่ระบบ", 401);
  const result = await authRequest<{ user: SessionUser }>(getAuthApiBaseUrl(), "/api/auth/me", {
    headers: { Authorization: `Bearer ${token}` },
  });
  return result.user;
}

export async function signOut(): Promise<void> {
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY);
  try {
    if (token) {
      await authRequest<{ ok: true }>(getAuthApiBaseUrl(), "/api/auth/logout", {
        method: "POST",
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  } finally {
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  }
}
