import { useCallback, useEffect, useState } from "react";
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

const tabs = ["กิจกรรม", "รับลิงก์แชร์"] as const;
type Tab = typeof tabs[number];

const actionLabel: Record<string, string> = {
  uploaded: "อัปโหลด",
  viewed: "เปิดดู",
  renamed: "เปลี่ยนชื่อ",
  pin_changed: "เปลี่ยนสถานะปักหมุด",
  moved: "ย้ายโฟลเดอร์",
  moved_to_trash: "ย้ายไปถังขยะ",
  restored: "กู้คืน",
  permanently_deleted: "ลบถาวร",
  share_created: "สร้างลิงก์แชร์",
  share_revoked: "เพิกถอนลิงก์แชร์",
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
    const [activityData, uploadRequestData, folderData] = await Promise.all([
      request<{ activity: Activity[] }>("/api/archive/activity"),
      request<{ requests: UploadRequest[] }>("/api/archive/upload-requests"),
      request<{ folders: Folder[] }>("/api/folders"),
    ]);
    setActivity(activityData.activity || []);
    setUploadRequests(uploadRequestData.requests || []);
    setFolders(folderData.folders || []);
  }, [base, token, request]);

  useEffect(() => {
    void validateSession()
      .then(() => refresh())
      .catch(e => setError(e instanceof Error ? e.message : "ตรวจสอบเซสชันไม่สำเร็จ"));
  }, [refresh]);

  const createUploadRequest = async () => {
    if (!requestTitle.trim()) {
      setError("กรุณาตั้งชื่อคำขอรับไฟล์");
      return;
    }
    setBusy(true);
    setError("");
    setCreatedUploadRequest(null);
    try {
      const data = await request<{ uploadRequest: { url: string; expiresAt: string } }>("/api/archive/upload-requests", {
        method: "POST",
        body: JSON.stringify({
          title: requestTitle,
          description: requestDescription,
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
    <main className="archive-intelligence">
      <header className="archive-tool-header">
        <div>
          <a href="/" style={{ color: "inherit", textDecoration: "none", fontSize: 13 }}>← กลับคลังเอกสาร</a>
          <h1 style={{ fontSize: 28, margin: "10px 0 4px" }}>เครื่องมือจัดการคลัง</h1>
          <p style={{ margin: 0, opacity: 0.68 }}>กิจกรรมการใช้งานและการรับไฟล์ผ่านลิงก์แชร์</p>
        </div>
        <button className="papra-button" type="button" onClick={() => void refresh().catch(e => setError(e instanceof Error ? e.message : "รีเฟรชข้อมูลไม่สำเร็จ"))} disabled={busy}>↻ รีเฟรชข้อมูล</button>
      </header>

      <section className="archive-tool-content">
        <nav className="archive-tool-tabs" aria-label="เครื่องมือคลัง">
          {tabs.map(item => (
            <button
              key={item}
              type="button"
              className={"archive-tool-tab " + (tab === item ? "is-active" : "")}
              onClick={() => setTab(item)}
            >
              {item}
            </button>
          ))}
        </nav>

        {error && <p role="alert" style={{ padding: 12, borderRadius: 10, background: "#fff0ed", color: "#9b3528" }}>{error}</p>}

        {tab === "กิจกรรม" && (
          <section style={{ padding: 20, borderRadius: 16, background: "white" }}>
            <h2 style={{ marginTop: 0 }}>ประวัติการใช้งาน</h2>
            <div style={{ display: "grid", gap: 10 }}>
              {activity.map(item => (
                <article key={item.id} style={{ display: "flex", justifyContent: "space-between", gap: 12, borderBottom: "1px solid #eee", paddingBottom: 10 }}>
                  <div>
                    <strong>{item.document_name}</strong>
                    <div style={{ opacity: 0.68, fontSize: 13 }}>{actionLabel[item.action] || item.action}</div>
                  </div>
                  <time style={{ fontSize: 12, opacity: 0.65 }}>{new Date(item.created_at).toLocaleString("th-TH")}</time>
                </article>
              ))}
              {!activity.length && <p>ยังไม่มีประวัติการใช้งาน</p>}
            </div>
          </section>
        )}

        {tab === "รับลิงก์แชร์" && (
          <div className="archive-tool-share">
            <div className="archive-tool-share-intro">
              <div>
                <span className="archive-tool-eyebrow">INBOUND FILE REQUESTS</span>
                <h2>รับไฟล์จากคนนอก</h2>
                <p>สร้างลิงก์ให้ลูกค้าหรือบุคคลภายนอกส่งไฟล์เข้าคลัง โดยไม่ต้องมีบัญชีและไม่เห็นเอกสารอื่นของคุณ</p>
              </div>
              <div className="archive-tool-share-limit">
                <span>ขนาดรับไฟล์สูงสุด</span>
                <strong>20 MB</strong>
                <small>ต่อไฟล์ · ลิงก์มีวันหมดอายุ</small>
              </div>
            </div>

            <div className="archive-tool-lists">
              <article className="archive-tool-panel archive-tool-panel-receive">
                <div className="archive-tool-panel-heading">
                  <span className="archive-tool-panel-icon is-green">↓</span>
                  <div>
                    <h3>สร้างลิงก์รับไฟล์จากคนนอก</h3>
                    <p>ผู้ส่งอัปโหลดเข้าโฟลเดอร์ที่กำหนดได้ โดยไม่เห็นไฟล์อื่นในคลัง</p>
                  </div>
                </div>
                <div className="archive-tool-form-grid">
                  <label className="archive-tool-field archive-tool-field-wide">ชื่อคำขอ
                    <input value={requestTitle} onChange={e => setRequestTitle(e.target.value)} maxLength={100} placeholder="เช่น ส่งเอกสารประกอบการสมัคร" />
                  </label>
                  <label className="archive-tool-field archive-tool-field-wide">รายละเอียดสำหรับผู้ส่ง
                    <textarea value={requestDescription} onChange={e => setRequestDescription(e.target.value)} maxLength={500} rows={2} placeholder="ระบุเอกสารที่ต้องการ หรือคำแนะนำเพิ่มเติม" />
                  </label>
                  <label className="archive-tool-field">จัดเก็บลงโฟลเดอร์
                    <select value={requestFolder} onChange={e => setRequestFolder(e.target.value)}>
                      <option value="">คลังหลัก</option>
                      {folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
                    </select>
                  </label>
                  <label className="archive-tool-field">ลิงก์หมดอายุ
                    <select value={requestExpiry} onChange={e => setRequestExpiry(e.target.value)}>
                      <option value="1">1 ชั่วโมง</option>
                      <option value="24">24 ชั่วโมง</option>
                      <option value="72">3 วัน</option>
                      <option value="168">7 วัน</option>
                      <option value="720">30 วัน</option>
                    </select>
                  </label>
                </div>
                <div className="archive-tool-form-actions">
                  <button className="papra-button papra-primary" type="button" onClick={() => void createUploadRequest()} disabled={busy || !requestTitle.trim()}>＋ สร้างลิงก์รับไฟล์</button>
                  <span className="archive-tool-inline-note">จำกัดไม่เกิน 20 MB ต่อไฟล์</span>
                </div>
                {createdUploadRequest && (
                  <div className="archive-tool-created" role="status">
                    <div>
                      <strong>สร้างลิงก์รับไฟล์แล้ว</strong>
                      <small>หมดอายุ {new Date(createdUploadRequest.expiresAt).toLocaleString("th-TH")}</small>
                    </div>
                    <div className="archive-tool-copy-row">
                      <input readOnly value={createdUploadRequest.url} aria-label="ลิงก์รับไฟล์ที่สร้างแล้ว" />
                      <button className="papra-button" type="button" onClick={() => void navigator.clipboard.writeText(createdUploadRequest.url)}>คัดลอก</button>
                    </div>
                  </div>
                )}
              </article>

              <article className="archive-tool-panel">
                <div className="archive-tool-panel-heading archive-tool-list-heading">
                  <div>
                    <h3>ลิงก์รับไฟล์จากบุคคลภายนอก</h3>
                    <p>{uploadRequests.length} รายการ · ไฟล์ที่ส่งเข้าจะถูกบันทึกในคลังของคุณ</p>
                  </div>
                  <span className="archive-tool-count">{uploadRequests.length}</span>
                </div>
                <div className="archive-tool-list">
                  {uploadRequests.map(item => {
                    const expired = new Date(item.expires_at).getTime() <= Date.now();
                    const closed = !!item.closed_at;
                    return (
                      <div className="archive-tool-list-row" key={item.id}>
                        <span className="archive-tool-file-icon is-green">↓</span>
                        <div className="archive-tool-list-copy">
                          <strong title={item.title}>{item.title}</strong>
                          <small>
                            {item.folder_id ? (folders.find(f => f.id === item.folder_id)?.name || "โฟลเดอร์") : "คลังหลัก"}
                            {" · รับแล้ว "}{item.upload_count}{" ไฟล์ · หมดอายุ "}
                            {new Date(item.expires_at).toLocaleString("th-TH")}
                            {item.description ? " · " + item.description : ""}
                          </small>
                        </div>
                        <span className={"archive-tool-status " + (closed || expired ? "is-muted" : "is-active")}>{closed ? "ปิดรับแล้ว" : expired ? "หมดอายุ" : "เปิดรับอยู่"}</span>
                        {!expired && (
                          <button className="papra-button" type="button" onClick={() => void changeUploadRequest(item.id, closed ? "reopen" : "close")} disabled={busy}>
                            {closed ? "เปิดรับอีกครั้ง" : "ปิดรับไฟล์"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {!uploadRequests.length && (
                    <div className="archive-tool-empty">
                      <span>↓</span>
                      <strong>ยังไม่มีลิงก์รับไฟล์</strong>
                      <small>สร้างลิงก์เพื่อให้ลูกค้าหรือบุคคลภายนอกส่งเอกสาร</small>
                    </div>
                  )}
                </div>
              </article>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
