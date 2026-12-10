import { useEffect, useState } from "react";
import { getAuthApiBaseUrl, SESSION_STORAGE_KEY } from "./lib/auth-api";
import BackofficeStorage from "./BackofficeStorage";

type SiteLog = {
  id: string; action: string; ip_address: string | null; country: string | null;
  region: string | null; city: string | null; timezone: string | null;
  user_agent: string | null; page_path: string | null; email: string | null; created_at: string;
};
type Overview = { stats: { totalVisits: number; visits24h: number; uniqueIps24h: number }; logs: SiteLog[] };
type ThemeMode = "light" | "dark" | "system";

function dateTime(value: string) {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(value));
}
function device(agent: string | null) {
  if (!agent) return "ไม่ทราบอุปกรณ์";
  const type = /Android|iPhone|iPad|Mobile/i.test(agent) ? "มือถือ" : "คอมพิวเตอร์";
  const browser = agent.includes("Edg/") ? "Edge" : agent.includes("Chrome/") ? "Chrome" : agent.includes("Firefox/") ? "Firefox" : agent.includes("Safari/") ? "Safari" : "Browser";
  return type + " · " + browser;
}
function eventName(action: string) {
  return action === "login" ? "เข้าสู่ระบบ" : action === "logout" ? "ออกจากระบบ" : "เข้าชมเว็บไซต์";
}

export default function OwnerBackoffice() {
  const [data, setData] = useState<Overview | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "storage">("overview");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [forbidden, setForbidden] = useState(false);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem("backupmilky.theme");
      return saved === "dark" || saved === "system" ? saved : "light";
    } catch { return "light"; }
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
  const darkMode = themeMode === "dark" || (themeMode === "system" && systemDark);
  const themeLabel = themeMode === "system" ? "ตามอุปกรณ์" : themeMode === "dark" ? "มืด" : "สว่าง";
  const cycleTheme = () => setThemeMode(current => current === "light" ? "dark" : current === "dark" ? "system" : "light");

  useEffect(() => { try { localStorage.setItem("backupmilky.theme", themeMode); } catch { /* storage may be unavailable */ } }, [themeMode]);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  const load = async () => {
    setLoading(true); setError(""); setForbidden(false);
    const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
    if (!token) { setError("กรุณาเข้าสู่ระบบด้วยบัญชีเจ้าของเว็บไซต์ก่อน"); setLoading(false); return; }
    try {
      const response = await fetch(`${getAuthApiBaseUrl()}/api/auth/owner/overview`, {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (response.status === 403) setForbidden(true);
      if (!response.ok) throw new Error(payload.error || "โหลดข้อมูลหลังบ้านไม่สำเร็จ");
      setData(payload as Overview);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "เชื่อมต่อระบบไม่ได้");
    } finally { setLoading(false); }
  };

  useEffect(() => { void load(); }, []);

  return <div className="papra-app" data-theme={darkMode ? "dark" : "light"}>
    <main className="backoffice-shell"><div className="backoffice-container">
      <header className="backoffice-top">
        <div className="backoffice-brand"><span className="backoffice-brand-mark">b.</span><div><small>BACKUPMILKY</small><strong>หลังบ้านเว็บไซต์</strong></div></div>
        <div className="backoffice-top-actions">
          <button className="backoffice-theme" onClick={cycleTheme} aria-label={`เปลี่ยนธีม: ${themeLabel}`} title={`ธีม: ${themeLabel}`}>{darkMode ? "☀" : "☾"} <span>{themeLabel}</span></button>
          <button className="backoffice-back" onClick={() => window.location.assign("/")}>← กลับคลังเอกสาร</button>
        </div>
      </header>
      <section className="backoffice-heading"><div className="eyebrow">OWNER CONTROL CENTER</div><h1>ระบบหลังบ้าน</h1><p>ข้อมูลระบบและรายละเอียดพื้นที่จัดเก็บที่ไม่แสดงในหน้าคลังเอกสาร</p></section>
      <nav aria-label="เมนูหลังบ้าน" className="backoffice-tabs">
        <button type="button" className={activeTab === "overview" ? "is-active" : ""} onClick={() => setActiveTab("overview")}>ภาพรวมและกิจกรรม</button>
        <button type="button" className={activeTab === "storage" ? "is-active" : ""} onClick={() => setActiveTab("storage")}>พื้นที่จัดเก็บเชิงลึก</button>
      </nav>
      {loading ? <div className="backoffice-state">กำลังโหลดข้อมูล…</div> : error ? <div className="backoffice-state backoffice-error" role="alert">{error}{forbidden ? <p>บัญชีนี้ไม่มีสิทธิ์เข้าถึงหน้าหลังบ้าน</p> : !sessionStorage.getItem(SESSION_STORAGE_KEY) ? <p><button className="primary-button" onClick={() => window.location.assign("/")}>ไปหน้าเข้าสู่ระบบ</button></p> : <p><button className="backoffice-back" onClick={() => void load()}>ลองอีกครั้ง</button></p>}</div> : data && (activeTab === "storage" ? <BackofficeStorage /> : <>
        <section className="backoffice-stats">
          <article className="backoffice-stat"><span>การเข้าชมทั้งหมด</span><strong>{data.stats.totalVisits.toLocaleString("th-TH")}</strong><small>จำนวนครั้งที่เปิดหน้าเว็บ</small></article>
          <article className="backoffice-stat"><span>การเข้าชม 24 ชั่วโมง</span><strong>{data.stats.visits24h.toLocaleString("th-TH")}</strong><small>ย้อนหลังจากเวลาปัจจุบัน</small></article>
          <article className="backoffice-stat"><span>IP ที่ไม่ซ้ำใน 24 ชั่วโมง</span><strong>{data.stats.uniqueIps24h.toLocaleString("th-TH")}</strong><small>ใช้เป็นค่าประมาณผู้เข้าชม</small></article>
        </section>
        <section className="backoffice-log-card">
          <div className="backoffice-log-head"><div><strong>ประวัติการเข้าใช้งานล่าสุด</strong><p>รายการกิจกรรมที่ระบบบันทึกไว้</p></div><span>{data.logs.length} รายการล่าสุด · เก็บ 90 วัน</span></div>
          {data.logs.length === 0 ? <div className="backoffice-state">ยังไม่มีประวัติการเข้าใช้งาน</div> : <div className="backoffice-table-wrap"><table className="backoffice-table"><thead><tr><th>กิจกรรม / เวลา</th><th>ผู้ใช้</th><th>ตำแหน่งโดยประมาณ</th><th>IP Address</th><th>อุปกรณ์</th></tr></thead><tbody>
            {data.logs.map(log => <tr key={log.id}><td><span className={`backoffice-event ${log.action}`}>{eventName(log.action)}</span><small>{dateTime(log.created_at)}</small>{log.page_path && <small>{log.page_path}</small>}</td><td>{log.email || "ผู้เยี่ยมชม"}</td><td>{[log.city, log.region, log.country].filter(Boolean).join(", ") || "ไม่พบข้อมูล"}</td><td>{log.ip_address || "ไม่พบข้อมูล"}</td><td>{device(log.user_agent)}</td></tr>)}
          </tbody></table></div>}
        </section>
        <p className="backoffice-note">ตำแหน่งเป็นการประมาณจาก IP ไม่ใช่ GPS และอาจคลาดเคลื่อน โดยเฉพาะเครือข่ายมือถือหรือ VPN · เก็บประวัติไม่เกิน 90 วัน</p>
      </>)}
    </div></main>
  </div>;
}
