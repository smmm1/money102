import { useEffect, useState, type FormEvent } from "react"
import "./auth.css"
import Nexus from "./Nexus"
import Win2000Desktop from "./Win2000Desktop"

type AppUser = { id: string; email: string }
const TOKEN_KEY = "money102_auth_token"
const API_URL = (import.meta.env.VITE_CLOUDFLARE_API_URL as string | undefined || "https://money102-api.s2mtha16.workers.dev").replace(/\/$/, "")

let sessionToken = window.sessionStorage.getItem(TOKEN_KEY) || ""
function setToken(token: string) {
  sessionToken = token
  if (token) window.sessionStorage.setItem(TOKEN_KEY, token)
  else window.sessionStorage.removeItem(TOKEN_KEY)
}

async function api(path: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers)
  if (sessionToken) headers.set("Authorization", `Bearer ${sessionToken}`)
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json")
  const response = await fetch(`${API_URL}${path}`, { ...init, headers, cache: "no-store" })
  const body = await response.json().catch(() => ({})) as { error?: string; detail?: string; user?: AppUser; token?: string }
  if (!response.ok) {
    const error = new Error([body.error, body.detail].filter(Boolean).join(": ") || `Request failed (${response.status})`)
    Object.assign(error, { status: response.status })
    throw error
  }
  return body
}

export default function CloudAuth() {
  const [user, setUser] = useState<AppUser | null>(null)
  const [checking, setChecking] = useState(Boolean(sessionToken))
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState("")
  const [connectionError, setConnectionError] = useState("")

  useEffect(() => {
    if (!sessionToken) { setChecking(false); return }
    let cancelled = false
    api("/api/auth/me").then(result => {
      if (!cancelled && result.user) setUser(result.user)
    }).catch(error => {
      if (cancelled) return
      if ((error as { status?: number }).status === 401) setToken("")
      else setConnectionError(error instanceof Error ? error.message : String(error))
    }).finally(() => { if (!cancelled) setChecking(false) })
    return () => { cancelled = true }
  }, [])

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setMessage("")
    setConnectionError("")
    try {
      const result = await api("/api/auth/signin", {
        method: "POST",
        body: JSON.stringify({ email: email.trim(), password }),
      })
      if (!result.token || !result.user) throw new Error("ข้อมูลการเข้าสู่ระบบจาก Cloudflare ไม่ครบถ้วน")
      setToken(result.token)
      setUser(result.user)
      setPassword("")
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  async function signOut() {
    try { await api("/api/auth/logout", { method: "POST", body: "{}" }) } catch { /* local session is still cleared */ }
    setToken("")
    setUser(null)
    setPassword("")
    setMessage("")
  }

  if (checking) return <main className="auth-state" aria-live="polite">กำลังตรวจสอบเซสชัน…</main>
  if (connectionError) return <main className="auth-state"><p>เชื่อมต่อระบบยืนยันตัวตนไม่ได้</p><p>{connectionError}</p><button type="button" onClick={() => window.location.reload()}>ลองอีกครั้ง</button></main>
  if (user) return <Win2000Desktop email={user.email} onSignOut={() => void signOut()} nexusContent={<Nexus user={user} onSignOut={() => void signOut()} />} />

  return <main className="auth-page">
    <form className="auth-form" onSubmit={signIn}>
      <h1>Money102</h1>
      <p>เข้าสู่ระบบพื้นที่ส่วนตัว</p>
      <label htmlFor="auth-email">อีเมล</label>
      <input id="auth-email" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} required />
      <label htmlFor="auth-password">รหัสผ่าน</label>
      <input id="auth-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required />
      {message && <p className="auth-error" role="alert">{message}</p>}
      <button type="submit" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
    </form>
  </main>
}
