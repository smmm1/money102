import { useEffect, useState, type FormEvent } from "react"
import Windows7Desktop from "./Windows7Desktop"
import Windows7SystemPanels from "./Windows7SystemPanels"
import { CLOUD_SESSION_KEY, signInToCloud, signOutOfCloud, validateCloudSession } from "./cloud-files"
import "./cloud-auth.css"

type SessionUser = { id: string; email: string }

export default function CloudAuth() {
  const [user, setUser] = useState<SessionUser | null>(null)
  const [checking, setChecking] = useState(true)
  const [email, setEmail] = useState("")
  const [password, setPassword] = useState("")
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    const check = async () => {
      try {
        const token = localStorage.getItem(CLOUD_SESSION_KEY) || ""
        const current = await validateCloudSession(token)
        if (active) {
          setUser(current)
          if (!current) localStorage.removeItem(CLOUD_SESSION_KEY)
        }
      } catch {
        if (active) setUser(null)
      } finally {
        if (active) setChecking(false)
      }
    }
    void check()
    const expired = () => { setUser(null); setError("เซสชันหมดอายุ กรุณาเข้าสู่ระบบอีกครั้ง") }
    const logout = () => { void signOutOfCloud().finally(() => setUser(null)) }
    window.addEventListener("money102-session-expired", expired)
    window.addEventListener("money102-signout", logout)
    return () => {
      active = false
      window.removeEventListener("money102-session-expired", expired)
      window.removeEventListener("money102-signout", logout)
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!email.trim() || !password) return
    setBusy(true)
    setError("")
    try {
      const signedIn = await signInToCloud(email, password)
      setUser(signedIn)
      setPassword("")
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "เข้าสู่ระบบไม่สำเร็จ")
    } finally {
      setBusy(false)
    }
  }

  if (checking) return <main className="m102-auth-loading"><span className="m102-auth-spinner" /><p>กำลังตรวจสอบบัญชี...</p></main>

  if (!user) return <main className="m102-auth-page">
    <section className="m102-auth-panel">
      <div className="m102-auth-brand"><span className="m102-auth-mark">M</span><span>Money102</span></div>
      <p className="m102-auth-eyebrow">PERSONAL FILE SPACE</p>
      <h1>เอกสารของคุณ<br />อยู่ในที่เดียวกัน</h1>
      <p className="m102-auth-description">เข้าสู่ระบบเพื่อเปิดคลังเอกสารเดียวกันได้ทั้งบนมือถือและ Windows 7</p>
      <form onSubmit={submit} className="m102-auth-form">
        <label htmlFor="m102-auth-email">อีเมล</label>
        <input id="m102-auth-email" type="email" autoComplete="username" value={email} onChange={event => setEmail(event.target.value)} placeholder="name@example.com" required />
        <label htmlFor="m102-auth-password">รหัสผ่าน</label>
        <input id="m102-auth-password" type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} placeholder="รหัสผ่านบัญชีเดิม" required />
        {error && <p className="m102-auth-error" role="alert">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ..." : "เข้าสู่ระบบ"}</button>
      </form>
      <p className="m102-auth-footnote">ระบบนี้ปิดการสมัครสมาชิกใหม่ ใช้บัญชี Money102 เดิมเท่านั้น</p>
    </section>
    <div className="m102-auth-side"><div><span>01</span><p>ค้นหาไฟล์ย้อนหลังได้ง่าย</p></div><div><span>02</span><p>ดูตัวอย่างเอกสารได้ทันที</p></div><div><span>03</span><p>เปิดไฟล์ชุดเดิมจากอุปกรณ์อื่น</p></div></div>
  </main>

  return <div className="m102-authenticated">
    <button className="m102-logout" type="button" onClick={() => { void signOutOfCloud().finally(() => setUser(null)) }}>ออกจากระบบ</button>
    <Windows7Desktop />
    <Windows7SystemPanels />
  </div>
}
