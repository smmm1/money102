import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { getApiBaseUrl, getAuthApiBaseUrl } from "./lib/auth-api";

type Props = { token: string; currentUserId: string; onBack: () => void };
type UserRow = { id: string; email: string; created_at: string; is_admin: number; disabled_at: string | null; active_sessions: number };
type DocumentRow = { id: string; ownerId: string; name: string; kind: string; size: number; pinned: boolean; createdAt: string; deletedAt: string | null; folderName: string | null };
type FolderRow = { id: string; ownerId: string; name: string; fileCount: number; createdAt: string };
type ActivityRow = { id: string; action: string; target_id: string | null; details: string | null; created_at: string; actor_email?: string };
type Overview = { documents: { total: number; active: number; trash: number }; folders: number; owners: number; storageBytes: number; r2Configured: boolean; databaseConfigured: boolean; authDatabaseConfigured: boolean };
type Tab = "overview" | "users" | "documents" | "folders" | "activity";

async function requestJson<T>(base: string, path: string, token: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(base + path, { ...init, headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(init.headers || {}) }, cache: "no-store" });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `เกิดข้อผิดพลาด (HTTP ${response.status})`);
  return payload as T;
}
function bytes(value: number) {
  if (!value) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / Math.pow(1024, index)).toFixed(index ? 1 : 0)} ${units[index]}`;
}
function date(value: string) { return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }
const tabLabels: { id: Tab; label: string; icon: string }[] = [
  { id: "overview", label: "ภาพรวมระบบ", icon: "▦" }, { id: "users", label: "ผู้ใช้งาน", icon: "♙" },
  { id: "documents", label: "เอกสารทั้งหมด", icon: "▤" }, { id: "folders", label: "โฟลเดอร์", icon: "▰" },
  { id: "activity", label: "ประวัติผู้ดูแล", icon: "◷" },
];

export default function AdminPanel({ token, currentUserId, onBack }: Props) {
  const [tab, setTab] = useState<Tab>("overview");
  const [overview, setOverview] = useState<Overview | null>(null);
  const [users, setUsers] = useState<UserRow[]>([]);
  const [documents, setDocuments] = useState<DocumentRow[]>([]);
  const [folders, setFolders] = useState<FolderRow[]>([]);
  const [activity, setActivity] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [search, setSearch] = useState("");
  const [showCreate, setShowCreate] = useState(false);
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newIsAdmin, setNewIsAdmin] = useState(false);

  const authBase = getAuthApiBaseUrl();
  const docBase = getApiBaseUrl();
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const [summary, userResult, docResult, folderResult, logResult] = await Promise.all([
        requestJson<{ users: { total: number; active: number; admins: number }; sessions: number; activity: ActivityRow[] }>(authBase, "/api/admin/summary", token),
        requestJson<{ users: UserRow[] }>(authBase, "/api/admin/users", token),
        requestJson<{ overview?: Overview; documents: DocumentRow[] }>(docBase, "/api/admin/documents?limit=250", token),
        requestJson<{ folders: FolderRow[] }>(docBase, "/api/admin/folders", token),
        requestJson<{ activity: ActivityRow[] }>(authBase, "/api/admin/activity", token),
      ]);
      const docOverview = await requestJson<Overview>(docBase, "/api/admin/overview", token);
      setOverview({ ...docOverview, documents: { ...docOverview.documents }, owners: summary.users.total });
      setUsers(userResult.users || []); setDocuments(docResult.documents || []); setFolders(folderResult.folders || []);
      setActivity(logResult.activity || summary.activity || []);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "โหลดข้อมูลหลังบ้านไม่สำเร็จ"); }
    finally { setLoading(false); }
  }, [authBase, docBase, token]);

  useEffect(() => { void load(); }, [load]);
  const filteredUsers = useMemo(() => users.filter((user) => user.email.toLowerCase().includes(search.toLowerCase())), [users, search]);
  const filteredDocuments = useMemo(() => documents.filter((item) => item.name.toLowerCase().includes(search.toLowerCase()) || item.ownerId.toLowerCase().includes(search.toLowerCase())), [documents, search]);

  const updateUser = async (user: UserRow, patch: Record<string, unknown>) => {
    setBusyId(user.id); setError(""); setNotice("");
    try {
      await requestJson(authBase, `/api/admin/users/${user.id}`, token, { method: "PATCH", body: JSON.stringify(patch) });
      setNotice("บันทึกการเปลี่ยนแปลงบัญชีแล้ว"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "แก้ไขบัญชีไม่สำเร็จ"); }
    finally { setBusyId(""); }
  };
  const createUser = async (event: FormEvent) => {
    event.preventDefault(); setBusyId("new"); setError(""); setNotice("");
    try {
      await requestJson(authBase, "/api/admin/users", token, { method: "POST", body: JSON.stringify({ email: newEmail, password: newPassword, isAdmin: newIsAdmin }) });
      setNewEmail(""); setNewPassword(""); setNewIsAdmin(false); setShowCreate(false); setNotice("สร้างบัญชีผู้ใช้แล้ว"); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "สร้างบัญชีไม่สำเร็จ"); }
    finally { setBusyId(""); }
  };
  const resetPassword = (user: UserRow) => {
    const password = window.prompt(`ตั้งรหัสผ่านใหม่ให้ ${user.email} (อย่างน้อย 10 ตัวอักษร)`);
    if (password === null || !password) return;
    void updateUser(user, { password });
  };

  return <section className="admin-shell">
    <div className="admin-heading">
      <div><div className="eyebrow">BACK OFFICE / SYSTEM CONTROL</div><h1>ศูนย์จัดการระบบ</h1><p>จัดการบัญชี ตรวจสอบข้อมูล และติดตามสถานะคลังเอกสารทั้งหมด</p></div>
      <div className="admin-heading-actions"><button className="filter-button" onClick={() => void load()} disabled={loading}>↻ รีเฟรช</button><button className="filter-button" onClick={onBack}>← กลับคลังเอกสาร</button></div>
    </div>
    <div className="admin-tabs">{tabLabels.map((item) => <button key={item.id} className={tab === item.id ? "admin-tab active" : "admin-tab"} onClick={() => { setTab(item.id); setSearch(""); }}><span>{item.icon}</span>{item.label}</button>)}</div>
    {error && <div className="admin-alert error">{error}</div>}{notice && <div className="admin-alert success">{notice}</div>}
    {loading ? <div className="admin-loading">กำลังโหลดข้อมูลจากระบบหลังบ้าน…</div> : <>
      {tab === "overview" && <div className="admin-overview">
        <div className="admin-stat-grid">
          <article className="admin-stat"><span>บัญชีผู้ใช้ทั้งหมด</span><strong>{users.length.toLocaleString("th-TH")}</strong><small>ใช้งาน {users.filter(x=>!x.disabled_at).length} · ผู้ดูแล {users.filter(x=>x.is_admin).length}</small></article>
          <article className="admin-stat"><span>เอกสารทั้งหมด</span><strong>{(overview?.documents.total || 0).toLocaleString("th-TH")}</strong><small>ปกติ {overview?.documents.active || 0} · ถังขยะ {overview?.documents.trash || 0}</small></article>
          <article className="admin-stat"><span>พื้นที่ใช้งาน</span><strong>{bytes(overview?.storageBytes || 0)}</strong><small>รวมขนาดไฟล์ที่ยังไม่อยู่ในถังขยะ</small></article>
          <article className="admin-stat"><span>เซสชันที่ใช้งาน</span><strong>{users.reduce((n,u)=>n+Number(u.active_sessions||0),0).toLocaleString("th-TH")}</strong><small>บัญชีที่มีเซสชันปัจจุบัน</small></article>
        </div>
        <div className="admin-columns">
          <article className="admin-card"><h2>สถานะบริการ</h2><div className="admin-service-row"><span>ฐานข้อมูลเอกสาร (D1)</span><b className={overview?.databaseConfigured ? "status-ok" : "status-off"}>{overview?.databaseConfigured ? "เชื่อมต่อ" : "ไม่พร้อม"}</b></div><div className="admin-service-row"><span>ฐานข้อมูลบัญชี (D1)</span><b className={overview?.authDatabaseConfigured ? "status-ok" : "status-off"}>{overview?.authDatabaseConfigured ? "เชื่อมต่อ" : "ไม่พร้อม"}</b></div><div className="admin-service-row"><span>พื้นที่เก็บไฟล์ R2</span><b className={overview?.r2Configured ? "status-ok" : "status-off"}>{overview?.r2Configured ? "เชื่อมต่อ" : "ไม่พร้อม"}</b></div></article>
          <article className="admin-card"><h2>กิจกรรมล่าสุด</h2>{activity.slice(0,6).map(log=><div className="admin-activity-row" key={log.id}><span className="activity-dot"/><div><strong>{log.action}</strong><small>{date(log.created_at)}</small></div></div>)}{!activity.length && <p className="admin-muted">ยังไม่มีประวัติการจัดการ</p>}</article>
        </div>
      </div>}
      {tab === "users" && <div className="admin-card">
        <div className="admin-card-heading"><div><h2>จัดการบัญชีผู้ใช้</h2><p>สร้างบัญชี กำหนดผู้ดูแล ระงับบัญชี และรีเซ็ตรหัสผ่าน</p></div><button className="primary-button" onClick={() => setShowCreate(!showCreate)}>＋ เพิ่มผู้ใช้</button></div>
        {showCreate && <form className="admin-create-form" onSubmit={createUser}><label>อีเมล<input type="email" required value={newEmail} onChange={e=>setNewEmail(e.target.value)} /></label><label>รหัสผ่านเริ่มต้น<input type="password" minLength={10} required value={newPassword} onChange={e=>setNewPassword(e.target.value)} /></label><label className="admin-check"><input type="checkbox" checked={newIsAdmin} onChange={e=>setNewIsAdmin(e.target.checked)} /> ให้สิทธิ์ผู้ดูแลระบบ</label><button className="primary-button" disabled={busyId==="new"}>{busyId==="new" ? "กำลังสร้าง…" : "สร้างบัญชี"}</button></form>}
        <input className="admin-search" placeholder="ค้นหาอีเมลผู้ใช้…" value={search} onChange={e=>setSearch(e.target.value)} />
        <div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>บัญชี</th><th>สิทธิ์</th><th>สถานะ</th><th>เซสชัน</th><th>สร้างเมื่อ</th><th>จัดการ</th></tr></thead><tbody>{filteredUsers.map(user=><tr key={user.id}><td><strong>{user.email}</strong><small>{user.id}</small></td><td>{user.is_admin ? "ผู้ดูแล" : "ผู้ใช้"}</td><td><span className={user.disabled_at ? "admin-pill disabled" : "admin-pill"}>{user.disabled_at ? "ระงับ" : "ใช้งาน"}</span></td><td>{user.active_sessions}</td><td>{date(user.created_at)}</td><td><div className="admin-row-actions"><button disabled={busyId===user.id || user.id===currentUserId} onClick={()=>void updateUser(user,{disabled:!user.disabled_at})}>{user.disabled_at ? "เปิดใช้" : "ระงับ"}</button><button disabled={busyId===user.id} onClick={()=>resetPassword(user)}>ตั้งรหัสผ่าน</button><button disabled={busyId===user.id || (Boolean(user.is_admin) && users.filter(x=>x.is_admin && !x.disabled_at).length<=1)} onClick={()=>void updateUser(user,{isAdmin:!user.is_admin})}>{user.is_admin ? "ถอดแอดมิน" : "ให้แอดมิน"}</button></div></td></tr>)}</tbody></table></div>
      </div>}
      {tab === "documents" && <div className="admin-card"><div className="admin-card-heading"><div><h2>เอกสารทั้งหมดในระบบ</h2><p>แสดงข้อมูลเอกสารทุกบัญชี สูงสุด 250 รายการล่าสุด</p></div><span className="admin-muted">{filteredDocuments.length} รายการ</span></div><input className="admin-search" placeholder="ค้นหาชื่อไฟล์หรือรหัสเจ้าของ…" value={search} onChange={e=>setSearch(e.target.value)} /><div className="admin-table-wrap"><table className="admin-table"><thead><tr><th>ชื่อเอกสาร</th><th>เจ้าของ (User ID)</th><th>ประเภท</th><th>ขนาด</th><th>โฟลเดอร์</th><th>สถานะ</th><th>วันที่</th></tr></thead><tbody>{filteredDocuments.map(item=><tr key={item.id}><td><strong>{item.name}</strong><small>{item.id}</small></td><td>{item.ownerId}</td><td>{item.kind}</td><td>{bytes(item.size)}</td><td>{item.folderName || "—"}</td><td>{item.deletedAt ? "ถังขยะ" : item.pinned ? "ปักหมุด" : "ปกติ"}</td><td>{date(item.createdAt)}</td></tr>)}</tbody></table></div></div>}
      {tab === "folders" && <div className="admin-card"><div className="admin-card-heading"><div><h2>โฟลเดอร์ทั้งหมด</h2><p>โฟลเดอร์จากทุกบัญชีผู้ใช้</p></div><span className="admin-muted">{folders.length} โฟลเดอร์</span></div><div className="admin-folder-grid">{folders.map(folder=><article className="admin-folder-item" key={folder.id}><span>▰</span><div><strong>{folder.name}</strong><small>{folder.fileCount} เอกสาร · เจ้าของ {folder.ownerId.slice(0,8)}…</small></div></article>)}</div></div>}
      {tab === "activity" && <div className="admin-card"><div className="admin-card-heading"><div><h2>ประวัติการจัดการ</h2><p>บันทึกการสร้างบัญชี เปลี่ยนสิทธิ์ ระงับบัญชี และรีเซ็ตรหัสผ่าน</p></div></div><div className="admin-activity-list">{activity.map(log=><article className="admin-activity-item" key={log.id}><span className="activity-dot"/><div><strong>{log.action}</strong><small>{log.actor_email || "ผู้ดูแล"} · {date(log.created_at)}</small><code>{log.target_id || "—"}</code></div></article>)}{!activity.length && <p className="admin-muted">ยังไม่มีประวัติการจัดการ</p>}</div></div>}
    </>}
  </section>;
}
