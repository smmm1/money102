import { useEffect, useState } from "react";
import { getAuthApiBaseUrl } from "./lib/auth-api";
import type { SessionUser } from "./lib/auth-api";
import { Icon as ArchiveIcon } from "./icons";

type Props = { user: SessionUser; token: string; onClose: () => void; onLogout: () => void };
type AccessLog = { id: string; action: string; ip_address: string | null; country: string | null; region: string | null; city: string | null; timezone: string | null; user_agent: string | null; created_at: string };

function deviceLabel(agent: string | null) {
  if (!agent) return "ไม่ทราบอุปกรณ์";
  const mobile = /Android|iPhone|iPad|Mobile/i.test(agent);
  const browser = /Edg\//.test(agent) ? "Edge" : /Chrome\//.test(agent) ? "Chrome" : /Firefox\//.test(agent) ? "Firefox" : /Safari\//.test(agent) ? "Safari" : "เบราว์เซอร์อื่น";
  return `${mobile ? "มือถือ/แท็บเล็ต" : "คอมพิวเตอร์"} · ${browser}`;
}
function actionLabel(action: string) { return action === "login" ? "เข้าสู่ระบบ" : action === "logout" ? "ออกจากระบบ" : "เปิดเว็บไซต์"; }
function dateLabel(value: string) { return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(value)); }

export default function AccountPanel({ user, token, onClose, onLogout }: Props) {
  const [logs, setLogs] = useState<AccessLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    fetch(`${getAuthApiBaseUrl()}/api/auth/access-logs`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" })
      .then(async response => { const payload = await response.json().catch(() => ({})); if (!response.ok) throw new Error(payload.error || "โหลดประวัติไม่สำเร็จ"); return payload; })
      .then(payload => { if (active) setLogs(Array.isArray(payload.logs) ? payload.logs : []); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "โหลดประวัติไม่สำเร็จ"); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);
  return <div className="modal-backdrop account-backdrop" onClick={onClose}>
    <section className="account-panel" role="dialog" aria-modal="true" aria-label="บัญชีของฉัน" onClick={event => event.stopPropagation()}>
      <header className="account-panel-head"><div><span className="account-eyebrow">MY ACCOUNT</span><h2>บัญชีของฉัน</h2></div><button type="button" onClick={onClose} aria-label="ปิด"><ArchiveIcon name="close" size={17} /></button></header>
      <div className="account-identity"><span className="account-avatar">{user.email.slice(0,1).toUpperCase()}</span><div><strong>{user.email}</strong><small>บัญชีผู้ใช้งาน</small></div></div>
      <div className="account-log-heading"><div><strong>ประวัติการเข้าใช้งาน</strong><p>แสดง 50 รายการล่าสุด · เก็บประวัติไม่เกิน 90 วัน</p></div><span>{logs.length} รายการ</span></div>
      {loading ? <div className="account-empty">กำลังโหลดประวัติ…</div> : error ? <div className="account-empty account-error">{error}</div> : logs.length === 0 ? <div className="account-empty">ยังไม่มีประวัติการเข้าใช้งาน</div> : <div className="account-log-list">{logs.map(log => <article className="account-log-item" key={log.id}><div className="account-log-icon"><ArchiveIcon name={log.action === "login" ? "arrow-up-right" : log.action === "logout" ? "arrow-left" : "clock"} size={16} /></div><div className="account-log-main"><strong>{actionLabel(log.action)}</strong><small>{dateLabel(log.created_at)} · {deviceLabel(log.user_agent)}</small><small>{[log.city, log.region, log.country].filter(Boolean).join(", ") || "ไม่ทราบตำแหน่ง"}{log.ip_address ? ` · IP ${log.ip_address}` : ""}</small></div></article>)}</div>}
      <p className="account-privacy">ตำแหน่งเป็นการประมาณจาก IP และอาจคลาดเคลื่อน โดยเฉพาะเมื่อใช้ VPN หรือเครือข่ายมือถือ</p>
      <footer className="account-panel-foot"><button className="filter-button" onClick={onClose}>ปิด</button><button className="primary-button account-logout" onClick={onLogout}>ออกจากระบบ</button></footer>
    </section>
  </div>;
}
