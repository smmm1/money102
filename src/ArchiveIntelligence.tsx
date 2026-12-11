import { useCallback, useEffect, useMemo, useState } from "react";
import ArchiveIcon, { type ArchiveIconName } from "./ArchiveIcon";

function AnimatedCount({ value }: { value: number }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    const target = Math.max(0, Math.round(Number(value) || 0));
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setDisplay(target);
      return;
    }
    let frame = 0;
    const started = performance.now();
    const duration = 520;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <>{display.toLocaleString("th-TH")}</>;
}
import { getApiBaseUrl, SESSION_STORAGE_KEY, validateSession } from "./lib/auth-api";

type Activity = {
  id: string;
  document_id: string | null;
  document_name: string;
  action: string;
  created_at: string;
  details?: Record<string, unknown>;
};
type ActivityTimelinePoint = { day: string; count: number };
type ActivityCategory = "all" | "file" | "organize" | "recycle" | "share" | "inbound" | "other";
const activityCategoryMeta: {id:ActivityCategory;label:string;actions:string[]}[] = [
  {id:"file",label:"ไฟล์และเอกสาร",actions:["uploaded","viewed","renamed","updated"]},
  {id:"organize",label:"จัดระเบียบคลัง",actions:["moved","pin_changed"]},
  {id:"recycle",label:"ถังขยะและการกู้คืน",actions:["moved_to_trash","restored","permanently_deleted"]},
  {id:"share",label:"แชร์และลิงก์สาธารณะ",actions:["share_created","share_revoked","share_settings_changed","share_paused","share_reopened"]},
  {id:"inbound",label:"รับไฟล์จากภายนอก",actions:["upload_request_created","upload_request_closed","upload_request_reopened","upload_request_expiry_changed"]},
  {id:"other",label:"กิจกรรมอื่น",actions:[]},
];
const detailLabels: Record<string,string> = {
  name:"ชื่อไฟล์",folderId:"โฟลเดอร์ปลายทาง",pinned:"ปักหมุด",expiresAt:"วันหมดอายุ",allowDownload:"อนุญาตดาวน์โหลด",
  passwordProtected:"ตั้งรหัสผ่าน",requestId:"รหัสคำขอ",shareId:"รหัสลิงก์",documentId:"รหัสเอกสาร",
  closed:"ปิดรับไฟล์",active:"สถานะลิงก์",oldName:"ชื่อเดิม",newName:"ชื่อใหม่",size:"ขนาดไฟล์",
};
function detailValue(value: unknown): string {
  if (typeof value === "boolean") return value ? "เปิดใช้งาน" : "ปิดใช้งาน";
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}
function ActivityTrendChart({data}:{data:ActivityTimelinePoint[]}) {
  const max = Math.max(1,...data.map(point=>point.count));
  const coords = data.map((point,index)=>`${24+(index/Math.max(1,data.length-1))*952},${174-(point.count/max)*142}`).join(" ");
  const total = data.reduce((sum,point)=>sum+point.count,0);
  const peak = data.reduce((best,point)=>point.count>best.count?point:best,{day:"",count:0});
  return <section className="archive-activity-trend-v3">
    <div className="archive-activity-trend-head-v3"><div><span className="archive-tool-kicker-v2">365-DAY ACTIVITY TREND</span><h3>เส้นแนวโน้มกิจกรรมตลอด 1 ปี</h3><p>จำนวนเหตุการณ์ต่อวัน · รวม {total.toLocaleString("th-TH")} รายการในช่วงที่แสดง</p></div><div className="archive-activity-peak-v3"><strong>{peak.count.toLocaleString("th-TH")}</strong><span>สูงสุดในวันเดียว</span></div></div>
    <div className="archive-activity-chart-scroll-v3"><svg className="archive-activity-chart-v3" viewBox="0 0 1000 220" role="img" aria-label="กราฟเส้นจำนวนกิจกรรมรายวันย้อนหลัง 365 วัน">
      {[32,82,132,182].map(y=><line key={y} x1="24" x2="976" y1={y} y2={y} className="archive-chart-grid-v3"/>)}
      <polyline points={coords} className="archive-chart-line-v3" fill="none" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round"/>
      {data.filter((_,i)=>i%14===0 || i===data.length-1).map((point)=>{const index=data.indexOf(point);const x=24+(index/Math.max(1,data.length-1))*952;const y=174-(point.count/max)*142;return <circle key={point.day} cx={x} cy={y} r="3.2" className="archive-chart-point-v3"><title>{point.day}: {point.count} กิจกรรม</title></circle>;})}
      <text x="24" y="207" className="archive-chart-label-v3">{data[0]?.day || ""}</text><text x="500" y="207" textAnchor="middle" className="archive-chart-label-v3">{data[Math.floor(data.length/2)]?.day || ""}</text><text x="976" y="207" textAnchor="end" className="archive-chart-label-v3">{data[data.length-1]?.day || ""}</text>
    </svg></div>
    <div className="archive-activity-trend-foot-v3"><span>จุดสูงสุด: {peak.day || "—"}</span><span>ข้อมูลรายวันจากฐานข้อมูลกิจกรรม · วันไม่มีเหตุการณ์แสดงเป็น 0</span></div>
  </section>;
}

type Folder = { id: string; name: string };
type UploadRequest = {
  id: string; folder_id: string | null; title: string; description: string; expires_at: string;
  created_at: string; closed_at: string | null; upload_count: number; last_uploaded_at: string | null;
};
type SharedLink = {
  id: string; document_id: string; document_name: string; expires_at: string; allow_download: number;
  created_at: string; revoked_at: string | null; access_count: number; page_view_count: number;
  preview_count: number; download_count: number; last_accessed_at: string | null; password_protected: number; share_url: string | null;
};
type ArchiveDocument = { id: string; name: string; kind: string; size_bytes: number };

const tabs = [
  { id: "กิจกรรม", icon: "activity", title: "กิจกรรม", description: "ติดตามความเคลื่อนไหวในคลัง" },
  { id: "รับไฟล์", icon: "inbox", title: "รับไฟล์จากภายนอก", description: "เปิดรับไฟล์เข้าคลัง" },
  { id: "แชร์ไฟล์", icon: "share", title: "แชร์ไฟล์ให้ดู/โหลด", description: "จัดการลิงก์และสถิติการเข้าถึง" },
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
  upload_request_created: "สร้างลิงก์รับไฟล์",
  upload_request_closed: "ปิดลิงก์รับไฟล์",
  upload_request_reopened: "เปิดลิงก์รับไฟล์",
  upload_request_expiry_changed: "ปรับวันหมดอายุลิงก์รับไฟล์",
  share_settings_changed: "ปรับสิทธิ์ลิงก์แชร์",
  share_paused: "ปิดลิงก์แชร์",
  share_reopened: "เปิดลิงก์แชร์",
};

const actionIcon: Record<string, ArchiveIconName> = {
  uploaded: "upload",
  viewed: "eye",
  renamed: "edit",
  pin_changed: "pin",
  moved: "folder-open",
  moved_to_trash: "trash",
  restored: "undo",
  permanently_deleted: "close",
  share_created: "share",
  share_revoked: "ban",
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
  const [themeMode, setThemeMode] = useState<"light" | "dark" | "system">(() => {
    try { const saved = localStorage.getItem("backupmilky.theme"); return saved === "dark" || saved === "system" ? saved : "light"; }
    catch { return "light"; }
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);
  const darkMode = themeMode === "dark" || (themeMode === "system" && systemDark);
  const [tab, setTab] = useState<Tab>("กิจกรรม");
  const [activity, setActivity] = useState<Activity[]>([]);
  const [activityTimeline, setActivityTimeline] = useState<ActivityTimelinePoint[]>([]);
  const [activityCategory, setActivityCategory] = useState<ActivityCategory>("all");
  const [activitySearch, setActivitySearch] = useState("");
  const [activityRange, setActivityRange] = useState("all");

  const [uploadRequests, setUploadRequests] = useState<UploadRequest[]>([]);
  const [shares, setShares] = useState<SharedLink[]>([]);
  const [documents, setDocuments] = useState<ArchiveDocument[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [shareDocumentId, setShareDocumentId] = useState("");
  const [shareExpiry, setShareExpiry] = useState("168");
  const [shareAllowDownload, setShareAllowDownload] = useState(true);
  const [sharePassword, setSharePassword] = useState("");
  const [createdShare, setCreatedShare] = useState<{id:string;url:string}|null>(null);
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
      const failures: string[] = [];
      const safeLoad = async <T,>(label: string, task: Promise<T>): Promise<T | null> =>
        task.catch(() => { failures.push(label); return null; });
      const [activityData, uploadRequestData, shareData, folderData, documentData] = await Promise.all([
        safeLoad("ประวัติกิจกรรม", request<{ activity: Activity[]; timeline?: ActivityTimelinePoint[] }>("/api/archive/activity?limit=1000&timelineDays=365")),
        safeLoad("ลิงก์รับไฟล์", request<{ requests: UploadRequest[] }>("/api/archive/upload-requests")),
        safeLoad("ลิงก์แชร์", request<{ shares: SharedLink[] }>("/api/archive/shares")),
        safeLoad("โฟลเดอร์", request<{ folders: Folder[] }>("/api/folders")),
        safeLoad("รายการเอกสาร", request<{ results: ArchiveDocument[] }>("/api/archive/search")),
      ]);
      if (activityData) {
        setActivity(activityData.activity || []);
        const timelineMap = new Map((activityData.timeline || []).map(point=>[point.day,Number(point.count)||0]));
        const todayUtc = new Date();
        const dailyTimeline = Array.from({length:365},(_,index)=>{
          const day = new Date(Date.UTC(todayUtc.getUTCFullYear(),todayUtc.getUTCMonth(),todayUtc.getUTCDate())-(364-index)*86400000).toISOString().slice(0,10);
          return {day,count:timelineMap.get(day)||0};
        });
        setActivityTimeline(dailyTimeline);
      }
      if (uploadRequestData) setUploadRequests(uploadRequestData.requests || []);
      if (shareData) setShares(shareData.shares || []);
      if (folderData) setFolders(folderData.folders || []);
      if (documentData) setDocuments(documentData.results || []);
      setLoaded(true);
      setError(failures.length ? "โหลดข้อมูลได้บางส่วน: " + failures.join(", ") + " (ข้อมูลส่วนอื่นยังใช้งานได้)" : "");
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
  const activeShareCount = useMemo(() => shares.filter(item => !item.revoked_at && new Date(item.expires_at).getTime() > Date.now()).length, [shares]);
  const activityCategoryCounts = useMemo(() => Object.fromEntries(activityCategoryMeta.map(meta=>[meta.id,meta.id==="other"?activity.filter(item=>!activityCategoryMeta.some(group=>group.id!=="other"&&group.actions.includes(item.action))).length:activity.filter(item=>meta.actions.includes(item.action)).length])),[activity]);
  const filteredActivity = useMemo(() => {
    const cutoff = activityRange==="all" ? 0 : Date.now()-Number(activityRange)*86400000;
    const query = activitySearch.trim().toLocaleLowerCase("th-TH");
    return activity.filter(item=>{
      const category = activityCategoryMeta.find(meta=>meta.actions.includes(item.action))?.id || "other";
      if(activityCategory!=="all"&&category!==activityCategory)return false;
      if(cutoff&&new Date(item.created_at).getTime()<cutoff)return false;
      if(query&&!([item.document_name,item.action,actionLabel[item.action]||"",JSON.stringify(item.details||{})].join(" ").toLocaleLowerCase("th-TH").includes(query)))return false;
      return true;
    });
  },[activity,activityCategory,activityRange,activitySearch]);
  const filteredActivityGroups = useMemo(()=>{
    const groups=new Map<string,Activity[]>();
    [...filteredActivity].sort((a,b)=>new Date(b.created_at).getTime()-new Date(a.created_at).getTime()).forEach(item=>{const key=dateKey(item.created_at);const list=groups.get(key)||[];list.push(item);groups.set(key,list);});
    return Array.from(groups.entries());
  },[filteredActivity]);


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

  const extendUploadRequest = async (id: string) => {
    setBusy(true); setError("");
    try { await request("/api/archive/upload-requests/" + encodeURIComponent(id), {method:"PATCH",body:JSON.stringify({expiresInHours:Number(requestExpiry),closed:false})}); await refresh(); }
    catch(e){setError(e instanceof Error?e.message:"ต่ออายุลิงก์รับไฟล์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const createShare = async () => {
    if (!shareDocumentId) { setError("กรุณาเลือกไฟล์ที่ต้องการแชร์"); return; }
    setBusy(true); setError(""); setCreatedShare(null);
    try {
      const data = await request<{share:{id:string;url:string}}>("/api/archive/shares", {method:"POST",body:JSON.stringify({
        documentId:shareDocumentId, expiresInHours:Number(shareExpiry), allowDownload:shareAllowDownload, password:sharePassword
      })});
      setCreatedShare(data.share); setSharePassword(""); await refresh();
    } catch(e){setError(e instanceof Error?e.message:"สร้างลิงก์แชร์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const updateShare = async (id:string, patch:Record<string,unknown>) => {
    setBusy(true); setError("");
    try { await request("/api/archive/shares/"+encodeURIComponent(id),{method:"PATCH",body:JSON.stringify(patch)}); await refresh(); }
    catch(e){setError(e instanceof Error?e.message:"ปรับการตั้งค่าลิงก์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const copyShareLink = async (url:string) => {
    try { await navigator.clipboard.writeText(url); setError(""); }
    catch { setError("คัดลอกลิงก์ไม่สำเร็จ กรุณาคัดลอกจากช่องลิงก์"); }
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

  const deleteUploadRequest = async (item: UploadRequest) => {
    if (!window.confirm(`ลบลิงก์รับไฟล์ “${item.title}” อย่างถาวรหรือไม่? URL เดิมจะใช้ไม่ได้ทันที แต่ไฟล์ที่ผู้ส่งอัปโหลดเข้าคลังแล้วจะไม่ถูกลบ`)) return;
    setBusy(true); setError("");
    try {
      await request("/api/archive/upload-requests/" + encodeURIComponent(item.id), { method: "DELETE" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ลบลิงก์รับไฟล์ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  const deleteShare = async (item: SharedLink) => {
    if (!window.confirm(`ลบลิงก์แชร์ “${item.document_name}” อย่างถาวรหรือไม่? ผู้ที่มี URL เดิมจะเปิดไม่ได้อีก และไม่สามารถกู้คืนลิงก์นี้ได้`)) return;
    setBusy(true); setError("");
    try {
      await request("/api/archive/shares/" + encodeURIComponent(item.id), { method: "DELETE" });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "ลบลิงก์แชร์ไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  const changeUploadRequest = async (id: string, action: "close" | "reopen") => {
    setBusy(true);
    setError("");
    try {
      await request("/api/archive/upload-requests/" + encodeURIComponent(id), { method: "PATCH", body: JSON.stringify({ closed: action === "close" }) });
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "เปลี่ยนสถานะคำขอไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="papra-app archive-intelligence archive-tools-v2" data-theme={darkMode ? "dark" : "light"}>
      <header className="archive-tool-header archive-tool-header-v2">
        <a className="papra-brand archive-tool-brand" href="/" aria-label="กลับไปหน้า Backupmilky">
          <span className="papra-brand-mark" aria-hidden="true"><ArchiveIcon name="files" size={16} /></span>
          <span>Backupmilky</span>
        </a>
        <div className="archive-tool-heading-v2">
          <span className="archive-tool-kicker-v2">WORKSPACE / TOOLS</span>
          <h1>เครื่องมือคลัง</h1>
          <p>ติดตามกิจกรรม รับไฟล์ และควบคุมลิงก์แชร์ทั้งหมดในที่เดียว</p>
        </div>
        <div className="archive-tool-header-actions">
          <a className="papra-button archive-tool-back-v2" href="/" aria-label="กลับไปหน้าคลังเอกสาร"><ArchiveIcon name="arrow-left" size={15} /> กลับคลังเอกสาร</a>
          <button className="papra-icon-button papra-theme-control" type="button" onClick={() => setThemeMode(current => current === "light" ? "dark" : current === "dark" ? "system" : "light")} aria-label="เปลี่ยนธีมเว็บไซต์" title="เปลี่ยนธีมเว็บไซต์">
            {themeMode === "system" ? <ArchiveIcon name="theme-auto" /> : darkMode ? <ArchiveIcon name="sun" /> : <ArchiveIcon name="moon" />}
          </button>
          <button className="papra-button papra-primary archive-tool-refresh-v2" type="button" onClick={() => void refresh().catch(e => setError(e instanceof Error ? e.message : "รีเฟรชข้อมูลไม่สำเร็จ"))} disabled={refreshing || busy}>
            <ArchiveIcon name="refresh" size={16} className={refreshing ? "is-spinning" : ""} />
            {refreshing ? "กำลังอัปเดต" : "รีเฟรชข้อมูล"}
          </button>
        </div>
      </header>

      <nav className="archive-tool-tabs archive-tool-tabs-v2 archive-tool-topnav-v4" aria-label="เมนูเครื่องมือคลัง">
          {tabs.map(item => (
            <button
              key={item.id}
              type="button"
              className={"archive-tool-tab archive-tool-tab-v2 " + (tab === item.id ? "is-active" : "")}
              aria-current={tab === item.id ? "page" : undefined}
              onClick={() => setTab(item.id)}
            >
              <span className="archive-tool-tab-icon-v2"><ArchiveIcon name={item.icon} size={18} /></span>
              <span className="archive-tool-tab-copy-v2"><strong>{item.title}</strong><small>{item.description}</small></span>
              <span className="archive-tool-tab-arrow-v2"><ArchiveIcon name="chevron-right" size={15} /></span>
            </button>
          ))}
      </nav>

      <section className="archive-tool-content archive-tool-content-v2 archive-tool-layout-v4">
        <div className="archive-tool-main-v3">
        {error && <div className="archive-tool-error-v2" role="alert"><span><ArchiveIcon name="alert" size={17} /></span><p>{error}</p><button type="button" onClick={() => setError("")} aria-label="ปิดข้อความแจ้งเตือน"><ArchiveIcon name="close" size={15} /></button></div>}

        {tab === "กิจกรรม" && (
          <section className="archive-activity-page-v2 archive-activity-center-v3">
            <div className="archive-section-heading-v2">
              <div><span className="archive-tool-kicker-v2">ACTIVITY DASHBOARD / AUDIT TRAIL</span><h2>แดชบอร์ดกิจกรรม</h2><p>ภาพรวมจากบันทึกจริงในระบบ พร้อมประวัติที่ตรวจสอบรายละเอียดและค้นหาย้อนหลังได้</p></div>
              <span className="archive-section-mark-v2"><ArchiveIcon name="activity" size={20} /></span>
            </div>
            <div className="archive-activity-stats-v2 archive-activity-stats-dashboard-v3">
              <article><span className="archive-stat-icon-v2"><ArchiveIcon name="history" /></span><div><small>ประวัติที่โหลดได้</small><strong><AnimatedCount value={activity.length} /></strong><em>รายการจริง · สูงสุด 1,000 รายการ</em></div></article>
              <article><span className="archive-stat-icon-v2"><ArchiveIcon name="clock" /></span><div><small>กิจกรรมวันนี้</small><strong><AnimatedCount value={todayCount} /></strong><em>นับจากเวลาของอุปกรณ์</em></div></article>
              <article><span className="archive-stat-icon-v2"><ArchiveIcon name="share" /></span><div><small>ลิงก์แชร์ที่ยังใช้งาน</small><strong><AnimatedCount value={activeShareCount} /></strong><em>ไม่นับลิงก์หมดอายุ/ถูกปิด</em></div></article>
              <article><span className="archive-stat-icon-v2"><ArchiveIcon name="inbox" /></span><div><small>คำขอรับไฟล์ที่เปิดอยู่</small><strong><AnimatedCount value={activeRequestCount} /></strong><em>ไม่นับคำขอหมดอายุ/ถูกปิด</em></div></article>
              <article><span className="archive-stat-icon-v2"><ArchiveIcon name="files" /></span><div><small>หมวดกิจกรรมที่บันทึก</small><strong><AnimatedCount value={activityCategoryMeta.filter(meta=>activityCategoryCounts[meta.id]>0).length} /> / 6</strong><em>นับเฉพาะหมวดที่มีเหตุการณ์</em></div></article>
            </div>
            <div className="archive-activity-category-grid-v3">
              {activityCategoryMeta.map(meta=><button type="button" key={meta.id} className={"archive-activity-category-v3 "+(activityCategory===meta.id?"is-active":"")} onClick={()=>setActivityCategory(activityCategory===meta.id?"all":meta.id)}>
                <span>{meta.label}</span><strong><AnimatedCount value={activityCategoryCounts[meta.id]||0} /></strong><small>{meta.id==="file"?"อัปโหลด เปิดดู เปลี่ยนชื่อ":meta.id==="organize"?"ย้ายโฟลเดอร์ ปักหมุด":meta.id==="recycle"?"ลบ กู้คืน ลบถาวร":meta.id==="share"?"สร้าง ปิด เปิด ปรับสิทธิ์":meta.id==="inbound"?"สร้างและจัดการคำขอรับไฟล์":"เหตุการณ์ที่ยังไม่จัดหมวด"}</small>
              </button>)}
            </div>
            <div className="archive-activity-card-v2 archive-activity-ledger-v3">
              <div className="archive-card-title-v2"><div><h3>ทะเบียนเหตุการณ์โดยละเอียด</h3><p>เลือกหมวดหมู่หรือค้นหาชื่อไฟล์ รายละเอียด และรหัสรายการได้</p></div><span>{filteredActivity.length.toLocaleString("th-TH")} / <AnimatedCount value={activity.length} /> รายการ</span></div>
              <div className="archive-activity-filterbar-v3">
                <label className="archive-activity-search-v3"><span>ค้นหากิจกรรม</span><input value={activitySearch} onChange={e=>setActivitySearch(e.target.value)} placeholder="ชื่อไฟล์ ประเภทเหตุการณ์ รหัส หรือรายละเอียด…"/></label>
                <label><span>ช่วงเวลา</span><select value={activityRange} onChange={e=>setActivityRange(e.target.value)}><option value="all">ทั้งหมดที่โหลดมา</option><option value="7">7 วันล่าสุด</option><option value="30">30 วันล่าสุด</option><option value="90">90 วันล่าสุด</option><option value="365">365 วันล่าสุด</option></select></label>
                <button type="button" onClick={()=>{setActivityCategory("all");setActivitySearch("");setActivityRange("all");}}>ล้างตัวกรอง</button>
              </div>
              {!loaded ? (
                <div className="archive-activity-empty-v2"><span><ArchiveIcon name="activity" size={18} /></span><strong>{error ? "กิจกรรมโหลดไม่สำเร็จ" : "กำลังโหลดกิจกรรม…"}</strong><p>{error ? "ลองกดรีเฟรชข้อมูลอีกครั้ง" : "กำลังดึงประวัติการใช้งานและสถิติรายวัน"}</p></div>
              ) : filteredActivityGroups.length ? (
                <div className="archive-activity-groups-v2 archive-activity-groups-v3">
                  {filteredActivityGroups.map(([day, items]) => (
                    <section className="archive-activity-day-v2" key={day}>
                      <h4>{dateLabel(day)}<span>{items.length.toLocaleString("th-TH")} เหตุการณ์</span></h4>
                      <div className="archive-activity-list-v2">
                        {items.map(item => {
                          const category=activityCategoryMeta.find(meta=>meta.actions.includes(item.action));
                          const details=Object.entries(item.details||{});
                          return <details className="archive-activity-detail-v3" key={item.id}>
                            <summary className="archive-activity-item-v2">
                              <span className={"archive-activity-icon-v2 action-"+(item.action||"other")}><ArchiveIcon name={actionIcon[item.action] || "activity"} size={16} /></span>
                              <div className="archive-activity-copy-v2">
                                <strong>{actionLabel[item.action]||item.action||"กิจกรรมไม่ระบุประเภท"}</strong>
                                <span>{item.document_name||"รายการในคลัง"} · {category?.label||"กิจกรรมอื่น"}</span>
                              </div>
                              <time>{dateTimeLabel(item.created_at)}</time>
                              <span className="archive-activity-expand-v3">รายละเอียด <ArchiveIcon name="chevron-right" size={13} /></span>
                            </summary>
                            <div className="archive-activity-detail-body-v3">
                              <div className="archive-activity-detail-grid-v3">
                                <div><small>ประเภทเหตุการณ์</small><strong>{category?.label||"กิจกรรมอื่น"}</strong></div>
                                <div><small>การดำเนินการ</small><strong>{actionLabel[item.action]||item.action}</strong></div>
                                <div><small>ชื่อรายการ</small><strong>{item.document_name||"—"}</strong></div>
                                <div><small>วันและเวลา</small><strong>{dateTimeLabel(item.created_at)}</strong></div>
                                <div><small>รหัสกิจกรรม</small><strong className="archive-activity-mono-v3">{item.id}</strong></div>
                                <div><small>รหัสเอกสาร</small><strong className="archive-activity-mono-v3">{item.document_id||"ไม่มีการผูกกับเอกสาร"}</strong></div>
                              </div>
                              {details.length>0?<div className="archive-activity-detail-data-v3"><h5>ข้อมูลประกอบเหตุการณ์ ({details.length} ช่อง)</h5><dl>{details.map(([key,value])=><div key={key}><dt>{detailLabels[key]||key}</dt><dd>{detailValue(value)}</dd></div>)}</dl></div>:<p className="archive-activity-no-detail-v3">เหตุการณ์นี้ไม่มีข้อมูลประกอบเพิ่มเติมในบันทึกเดิม</p>}
                              <p className="archive-activity-source-note-v3">แหล่งข้อมูล: บันทึกกิจกรรมในฐานข้อมูล · เวลาแสดงตามเขตเวลาของอุปกรณ์</p>
                            </div>
                          </details>;
                        })}
                      </div>
                    </section>
                  ))}
                </div>
              ) : (
                <div className="archive-activity-empty-v2"><span><ArchiveIcon name="search" size={18} /></span><strong>ไม่พบกิจกรรมตามตัวกรอง</strong><p>ลองเปลี่ยนหมวดหมู่ ช่วงเวลา หรือคำค้นหา</p></div>
              )}
            </div>
            <ActivityTrendChart data={activityTimeline}/>
          </section>
        )}

        {tab === "รับไฟล์" && (
          <section className="archive-share-page-v2">
            <div className="archive-section-heading-v2">
              <div><span className="archive-tool-kicker-v2">INBOUND SHARING</span><h2>รับไฟล์จากภายนอก</h2><p>สร้างลิงก์ให้บุคคลภายนอกส่งไฟล์เข้าคลัง โดยไม่ต้องสมัครบัญชี</p></div>
              <span className="archive-section-mark-v2"><ArchiveIcon name="inbox" size={20} /></span>
            </div>

            <div className="archive-share-overview-v2">
              <article className="archive-share-overview-main-v2"><span className="archive-share-overview-icon-v2"><ArchiveIcon name="inbox" size={20} /></span><div><strong>รับไฟล์เข้าคลังอย่างเป็นระเบียบ</strong><p>กำหนดปลายทางและวันหมดอายุได้ ผู้ส่งจะเห็นเฉพาะหน้าส่งไฟล์ ไม่สามารถเปิดดูเอกสารอื่นในคลัง</p></div></article>
              <article className="archive-share-limit-v2"><span>ขนาดไฟล์สูงสุด</span><strong>20 <small>MB</small></strong><p>ต่อไฟล์ · ใช้ได้โดยไม่ต้องมีบัญชี</p></article>
            </div>

            <div className="archive-share-workspace-v2">
              <article className="archive-share-create-v2">
                <div className="archive-card-title-v2"><div><span className="archive-tool-kicker-v2">NEW REQUEST</span><h3>สร้างลิงก์รับไฟล์</h3><p>ตั้งชื่อและกำหนดปลายทางสำหรับไฟล์ที่ผู้ส่งจะอัปโหลด</p></div><span className="archive-create-mark-v2"><ArchiveIcon name="plus" size={20} /></span></div>
                <div className="archive-share-form-v2">
                  <label>ชื่อคำขอ <span>จำเป็น</span><input value={requestTitle} onChange={e => setRequestTitle(e.target.value)} maxLength={100} placeholder="เช่น เอกสารประกอบการสมัคร" /></label>
                  <label>คำอธิบายสำหรับผู้ส่ง <small>ไม่บังคับ</small><textarea value={requestDescription} onChange={e => setRequestDescription(e.target.value)} maxLength={500} rows={3} placeholder="แจ้งรายละเอียดหรือเอกสารที่ต้องการให้ส่ง" /></label>
                  <div className="archive-share-form-row-v2">
                    <label>บันทึกไฟล์ไว้ที่<select value={requestFolder} onChange={e => setRequestFolder(e.target.value)}><option value="">คลังหลัก</option>{folders.map(folder => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
                    <label>ลิงก์หมดอายุ<select value={requestExpiry} onChange={e => setRequestExpiry(e.target.value)}><option value="1">1 ชั่วโมง</option><option value="24">24 ชั่วโมง</option><option value="72">3 วัน</option><option value="168">7 วัน</option><option value="720">30 วัน</option></select></label>
                  </div>
                </div>
                <div className="archive-share-create-footer-v2"><span>ผู้ส่งอัปโหลดได้สูงสุด 20 MB ต่อไฟล์</span><button className="papra-button papra-primary" type="button" onClick={() => void createUploadRequest()} disabled={busy || !requestTitle.trim()}>{busy ? "กำลังสร้าง…" : <><ArchiveIcon name="plus" size={15} /> สร้างลิงก์รับไฟล์</>}</button></div>
                {createdUploadRequest && (
                  <div className="archive-share-created-v2" role="status">
                    <div className="archive-share-created-heading-v2"><span><ArchiveIcon name="check" size={16} /></span><div><strong>สร้างลิงก์สำเร็จ</strong><small>ลิงก์หมดอายุ {dateTimeLabel(createdUploadRequest.expiresAt)}</small></div></div>
                    <div className="archive-share-copy-v2"><input readOnly value={createdUploadRequest.url} aria-label="ลิงก์รับไฟล์ที่สร้างแล้ว" onFocus={e => e.currentTarget.select()} /><button type="button" onClick={() => void copyCreatedLink()}>{copied ? <>คัดลอกแล้ว <ArchiveIcon name="check" size={14} /></> : "คัดลอกลิงก์"}</button></div>
                  </div>
                )}
              </article>

              <article className="archive-share-list-card-v2">
                <div className="archive-card-title-v2"><div><span className="archive-tool-kicker-v2">YOUR LINKS</span><h3>ลิงก์รับไฟล์ของคุณ</h3><p>จัดการลิงก์ที่สร้างไว้และตรวจสอบไฟล์ที่ได้รับ</p></div><span className="archive-share-total-v2">{uploadRequests.length.toLocaleString("th-TH")}</span></div>
                <div className="archive-share-summary-v2"><span><i className="is-open" />เปิดรับอยู่ <strong>{activeRequestCount}</strong></span><span><i className="is-total" />ทั้งหมด <strong>{uploadRequests.length}</strong></span></div>
                {!loaded ? (
                  <div className="archive-share-empty-v2"><span><ArchiveIcon name="inbox" size={20} /></span><strong>{error ? "โหลดรายการลิงก์ไม่สำเร็จ" : "กำลังโหลดรายการลิงก์…"}</strong><p>{error ? "ลองกดรีเฟรชข้อมูลอีกครั้ง" : "กำลังตรวจสอบลิงก์รับไฟล์ของคุณ"}</p></div>
                ) : uploadRequests.length ? (
                  <div className="archive-share-list-v2">
                    {uploadRequests.map(item => {
                      const expired = new Date(item.expires_at).getTime() <= Date.now();
                      const closed = !!item.closed_at;
                      const status = closed ? "closed" : expired ? "expired" : "open";
                      return (
                        <article className="archive-share-item-v2" key={item.id}>
                          <div className="archive-share-item-top-v2"><span className="archive-share-item-icon-v2"><ArchiveIcon name="inbox" size={16} /></span><span className={"archive-share-status-v2 is-" + status}>{closed ? "ปิดรับแล้ว" : expired ? "หมดอายุ" : "เปิดรับอยู่"}</span></div>
                          <strong className="archive-share-item-title-v2" title={item.title}>{item.title}</strong>
                          <p className="archive-share-item-description-v2">{item.description || "ไม่มีคำอธิบายเพิ่มเติม"}</p>
                          <div className="archive-share-item-meta-v2"><span>โฟลเดอร์ <b>{item.folder_id ? (folders.find(f => f.id === item.folder_id)?.name || "โฟลเดอร์ที่เลือก") : "คลังหลัก"}</b></span><span>รับแล้ว <b>{item.upload_count} ไฟล์</b></span><span>หมดอายุ <b>{dateTimeLabel(item.expires_at)}</b></span></div>
                          <div className="archive-link-actions-v3">
                            {!expired && <button className={"archive-share-toggle-v2 " + (closed ? "is-reopen" : "")} type="button" onClick={() => void changeUploadRequest(item.id, closed ? "reopen" : "close")} disabled={busy}>{closed ? "เปิดรับไฟล์อีกครั้ง" : "ปิดรับไฟล์"}</button>}
                            <button className="archive-share-toggle-v2 is-reopen" type="button" onClick={() => void extendUploadRequest(item.id)} disabled={busy}>{expired ? "ต่ออายุ " + requestExpiry + " ชม. และเปิดรับ" : "ขยายเวลา " + requestExpiry + " ชม."}</button>
                            <button className="archive-share-toggle-v2 is-danger" type="button" onClick={() => void deleteUploadRequest(item)} disabled={busy}>ลบลิงก์ถาวร</button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                ) : (
                  <div className="archive-share-empty-v2"><span><ArchiveIcon name="inbox" size={20} /></span><strong>ยังไม่มีลิงก์รับไฟล์</strong><p>สร้างลิงก์แรกของคุณจากแบบฟอร์มด้านซ้าย เมื่อมีคนส่งไฟล์เข้ามา จำนวนไฟล์จะอัปเดตที่นี่</p><button type="button" onClick={() => document.querySelector<HTMLInputElement>(".archive-share-form-v2 input")?.focus()}>เริ่มสร้างลิงก์ <span>→</span></button></div>
                )}
              </article>
            </div>
          </section>
        )}

        {tab === "แชร์ไฟล์" && (
          <section className="archive-share-page-v2 archive-outbound-v3">
            <div className="archive-section-heading-v2">
              <div><span className="archive-tool-kicker-v2">OUTBOUND SHARING</span><h2>แชร์ไฟล์ให้ดูหรือดาวน์โหลด</h2><p>สร้างลิงก์จากไฟล์ในคลัง แล้วกลับมาปรับสิทธิ์หรือวันหมดอายุได้ตลอด</p></div>
              <span className="archive-section-mark-v2"><ArchiveIcon name="share" size={20} /></span>
            </div>
            <div className="archive-share-overview-v2">
              <article className="archive-share-overview-main-v2"><span className="archive-share-overview-icon-v2"><ArchiveIcon name="share" size={20} /></span><div><strong>คุณเป็นผู้ควบคุมลิงก์</strong><p>ปิดชั่วคราว เปิดกลับ ต่ออายุ และเปิด/ปิดสิทธิ์ดาวน์โหลดได้ โดยไม่ต้องสร้างลิงก์ใหม่</p></div></article>
              <article className="archive-share-limit-v2"><span>ลิงก์ที่เปิดใช้งาน</span><strong><AnimatedCount value={activeShareCount} /></strong><p>จากทั้งหมด {shares.length.toLocaleString("th-TH")} ลิงก์</p></article>
            </div>
            <div className="archive-share-workspace-v2">
              <article className="archive-share-create-v2">
                <div className="archive-card-title-v2"><div><span className="archive-tool-kicker-v2">CREATE PUBLIC LINK</span><h3>สร้างลิงก์แชร์ไฟล์</h3><p>เลือกไฟล์และกำหนดสิทธิ์ก่อนส่งลิงก์</p></div><span className="archive-create-mark-v2"><ArchiveIcon name="plus" size={20} /></span></div>
                <div className="archive-share-form-v2">
                  <label>เลือกไฟล์ในคลัง<select value={shareDocumentId} onChange={e=>setShareDocumentId(e.target.value)}><option value="">เลือกเอกสาร…</option>{documents.map(doc=><option key={doc.id} value={doc.id}>{doc.name}</option>)}</select></label>
                  <div className="archive-share-form-row-v2">
                    <label>ลิงก์หมดอายุ<select value={shareExpiry} onChange={e=>setShareExpiry(e.target.value)}><option value="1">1 ชั่วโมง</option><option value="24">24 ชั่วโมง</option><option value="72">3 วัน</option><option value="168">7 วัน</option><option value="720">30 วัน</option></select></label>
                    <label>รหัสผ่าน (ไม่บังคับ)<input type="password" value={sharePassword} onChange={e=>setSharePassword(e.target.value)} minLength={8} maxLength={128} placeholder="อย่างน้อย 8 ตัวอักษร"/></label>
                  </div>
                  <label className="archive-share-check-v3"><input type="checkbox" checked={shareAllowDownload} onChange={e=>setShareAllowDownload(e.target.checked)}/> อนุญาตให้ดาวน์โหลดไฟล์ต้นฉบับ</label>
                </div>
                <div className="archive-share-create-footer-v2"><span>ลิงก์จะเปิดดูตัวอย่างได้ตามชนิดไฟล์</span><button className="papra-button papra-primary" type="button" onClick={()=>void createShare()} disabled={busy||!shareDocumentId||(!!sharePassword&&sharePassword.length<8)}>{busy?"กำลังสร้าง…":<><ArchiveIcon name="plus" size={15}/> สร้างลิงก์แชร์</>}</button></div>
                {createdShare&&<div className="archive-share-created-v2" role="status"><div className="archive-share-created-heading-v2"><span><ArchiveIcon name="check" size={16} /></span><div><strong>สร้างลิงก์แชร์สำเร็จ</strong><small>คัดลอกเก็บไว้ก่อนปิดหน้านี้</small></div></div><div className="archive-share-copy-v2"><input readOnly value={createdShare.url} onFocus={e=>e.currentTarget.select()} aria-label="ลิงก์แชร์ไฟล์"/><button type="button" onClick={()=>void copyShareLink(createdShare.url)}><ArchiveIcon name="copy" size={14} /> คัดลอกลิงก์</button></div></div>}
              </article>
              <article className="archive-share-list-card-v2">
                <div className="archive-card-title-v2"><div><span className="archive-tool-kicker-v2">LINK MANAGEMENT</span><h3>ลิงก์แชร์ของคุณ</h3><p>สถิติการเปิดหน้า ดูตัวอย่าง และดาวน์โหลด แยกตามลิงก์</p></div><span className="archive-share-total-v2">{shares.length}</span></div>
                <div className="archive-share-summary-v2"><span><i className="is-open"/>เปิดใช้งาน <strong>{activeShareCount}</strong></span><span><i className="is-total"/>ทั้งหมด <strong>{shares.length}</strong></span></div>
                {!loaded?<div className="archive-share-empty-v2"><strong>กำลังโหลดลิงก์…</strong></div>:shares.length? <div className="archive-share-list-v2">
                  {shares.map(item=>{
                    const expired=new Date(item.expires_at).getTime()<=Date.now();
                    const paused=!!item.revoked_at;
                    const active=!paused&&!expired;
                    return <article className="archive-share-item-v2" key={item.id}>
                      <div className="archive-share-item-top-v2"><span className="archive-share-item-icon-v2"><ArchiveIcon name="share" size={16} /></span><span className={"archive-share-status-v2 is-"+(active?"open":expired?"expired":"closed")}>{active?"เปิดใช้งาน":expired?"หมดอายุ":"ปิดชั่วคราว"}</span></div>
                      <strong className="archive-share-item-title-v2">{item.document_name}</strong>
                      <div className="archive-share-metrics-v3">
                        <div><strong>{Number(item.page_view_count||0).toLocaleString("th-TH")}</strong><span>เข้าหน้าลิงก์</span></div>
                        <div><strong>{Number(item.preview_count||0).toLocaleString("th-TH")}</strong><span>เปิดดู/พรีวิว</span></div>
                        <div><strong>{Number(item.download_count||0).toLocaleString("th-TH")}</strong><span>ดาวน์โหลด</span></div>
                      </div>
                      <div className="archive-share-item-meta-v2"><span>หมดอายุ<b>{dateTimeLabel(item.expires_at)}</b></span><span>เข้าถึงล่าสุด<b>{item.last_accessed_at?dateTimeLabel(item.last_accessed_at):"ยังไม่มี"}</b></span><span>รหัสผ่าน<b>{item.password_protected?"ตั้งไว้":"ไม่มี"}</b></span><span>ดาวน์โหลด<b>{item.allow_download?"อนุญาต":"ไม่อนุญาต"}</b></span></div>
                      {item.share_url ? <div className="archive-share-copy-v2 archive-share-saved-url-v3"><input readOnly value={item.share_url} onFocus={e=>e.currentTarget.select()} aria-label={"URL ของ "+item.document_name}/><button type="button" onClick={()=>void copyShareLink(item.share_url!)}>คัดลอก URL</button><button type="button" onClick={()=>window.open(item.share_url!,"_blank","noopener,noreferrer")}>เปิดลิงก์</button></div> : <p className="archive-share-legacy-note-v3">ลิงก์นี้สร้างก่อนระบบบันทึก URL แบบเข้ารหัส จึงเรียก URL เดิมคืนไม่ได้ หากยังมี URL ที่คัดลอกไว้ ให้ใช้ลิงก์เดิมต่อไป</p>}
                      <div className="archive-link-actions-v3">
                        <button className={"archive-share-toggle-v2 "+(active?"":"is-reopen")} type="button" disabled={busy} onClick={()=>void updateShare(item.id,{active:!active,...(expired?{expiresInHours:Number(shareExpiry)}:{})})}>{active?"ปิดลิงก์":"เปิดลิงก์"}</button>
                        <button className="archive-share-toggle-v2 is-reopen" type="button" disabled={busy} onClick={()=>void updateShare(item.id,{expiresInHours:Number(shareExpiry)})}>ต่ออายุตามเวลาที่เลือก</button>
                        <button className="archive-share-toggle-v2 is-reopen" type="button" disabled={busy} onClick={()=>void updateShare(item.id,{allowDownload:!item.allow_download})}>{item.allow_download?"ปิดดาวน์โหลด":"อนุญาตดาวน์โหลด"}</button>
                        {createdShare?.id===item.id&&<button className="archive-share-toggle-v2 is-reopen" type="button" onClick={()=>void copyShareLink(createdShare.url)}><ArchiveIcon name="copy" size={14} /> คัดลอกลิงก์</button>}
                        <button className="archive-share-toggle-v2 is-danger" type="button" disabled={busy} onClick={()=>void deleteShare(item)}>ลบลิงก์ถาวร</button>
                      </div>
                    </article>;
                  })}
                </div>:<div className="archive-share-empty-v2"><span><ArchiveIcon name="share" size={20} /></span><strong>ยังไม่มีลิงก์แชร์</strong><p>เลือกไฟล์จากแบบฟอร์มเพื่อสร้างลิงก์แรก</p></div>}
              </article>
            </div>
          </section>
        )}
        </div>
      </section>
    </main>
  );
}
