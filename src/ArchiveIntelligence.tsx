import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY, validateSession } from "./lib/auth-api";

type Activity = {
  id: string;
  document_id: string | null;
  document_name: string;
  action: string;
  created_at: string;
  details?: Record<string, unknown>;
};
type Folder = { id: string; name: string };
type UploadRequest = {
  id: string;
  folder_id: string | null;
  title: string;
  description: string;
  expires_at: string;
  created_at: string;
  closed_at: string | null;
  upload_count: number;
  last_uploaded_at: string | null;
};

const tabs = [
  { id: "กิจกรรม", icon: "◷", title: "กิจกรรม", description: "ติดตามความเคลื่อนไหวในคลัง" },
  { id: "รับลิงก์แชร์", icon: "↙", title: "รับลิงก์แชร์", description: "เปิดรับไฟล์จากบุคคลภายนอก" },
] as const;
type Tab = typeof tabs[number]["id"];

const actionLabel: Record<string, string> = {
  uploaded: "อัปโหลดไฟล์",
  viewed: "เปิดดูไฟล์",
  renamed: "เปลี่ยนชื่อไฟล์",
  pin_changed: "เปลี่ยนสถานะปักหมุด",
  moved: "ย้ายโฟลเดอร์",
  moved_to_trash: "ย้ายไปถังขยะ",
  restored: "กู้คืนไฟล์",
  permanently_deleted: "ลบไฟล์ถาวร",
  share_created: "สร้างลิงก์แชร์",
  share_revoked: "เพิกถอนลิงก์แชร์",
};

const actionIcon: Record<string, string> = {
  uploaded: "↑",
  viewed: "◉",
  renamed: "✎",
  pin_changed: "⌖",
  moved: "↗",
  moved_to_trash: "⌫",
  restored: "↶",
  permanently_deleted: "×",
  share_created: "↗",
  share_revoked: "⊘",
};

const dateKey = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "unknown";
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};
const dateLabel = (key: string) => {
  if (key === "unknown") return "ไม่ทราบวันที่";
  const [year, month, day] = key.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("th-TH", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
};
const timeLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" });
};
const dateTimeLabel = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("th-TH", { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
};

export default function ArchiveIntelligence() {
  const base = getApiBaseUrl();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [tab, setTab] = useState<Tab>("กิจกรรม");
  const [activity, setActivity] = useState<Activity[]>([]);
  const [uploadRequests, setUploadRequests] = useState<UploadRequest[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [requestTitle, setRequestTitle] = useState("");
  const [requestDescription, setRequestDescription] = useState("");
  const [requestFolder, setRequestFolder] = useState("");
  const [requestExpiry, setRequestExpiry] = useState("168");
  const [createdUploadRequest, setCreatedUploadRequest] = useState<{ url: string; expiresAt: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const request = useCallback(async <T,>(path: string, init: RequestInit = {}): Promise<T> => {
    const response = await fetch(base + path, {
      ...init,
      headers: {
        Authorization: "Bearer " + token,
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers || {}),
      },
      cache: "no-store",
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "คำขอไม่สำเร็จ (" + response.status + ")");
    return payload as T;
  }, [base, token]);

  const refresh = useCallback(async () => {
    if (!base || !token) throw new Error("ไม่พบการตั้งค่า API หรือเซสชันเข้าสู่ระบบ กรุณากลับไปคลังเอกสารและเข้าสู่ระบบใหม่");
    setRefreshing(true);
    try {
      const [activityData, uploadRequestData, folderData] = await Promise.all([
        request<{ activity: Activity[] }>("/api/archive/activity"),
        request<{ requests: UploadRequest[] }>("/api/archive/upload-requests"),
        request<{ folders: Folder[] }>("/api/folders"),
      ]);
      setActivity(activityData.activity || []);
      setUploadRequests(uploadRequestData.requests || []);
      setFolders(folderData.folders || []);
      setLoaded(true);
    } finally {
      setRefreshing(false);
    }
  }, [base, token, request]);

  useEffect(() => {
    void validateSession()
      .then(() => refresh())
      .catch(e => setError(e instanceof Error ? e.message : "ตรวจสอบเซสชันไม่สำเร็จ"));
  }, [refresh]);

  const activityGroups = useMemo(() => {
    const groups = new Map<string, Activity[]>();
    [...activity].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).forEach(item => {
      const key = dateKey(item.created_at);
      const group = groups.get(key) || [];
      group.push(item);
      groups.set(key, group);
    });
    return Array.from(groups.entries());
  }, [activity]);

  const todayCount = useMemo(() => activity.filter(item => dateKey(item.created_at) === dateKey(new Date().toISOString())).length, [activity]);
  const activeRequestCount = useMemo(() => uploadRequests.filter(item => !item.closed_at && new Date(item.expires_at).getTime() > Date.now()).length, [uploadRequests]);

  const createUploadRequest = async () => {
    if (!requestTitle.trim()) {
      setError("กรุณาตั้งชื่อคำขอรับไฟล์");
      return;
    }
    setBusy(true);
    setError("");
    setCreatedUploadRequest(null);
    setCopied(false);
    try {
      const data = await request<{ uploadRequest: { url: string; expiresAt: string } }>("/api/archive/upload-requests", {
        method: "POST",
        body: JSON.stringify({
          title: requestTitle.trim(),
          description: requestDescription.trim(),
          folderId: requestFolder || null,
          expiresInHours: Number(requestExpiry),
        }),
      });
      setCreatedUploadRequest(data.uploadRequest);
      setRequestTitle("");
      setRequestDescription("");
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "สร้างลิงก์รับไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  const copyCreatedLink = async () => {
    if (!createdUploadRequest?.url) return;
    try {
      await navigator.clipboard.writeText(createdUploadRequest.url);
      setCopied(true);
    } catch {
      setError("คัดลอกลิงก์ไม่สำเร็จ กรุณาคัดลอกจากช่องลิงก์แทน");
    }
  };

  const changeUploadRequest = async (id: string, action: "close" | "reopen") => {
    setBusy(true);
    setError("");
    try {
      await request("/api/archive/upload-requests/" + encodeURIComponent(id) + "/" + action, { method: "POST" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "เปลี่ยนสถานะคำขอไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="archive-intelligence archive-tools-v2">
      <header className="archive-tool-header archive-tool-header-v2">
        <div className="archive-tool-heading-v2">
          <a className="archive-tool-back-v2" href="/">← กลับคลังเอกสาร</a>
          <span className="archive-tool-kicker-v2">WORKSPACE / TOOLS</span>
          <h1>เครื่องมือคลัง</h1>
          <p>จัดการกิจกรรมและรับไฟล์จากภายนอกได้ในที่เดียว</p>
        </div>
        <button className="archive-tool-refresh-v2" type="button" onClick={() => void refresh().catch(e => setError(e instanceof Error ? e.message : "รีเฟรชข้อมูลไม่สำเร็จ"))} disabled={refreshing || busy}>
          <span className={refreshing ? "is-spinning" : ""}>↻</span>
          {refreshing ? "กำลังอัปเดต" : "รีเฟรชข้อมูล"}
        </button>
      </header>

      <section className="archive-tool-content archive-tool-content-v2">
        <nav className="archive-tool-tabs archive-tool-tabs-v2" aria-label="เครื่องมือคลัง">
          {tabs.map(item => (
            <button
              key={item.id}
              type="button"
              className={"archive-tool-tab archive-tool-tab-v2 " + (tab === item.id ? "is-active" : "")}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              <span className="archive-tool-tab-icon-v2">{item.icon}</span>
              <span className="archive-tool-tab-copy-v2"><strong>{item.title}</strong><small>{item.description}</small></span>
              <span className="archive-tool-tab-arrow-v2">›</span>
            </button>
          ))}
        </nav>

        {error && <div className="archive-tool-error-v2" role="alert"><span>!</span><p>{error}</p><button type="button" onClick={() => setError("")} aria-label="ปิดข้อความแจ้งเตือน">×</button></div>}

        {tab === "กิจกรรม" && (
          <section className="archive-activity-page-v2">
            <div className="archive-section-heading-v2">
              <div><span className="archive-tool-kicker-v2">ACTIVITY LOG</span><h2>ความเคลื่อนไหวในคลัง</h2><p>ประวัติการจัดการไฟล์และลิงก์แชร์ เรียงจากรายการล่าสุด</p></div>
              <span className="archive-section-mark-v2">◷</span>
            </div>
            <div className="archive-activity-stats-v2">
              <article><span className="archive-stat-icon-v2">≡</span><div><small>กิจกรรมทั้งหมด</small><strong>{activity.length.toLocaleString("th-TH")}</strong></div></article>
              <article><span className="archive-stat-icon-v2">◷</span><div><small>วันนี้</small><strong>{todayCount.toLocaleString("th-TH")}</strong></div></article>
              <article><span className="archive-stat-icon-v2">↻</span><div><small>อัปเดตล่าสุด</small><strong className="archive-stat-latest-v2">{activityGroups[0]?.[1]?.[0] ? dateTimeLabel(activityGroups[0][1][0].created_at) : "ยังไม่มีข้อมูล"}</strong></div></article>
            </div>
            <div className="archive-activity-card-v2">
              <div className="archive-card-title-v2"><div><h3>บันทึกกิจกรรม</h3><p>รายการล่าสุดจะแสดงอยู่ด้านบน</p></div><span>{activity.length.toLocaleString("th-TH")} รายการ</span></div>
              {!loaded ? (
                <div className="archive-activity-empty-v2"><span>◷</span><strong>{error ? "กิจกรรมโหลดไม่สำเร็จ" : "กำลังโหลดกิจกรรม…"}</strong><p>{error ? "ลองกดรีเฟรชข้อมูลอีกครั้ง" : "กำลังดึงประวัติการใช้งานล่าสุด"}</p></div>
              ) : activityGroups.length ? (
                <div className="archive-activity-groups-v2">
                  {activityGroups.map(([day, items]) => (
                    <section className="archive-activity-day-v2" key={day}>
                      <h4>{dateLabel(day)}<span>{items.length} รายการ</span></h4>
                      <div className="archive-activity-list-v2">
                        {items.map(item => (
                          <article className="archive-activity-item-v2" key={item.id}>
                            <span className={"archive-activity-icon-v2 action-" + (item.action || "other")}>{actionIcon[item.action] || "•"}</span>
                            <div className="archive-activity-copy-v2">
                              <strong>{actionLabel[item.action] || item.action}</strong>
                              <span>{item.document_name || "รายการในคลัง"}</span>
                            </div>
                            <time>{timeLabel(item.created_at)}</time>
                          </article>
                        ))}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="archive-activity-empty-v2"><span>◷</span><strong>ยังไม่มีกิจกรรม</strong><p>เมื่อมีการอัปโหลด เปิดดู ย้าย หรือลบไฟล์ ประวัติจะแสดงที่หน้านี้</p></div>
              )}
            </div>
          </section>
        )}

        {tab === "รับลิงก์แชร์" && (
          <section className="archive-share-page-v2">
            <div className="archive-section-heading-v2">
              <div><span className="archive-tool-kicker-v2">INBOUND SHARING</span><h2>รับไฟล์จากภายนอก</h2><p>สร้างลิงก์ให้บุคคลภายนอกส่งไฟล์เข้าคลัง โดยไม่ต้องสมัครบัญชี</p></div>
              <span className="archive-section-mark-v2">↙</span>
            </div>

            <div className="archive-share-overview-v2">
              <article className="archive-share-overview-main-v2"><span className="archive-share-overview-icon-v2">↓</span><div><strong>รับไฟล์เข้าคลังอย่างเป็นระเบียบ</strong><p>กำหนดปลายทางและวันหมดอายุได้ ผู้ส่งจะเห็นเฉพาะหน้าส่งไฟล์ ไม่สามารถเปิดดูเอกสารอื่นในคลัง</p></div></article>
              <article className="archive-share-limit-v2"><span>ขนาดไฟล์สูงสุด</span><strong>20 <small>MB</small></strong><p>ต่อไฟล์ · ใช้ได้โดยไม่ต้องมีบัญชี</p></article>
            </div>

            <div className="archive-share-workspace-v2">
              <article className="archive-share-create-v2">
                <div className="archive-card-title-v2"><div><span className="archive-tool-kicker-v2">NEW REQUEST</span><h3>สร้างลิงก์รับไฟล์</h3><p>ตั้งชื่อและกำหนดปลายทางสำหรับไฟล์ที่ผู้ส่งจะอัปโหลด</p></div><span className="archive-create-mark-v2">＋</span></div>
                <div className="archive-share-form-v2">
                  <label>ชื่อคำขอ <span>จำเป็น</span><input value={requestTitle} onChange={e => setRequestTitle(e.target.value)} maxLength={100} placeholder="เช่น เอกสารประกอบการสมัคร" /></label>
                  <label>คำอธิบายสำหรับผู้ส่ง <small>ไม่บังคับ</small><textarea value={requestDescription} onChange={e => setRequestDescription(e.target.value)} maxLength={500} rows={3} placeholder="แจ้งรายละเอียดหรือเอกสารที่ต้องการให้ส่ง" /></label>
                  <div className="archive-share-form-row-v2">
                    <label>บันทึกไฟล์ไว้ที่<select value={requestFolder} onChange={e => setRequestFolder(e.target.value)}><option value="">คลังหลัก</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
                    <label>ลิงก์หมดอายุ<select value={requestExpiry} onChange={e => setRequestExpiry(e.target.value)}><option value="1">1 ชั่วโมง</option><option value="24">24 ชั่วโมง</option><option value="72">3 วัน</option><option value="168">7 วัน</option><option value="720">30 วัน</option></select></label>
                  </div>
                </div>
                <div className="archive-share-create-footer-v2"><span>ผู้ส่งอัปโหลดได้สูงสุด 20 MB ต่อไฟล์</span><button className="papra-button papra-primary" type="button" onClick={() => void createUploadRequest()} disabled={busy || !requestTitle.trim()}>{busy ? "กำลังสร้าง…" : "＋ สร้างลิงก์รับไฟล์"}</button></div>
                {createdUploadRequest && (
                  <div className="archive-share-created-v2" role="status">
                    <div className="archive-share-created-heading-v2"><span>✓</span><div><strong>สร้างลิงก์สำเร็จ</strong><small>ลิงก์หมดอายุ {dateTimeLabel(createdUploadRequest.expiresAt)}</small></div></div>
                    <div className="archive-share-copy-v2"><input readOnly value={createdUploadRequest.url} aria-label="ลิงก์รับไฟล์ที่สร้างแล้ว" onFocus={e => e.currentTarget.select()} /><button type="button" onClick={() => void copyCreatedLink()}>{copied ? "คัดลอกแล้ว ✓" : "คัดลอกลิงก์"}</button></div>
                  </div>
                )}
              </article>

              <article className="archive-share-list-card-v2">
                <div className="archive-card-title-v2"><div><span className="archive-tool-kicker-v2">YOUR LINKS</span><h3>ลิงก์รับไฟล์ของคุณ</h3><p>จัดการลิงก์ที่สร้างไว้และตรวจสอบไฟล์ที่ได้รับ</p></div><span className="archive-share-total-v2">{uploadRequests.length.toLocaleString("th-TH")}</span></div>
                <div className="archive-share-summary-v2"><span><i className="is-open" />เปิดรับอยู่ <strong>{activeRequestCount}</strong></span><span><i className="is-total" />ทั้งหมด <strong>{uploadRequests.length}</strong></span></div>
                {!loaded ? (
                  <div className="archive-share-empty-v2"><span>↙</span><strong>{error ? "โหลดรายการลิงก์ไม่สำเร็จ" : "กำลังโหลดรายการลิงก์…"}</strong><p>{error ? "ลองกดรีเฟรชข้อมูลอีกครั้ง" : "กำลังตรวจสอบลิงก์รับไฟล์ของคุณ"}</p></div>
                ) : uploadRequests.length ? (
                  <div className="archive-share-list-v2">
                    {uploadRequests.map(item => {
                      const expired = new Date(item.expires_at).getTime() <= Date.now();
                      const closed = !!item.closed_at;
                      const status = closed ? "closed" : expired ? "expired" : "open";
                      return (
                        <article className="archive-share-item-v2" key={item.id}>
                          <div className="archive-share-item-top-v2"><span className="archive-share-item-icon-v2">↙</span><span className={"archive-share-status-v2 is-" + status}>{closed ? "ปิดรับแล้ว" : expired ? "หมดอายุ" : "เปิดรับอยู่"}</span></div>
                          <strong className="archive-share-item-title-v2" title={item.title}>{item.title}</strong>
                          <p className="archive-share-item-description-v2">{item.description || "ไม่มีคำอธิบายเพิ่มเติม"}</p>
                          <div className="archive-share-item-meta-v2"><span>โฟลเดอร์ <b>{item.folder_id ? (folders.find(f => f.id === item.folder_id)?.name || "โฟลเดอร์ที่เลือก") : "คลังหลัก"}</b></span><span>รับแล้ว <b>{item.upload_count} ไฟล์</b></span><span>หมดอายุ <b>{dateTimeLabel(item.expires_at)}</b></span></div>
                          {!expired && <button className={"archive-share-toggle-v2 " + (closed ? "is-reopen" : "")} type="button" onClick={() => void changeUploadRequest(item.id, closed ? "reopen" : "close")} disabled={busy}>{closed ? "เปิดรับไฟล์อีกครั้ง" : "ปิดรับไฟล์"}</button>}
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="archive-share-empty-v2"><span>↙</span><strong>ยังไม่มีลิงก์รับไฟล์</strong><p>สร้างลิงก์แรกของคุณจากแบบฟอร์มด้านซ้าย เมื่อมีคนส่งไฟล์เข้ามา จำนวนไฟล์จะอัปเดตที่นี่</p><button type="button" onClick={() => document.querySelector<HTMLInputElement>(".archive-share-form-v2 input")?.focus()}>เริ่มสร้างลิงก์ <span>→</span></button></div>
                )}
              </article>
            </div>
          </section>
        )}
      </section>
    </main>
  );
}
