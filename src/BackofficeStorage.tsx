import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY } from "./lib/auth-api";
import { Icon as ArchiveIcon, type IconName as ArchiveIconName } from "./icons";

type AdminDocument = {
  id: string; owner_id: string; name: string; original_name?: string; kind: string;
  mime_type: string; size_bytes: number; storage_key: string; sha256: string;
  created_at: string; updated_at: string; deleted_at: string | null;
  purge_at: string | null; folder_name?: string | null;
};
type B2Object = {
  key: string; fileId: string; action: string; sizeBytes: number;
  contentType: string | null; uploadTimestamp: number | null; sha1: string | null;
  matchedDocument: AdminDocument | null;
};
type StorageOverview = {
  measuredAt: string;
  storage: {
    bucketName: string; usedBytes: number; fileVersions: number; versionRecords: number;
    uniqueFileNames: number; hiddenMarkers: number; actionCounts: Record<string, number>;
    freeLimitBytes: number; freeRemainingBytes: number; freeUsagePercent: number; overFreeBytes: number;
  } | null;
  storageError?: string | null;
  database: {
    totals: { total: number; active: number; trashed: number; active_bytes: number; trash_bytes: number; all_bytes: number; average_bytes: number; largest_bytes: number };
    kinds: Array<{ kind: string; files: number; bytes: number }>;
    extensions: Array<{ extension: string; files: number; bytes: number; trashed: number }>;
    folders: Array<{ id: string; name: string; files: number; bytes: number }>;
    largest: AdminDocument[];
    duplicates: Array<{ sha256: string; copies: number; bytes: number; names: string }>;
    deleteQueue: { pending: number; attempts: number; oldest_created_at?: string | null; last_error?: string | null } | null;
  } | null;
  databaseError?: string | null;
};
type Page<T> = { objects?: T[]; documents?: T[]; next?: { startFileName: string; startFileId: string } | null; nextOffset?: number | null };

const bytes = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < 0) return "—";
  const n0 = Number(value);
  if (n0 < 1024) return n0.toLocaleString("th-TH") + " B";
  const units = ["KB", "MB", "GB", "TB"]; let n = n0 / 1024, unit = units[0];
  for (let i = 1; i < units.length && n >= 1024; i++) { n /= 1024; unit = units[i]; }
  return n.toLocaleString("th-TH", { maximumFractionDigits: 1 }) + " " + unit;
};
const date = (value?: string | number | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" });
};
const number = (value?: number | null) => value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : Number(value).toLocaleString("th-TH");
const percent = (value?: number | null) => value === null || value === undefined || !Number.isFinite(Number(value)) ? "—" : Number(value).toLocaleString("th-TH", { maximumFractionDigits: 1 }) + "%";

function Metric({ label, value, detail, icon, tone = "neutral" }: { label: string; value: string; detail: string; icon: ArchiveIconName; tone?: string }) {
  return <article className="bm-metric">
    <div className="bm-metric-top"><span className={"bm-metric-icon " + tone}><ArchiveIcon name={icon} size={19} /></span><span className="bm-metric-label">{label}</span></div>
    <strong className="bm-metric-value">{value}</strong>
    <span className="bm-metric-detail">{detail}</span>
  </article>;
}
function Section({ title, subtitle, action, children, className = "" }: { title: string; subtitle?: string; action?: ReactNode; children: React.ReactNode; className?: string }) {
  return <section className={"bm-panel " + className}>
    <div className="bm-section-head"><div><h3>{title}</h3>{subtitle && <p>{subtitle}</p>}</div>{action}</div>
    {children}
  </section>;
}
function Empty({ children }: { children: React.ReactNode }) {
  return <div className="bm-empty">{children}</div>;
}
function ErrorBox({ title, message }: { title: string; message: string }) {
  return <div className="bm-error" role="alert"><span className="bm-error-icon"><ArchiveIcon name="alert" size={17} /></span><div><strong>{title}</strong><p>{message}</p></div></div>;
}
function BarRow({ label, count, bytesValue, total }: { label: string; count: number; bytesValue: number; total: number }) {
  const pct = total > 0 ? Math.min(100, Math.max(0, bytesValue / total * 100)) : 0;
  return <div className="bm-bar-row">
    <div className="bm-bar-copy"><span>{label}<small>{number(count)} ไฟล์</small></span><strong>{bytes(bytesValue)}</strong></div>
    <div className="bm-track"><span style={{ width: pct + "%" }} /></div>
  </div>;
}

export default function BackofficeStorage() {
  const base = getApiBaseUrl();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [overview, setOverview] = useState<StorageOverview | null>(null);
  const [objects, setObjects] = useState<B2Object[]>([]);
  const [documents, setDocuments] = useState<AdminDocument[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [storageListError, setStorageListError] = useState("");
  const [documentListError, setDocumentListError] = useState("");
  const [overviewError, setOverviewError] = useState("");
  const [documentQuery, setDocumentQuery] = useState("");
  const [objectQuery, setObjectQuery] = useState("");
  const [documentLimit, setDocumentLimit] = useState(10);
  const [objectLimit, setObjectLimit] = useState(10);

  const request = useCallback(async <T,>(path: string): Promise<T> => {
    if (!token) throw new Error("ไม่พบ Session ของเจ้าของระบบ กรุณากลับไปหน้าเว็บและเข้าสู่ระบบใหม่");
    if (!base) throw new Error("ไม่ได้ตั้งค่า URL ของ Documents API");
    const response = await fetch(base + path, { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error([payload.error, payload.detail, "HTTP " + response.status].filter(Boolean).join(" · "));
    return payload as T;
  }, [base, token]);

  const loadAll = useCallback(async (isRefresh = false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setOverviewError(""); setStorageListError(""); setDocumentListError("");
    const [summaryResult, objectsResult, documentsResult] = await Promise.allSettled([
      request<StorageOverview>("/api/admin/storage"),
      request<Page<B2Object>>("/api/admin/storage/objects?limit=200"),
      request<Page<AdminDocument>>("/api/admin/storage/documents?limit=20&offset=0")
    ]);
    if (summaryResult.status === "fulfilled") setOverview(summaryResult.value);
    else setOverviewError(summaryResult.reason instanceof Error ? summaryResult.reason.message : "โหลดภาพรวมไม่สำเร็จ");
    if (objectsResult.status === "fulfilled") setObjects(objectsResult.value.objects || []);
    else { setObjects([]); setStorageListError(objectsResult.reason instanceof Error ? objectsResult.reason.message : "อ่านรายการ B2 ไม่สำเร็จ"); }
    if (documentsResult.status === "fulfilled") setDocuments(documentsResult.value.documents || []);
    else { setDocuments([]); setDocumentListError(documentsResult.reason instanceof Error ? documentsResult.reason.message : "อ่านทะเบียน D1 ไม่สำเร็จ"); }
    setLoading(false); setRefreshing(false);
  }, [request]);

  useEffect(() => { void loadAll(); }, [loadAll]);

  const database = overview?.database;
  const storage = overview?.storage;
  const totals = database?.totals;
  const objectUploads = objects.filter(x => x.action === "upload");
  const objectHides = objects.filter(x => x.action === "hide");
  const filteredDocuments = useMemo(() => {
    const q = documentQuery.trim().toLowerCase();
    return documents.filter(row => !q || [row.name, row.kind, row.folder_name || "", row.mime_type].some(v => v.toLowerCase().includes(q)));
  }, [documents, documentQuery]);
  const filteredObjects = useMemo(() => {
    const q = objectQuery.trim().toLowerCase();
    return objects.filter(row => !q || [row.key, row.action, row.contentType || "", row.matchedDocument?.name || ""].some(v => v.toLowerCase().includes(q)));
  }, [objects, objectQuery]);
  const systemIssue = Boolean(overviewError || overview?.storageError || overview?.databaseError || storageListError || documentListError);
  const usage = storage ? Math.min(100, Math.max(0, storage.freeUsagePercent)) : 0;

  return <div className="bm-admin">
    <style>{`
      .bm-admin{--bm-ink:#202923;--bm-muted:#78847c;--bm-line:#e7ece8;--bm-panel:#fff;--bm-soft:#f6f8f6;--bm-green:#27835c;--bm-green-soft:#eaf5ee;--bm-orange:#d58b43;--bm-red:#b94e42;color:var(--bm-ink);display:grid;gap:18px;font-size:13px}
      .papra-app[data-theme="dark"] .bm-admin{--bm-ink:#e8eee9;--bm-muted:#a2ada5;--bm-line:#344139;--bm-panel:#202923;--bm-soft:#28332c;--bm-green:#72c397;--bm-green-soft:#263d30;--bm-orange:#e2ad70;--bm-red:#ef9387}
      .bm-admin *{box-sizing:border-box}
      .bm-admin button,.bm-admin input,.bm-admin select{font:inherit}
      .bm-admin .bm-hero{display:flex;justify-content:space-between;align-items:flex-end;gap:16px;flex-wrap:wrap;padding:4px 0 2px}
      .bm-admin .bm-kicker{font-size:10px;font-weight:750;letter-spacing:1.2px;color:var(--bm-green);text-transform:uppercase}
      .bm-admin h2{font-size:26px;line-height:1.25;letter-spacing:-.7px;margin:5px 0 4px;font-weight:750}
      .bm-admin .bm-hero p{margin:0;color:var(--bm-muted);font-size:12px}
      .bm-admin .bm-hero-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}
      .bm-admin .bm-updated{font-size:11px;color:var(--bm-muted)}
      .bm-admin .bm-button{border:1px solid var(--bm-line);background:var(--bm-panel);color:var(--bm-ink);border-radius:9px;padding:9px 13px;font-weight:650;font-size:12px;cursor:pointer}
      .bm-admin .bm-button:hover{border-color:#9bbba5;background:var(--bm-soft)}
      .bm-admin .bm-button:disabled{opacity:.55;cursor:wait}
      .bm-admin .bm-status{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--bm-line);background:var(--bm-panel);border-radius:99px;padding:6px 10px;font-size:11px;font-weight:650}
      .bm-admin .bm-dot{width:7px;height:7px;border-radius:50%;background:var(--bm-green)}
      .bm-admin .bm-status.warn .bm-dot{background:var(--bm-orange)}
      .bm-admin .bm-metrics{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
      .bm-admin .bm-metric,.bm-admin .bm-panel{background:var(--bm-panel);border:1px solid var(--bm-line);border-radius:13px;min-width:0}
      .bm-admin .bm-metric{padding:15px 16px;min-height:116px;display:flex;flex-direction:column;gap:7px}
      .bm-admin .bm-metric-top{display:flex;align-items:center;gap:9px}
      .bm-admin .bm-metric-icon{width:28px;height:28px;border-radius:8px;background:var(--bm-green-soft);color:var(--bm-green);display:grid;place-items:center;font-size:14px;font-weight:800}
      .bm-admin .bm-metric-icon.orange{background:#fbf1e6;color:#b87935}.bm-admin .bm-metric-icon.gray{background:var(--bm-soft);color:var(--bm-muted)}.bm-admin .bm-metric-icon.red{background:#faeeec;color:var(--bm-red)}
      .bm-admin .bm-metric-label{font-size:11px;color:var(--bm-muted);font-weight:650}
      .bm-admin .bm-metric-value{font-size:24px;line-height:1.2;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
      .bm-admin .bm-metric-detail{font-size:10px;color:var(--bm-muted)}
      .bm-admin .bm-panel{padding:17px}
      .bm-admin .bm-section-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:15px}
      .bm-admin .bm-section-head h3{margin:0;font-size:14px;font-weight:750;letter-spacing:-.15px}
      .bm-admin .bm-section-head p{margin:4px 0 0;font-size:11px;color:var(--bm-muted)}
      .bm-admin .bm-grid-main{display:grid;grid-template-columns:minmax(0,1.25fr) minmax(260px,.75fr);gap:14px}
      .bm-admin .bm-storage-total{font-size:25px;font-weight:750;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
      .bm-admin .bm-storage-meta{font-size:11px;color:var(--bm-muted);margin-top:4px}
      .bm-admin .bm-progress{height:11px;background:var(--bm-soft);border-radius:99px;overflow:hidden;margin:15px 0 9px}
      .bm-admin .bm-progress span{height:100%;display:block;border-radius:99px;background:#559b70}
      .bm-admin .bm-progress-labels{display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;color:var(--bm-muted);font-size:10px}
      .bm-admin .bm-note{margin:12px 0 0;padding:9px 10px;border-radius:8px;background:var(--bm-soft);color:var(--bm-muted);font-size:10px;line-height:1.6}
      .bm-admin .bm-breakdown{display:grid;gap:11px}
      .bm-admin .bm-bar-row{padding:0 0 10px;border-bottom:1px solid var(--bm-line)}
      .bm-admin .bm-bar-row:last-child{padding-bottom:0;border-bottom:0}
      .bm-admin .bm-bar-copy{display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:11px}
      .bm-admin .bm-bar-copy span{display:flex;align-items:center;gap:8px;font-weight:650;min-width:0}
      .bm-admin .bm-bar-copy small{font-size:10px;color:var(--bm-muted);font-weight:400;white-space:nowrap}
      .bm-admin .bm-bar-copy strong{font-size:11px;white-space:nowrap;font-variant-numeric:tabular-nums}
      .bm-admin .bm-track{height:6px;background:var(--bm-soft);border-radius:99px;overflow:hidden;margin-top:7px}
      .bm-admin .bm-track span{height:100%;display:block;background:#78a98a;border-radius:99px}
      .bm-admin .bm-two-col{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
      .bm-admin .bm-table-wrap{overflow-x:auto}
      .bm-admin table{width:100%;border-collapse:collapse;min-width:540px;font-size:11px}
      .bm-admin th{text-align:left;color:var(--bm-muted);font-size:10px;font-weight:700;background:var(--bm-soft);white-space:nowrap}
      .bm-admin th,.bm-admin td{padding:10px 9px;border-bottom:1px solid var(--bm-line);vertical-align:middle}
      .bm-admin tbody tr:last-child td{border-bottom:0}
      .bm-admin tbody tr:hover{background:var(--bm-soft)}
      .bm-admin .bm-file-name{font-weight:700;max-width:300px;overflow-wrap:anywhere}
      .bm-admin .bm-subline{display:block;color:var(--bm-muted);font-size:10px;font-weight:400;margin-top:3px}
      .bm-admin .bm-mono{font-family:ui-monospace,SFMono-Regular,Consolas,monospace;font-size:10px;overflow-wrap:anywhere}
      .bm-admin .bm-pill{display:inline-flex;border-radius:99px;padding:4px 7px;background:var(--bm-soft);color:var(--bm-muted);font-size:10px;white-space:nowrap}
      .bm-admin .bm-pill.good{background:var(--bm-green-soft);color:var(--bm-green)}
      .bm-admin .bm-toolbar{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
      .bm-admin .bm-search{width:min(100%,250px);border:1px solid var(--bm-line);background:var(--bm-panel);color:var(--bm-ink);border-radius:8px;padding:8px 10px;outline:none;font-size:11px}
      .bm-admin .bm-search:focus{border-color:#83ae91;box-shadow:0 0 0 3px #6fa78120}
      .bm-admin .bm-select{border:1px solid var(--bm-line);background:var(--bm-panel);color:var(--bm-ink);border-radius:8px;padding:8px;font-size:11px}
      .bm-admin .bm-empty{padding:20px 12px;text-align:center;color:var(--bm-muted);font-size:11px;background:var(--bm-soft);border-radius:9px}
      .bm-admin .bm-error{display:flex;align-items:flex-start;gap:10px;padding:12px;border:1px solid #e7c7c0;background:#fff8f6;color:#803f35;border-radius:10px}
      .bm-admin .bm-error-icon{width:22px;height:22px;flex:0 0 22px;border-radius:50%;display:grid;place-items:center;background:#f4dfda;font-weight:800}
      .bm-admin .bm-error strong{font-size:12px}.bm-admin .bm-error p{margin:3px 0 0;font-size:11px;overflow-wrap:anywhere}
      .bm-admin .bm-insight-list{display:grid;gap:0}
      .bm-admin .bm-insight{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--bm-line);font-size:11px}
      .bm-admin .bm-insight:last-child{border-bottom:0;padding-bottom:0}
      .bm-admin .bm-insight span{color:var(--bm-muted)}
      .bm-admin .bm-footer{border-top:1px solid var(--bm-line);padding-top:12px;color:var(--bm-muted);font-size:10px;line-height:1.6}
      .bm-admin .bm-loading{padding:15px;border:1px dashed var(--bm-line);border-radius:10px;color:var(--bm-muted);font-size:12px}
      @media(max-width:760px){.bm-admin .bm-metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.bm-admin .bm-grid-main{grid-template-columns:1fr}.bm-admin .bm-two-col{grid-template-columns:1fr}.bm-admin .bm-panel{padding:14px}.bm-admin h2{font-size:23px}}
      @media(max-width:420px){.bm-admin .bm-metric{padding:12px;min-height:108px}.bm-admin .bm-metric-value{font-size:21px}.bm-admin .bm-hero-actions{width:100%;justify-content:space-between}}
    `}</style>

    <header className="bm-hero">
      <div>
        <div className="bm-kicker">Backupmilky / Owner dashboard</div>
        <h2>ภาพรวมระบบ</h2>
        <p>สถานะพื้นที่จัดเก็บ ทะเบียนไฟล์ และการทำงานของระบบ</p>
      </div>
      <div className="bm-hero-actions">
        <span className={"bm-status " + (systemIssue ? "warn" : "")}><i className="bm-dot" />{loading ? "กำลังตรวจสอบระบบ" : systemIssue ? "มีบางบริการต้องตรวจสอบ" : "เชื่อมต่อข้อมูลแล้ว"}</span>
        <span className="bm-updated">อัปเดต {date(overview?.measuredAt)}</span>
        <button className="bm-button" onClick={() => void loadAll(true)} disabled={loading || refreshing}>{refreshing ? "กำลังอัปเดต…" : <><ArchiveIcon name="refresh" size={15} /> รีเฟรช</>}</button>
      </div>
    </header>

    {overviewError && <ErrorBox title="โหลดภาพรวมไม่สำเร็จ" message={overviewError} />}
    {overview?.storageError && <ErrorBox title="Backblaze B2 อ่านข้อมูลพื้นที่ไม่ได้" message={overview.storageError} />}
    {overview?.databaseError && <ErrorBox title="Cloudflare D1 อ่านข้อมูลไม่ได้" message={overview.databaseError} />}
    {loading && !overview && <div className="bm-loading">กำลังอ่านข้อมูลจริงจาก Backblaze B2 และ Cloudflare D1…</div>}

    <div className="bm-metrics">
      <Metric label="พื้นที่ใช้ใน B2" value={storage ? bytes(storage.usedBytes) : "—"} detail={storage?.bucketName || "ยังไม่มีข้อมูลจาก B2"} icon="database" />
      <Metric label="B2 · File versions" value={storage ? number(storage.fileVersions) : "—"} detail={storage ? number(storage.uniqueFileNames) + " ชื่อ Object ไม่ซ้ำ" : "ยังไม่มีข้อมูลจาก B2"} icon="files" tone="orange" />
      <Metric label="ไฟล์ที่ใช้งานใน D1" value={database ? number(totals?.active) : "—"} detail={database ? bytes(totals?.active_bytes) + " ขนาดรวม" : "ยังไม่มีข้อมูลจาก D1"} icon="files" />
      <Metric label="ไฟล์ในถังขยะ" value={database ? number(totals?.trashed) : "—"} detail={database ? bytes(totals?.trash_bytes) + " ขนาดที่รอจัดการ" : "ยังไม่มีข้อมูลจาก D1"} icon="trash" tone="gray" />
    </div>

    <div className="bm-grid-main">
      <Section title="พื้นที่จัดเก็บ Backblaze B2" subtitle={"Bucket: " + (storage?.bucketName || "—")}>
        {storage ? <>
          <div className="bm-storage-total">{bytes(storage.usedBytes)}</div>
          <div className="bm-storage-meta">พื้นที่ใช้งานจาก Object versions ที่อ่านได้</div>
          <div className="bm-progress"><span style={{ width: usage + "%" }} /></div>
          <div className="bm-progress-labels"><span>ใช้ไป {percent(storage.freeUsagePercent)}</span><span>เพดานอ้างอิง {bytes(storage.freeLimitBytes)}</span></div>
          <div className="bm-note">เพดาน {bytes(storage.freeLimitBytes)} เป็นค่าอ้างอิงที่ตั้งไว้ใน Dashboard ไม่ใช่การยืนยันโควตาจริงจาก Backblaze</div>
        </> : <Empty>{overview?.storageError ? "ไม่สามารถอ่านข้อมูลพื้นที่จัดเก็บได้" : "ยังไม่มีข้อมูลพื้นที่จัดเก็บ"}</Empty>}
      </Section>
      <Section title="สรุปทะเบียน D1" subtitle="ตัวเลขจาก metadata ในฐานข้อมูล">
        {database ? <div className="bm-insight-list">
          <div className="bm-insight"><span>ระเบียนไฟล์ทั้งหมด</span><strong>{number(totals?.total)}</strong></div>
          <div className="bm-insight"><span>ไฟล์ที่ใช้งาน</span><strong>{number(totals?.active)}</strong></div>
          <div className="bm-insight"><span>ไฟล์ในถังขยะ</span><strong>{number(totals?.trashed)}</strong></div>
          <div className="bm-insight"><span>ขนาดเฉลี่ยต่อไฟล์</span><strong>{bytes(totals?.average_bytes)}</strong></div>
          <div className="bm-insight"><span>ไฟล์ที่ใหญ่ที่สุด</span><strong>{bytes(totals?.largest_bytes)}</strong></div>
          <div className="bm-insight"><span>จำนวนโฟลเดอร์</span><strong>{number(database.folders.length)}</strong></div>
        </div> : <Empty>{overview?.databaseError ? "ไม่สามารถอ่านทะเบียน D1 ได้" : "ยังไม่มีข้อมูลทะเบียน"}</Empty>}
      </Section>
    </div>

    <div className="bm-two-col">
      <Section title="ชนิดไฟล์" subtitle="สัดส่วนตามประเภทไฟล์ปัจจุบัน">
        {database?.kinds.length ? <div className="bm-breakdown">{database.kinds.map(row => <BarRow key={row.kind} label={row.kind} count={row.files} bytesValue={row.bytes} total={totals?.active_bytes || 0} />)}</div> : <Empty>{database ? "ยังไม่มีไฟล์ในทะเบียน" : "ข้อมูล D1 ยังไม่พร้อม"}</Empty>}
      </Section>
      <Section title="นามสกุลไฟล์" subtitle="แสดง 10 นามสกุลแรก เรียงตามข้อมูลที่ API ส่งมา">
        {database?.extensions.length ? <div className="bm-breakdown">{database.extensions.slice(0, 10).map(row => <BarRow key={row.extension} label={"." + row.extension} count={row.files} bytesValue={row.bytes} total={totals?.all_bytes || 0} />)}</div> : <Empty>{database ? "ยังไม่มีข้อมูลนามสกุลไฟล์" : "ข้อมูล D1 ยังไม่พร้อม"}</Empty>}
      </Section>
    </div>

    <div className="bm-two-col">
      <Section title="โฟลเดอร์" subtitle="จำนวนไฟล์และพื้นที่ที่ใช้ในแต่ละโฟลเดอร์">
        {database?.folders.length ? <div className="bm-breakdown">{database.folders.map(row => <BarRow key={row.id} label={row.name} count={row.files} bytesValue={row.bytes} total={totals?.active_bytes || 0} />)}</div> : <Empty>{database ? "ยังไม่มีโฟลเดอร์" : "ข้อมูล D1 ยังไม่พร้อม"}</Empty>}
      </Section>
      <Section title="ไฟล์ที่ใช้พื้นที่มากที่สุด" subtitle="10 อันดับแรกจากผลวิเคราะห์ D1 (สูงสุด 50 รายการ)">
        {database?.largest.length ? <div className="bm-table-wrap"><table><thead><tr><th>ชื่อไฟล์</th><th>โฟลเดอร์</th><th>ขนาด</th></tr></thead><tbody>{database.largest.slice(0, 10).map(row => <tr key={row.id}><td><span className="bm-file-name">{row.name}</span><span className="bm-subline">{row.kind}</span></td><td>{row.folder_name || "ไม่อยู่ในโฟลเดอร์"}</td><td><strong>{bytes(row.size_bytes)}</strong></td></tr>)}</tbody></table></div> : <Empty>{database ? "ไม่มีไฟล์ในทะเบียน" : "ข้อมูล D1 ยังไม่พร้อม"}</Empty>}
      </Section>
    </div>

    <div className="bm-two-col">
      <Section title="ไฟล์ซ้ำจาก SHA-256" subtitle="ตรวจจาก hash ของไฟล์ปัจจุบัน · ไม่มีการลบอัตโนมัติ">
        {database?.duplicates.length ? <div className="bm-insight-list">{database.duplicates.slice(0, 10).map(row => <div className="bm-insight" key={row.sha256}><div><strong>{number(row.copies)} สำเนา · {bytes(row.bytes)}</strong><span className="bm-subline">{row.names}</span></div><span className="bm-pill">ซ้ำ</span></div>)}</div> : <Empty>{database ? "ไม่พบไฟล์ซ้ำ" : "ข้อมูล D1 ยังไม่พร้อม"}</Empty>}
      </Section>
      <Section title="คิวลบถาวร" subtitle="สถานะรายการที่รอระบบลบออกจากพื้นที่จัดเก็บ">
        {database?.deleteQueue ? <div className="bm-insight-list">
          <div className="bm-insight"><span>รอประมวลผล</span><strong>{number(database.deleteQueue.pending)}</strong></div>
          <div className="bm-insight"><span>จำนวนครั้งที่พยายาม</span><strong>{number(database.deleteQueue.attempts)}</strong></div>
          <div className="bm-insight"><span>รายการเก่าสุด</span><strong>{date(database.deleteQueue.oldest_created_at)}</strong></div>
          {database.deleteQueue.last_error && <div className="bm-error"><span className="bm-error-icon"><ArchiveIcon name="alert" size={17} /></span><div><strong>ข้อผิดพลาดล่าสุด</strong><p>{database.deleteQueue.last_error}</p></div></div>}
        </div> : <Empty>{database ? "ฐานข้อมูลนี้ไม่มีตารางคิวลบถาวร จึงไม่มีตัวเลขให้รายงาน" : "ข้อมูล D1 ยังไม่พร้อม"}</Empty>}
      </Section>
    </div>

    <Section title="ทะเบียนไฟล์ล่าสุด · D1" subtitle={"แสดง " + number(filteredDocuments.length) + " จาก " + number(documents.length) + " รายการที่โหลดมา"} action={<div className="bm-toolbar"><input className="bm-search" value={documentQuery} onChange={e => setDocumentQuery(e.target.value)} placeholder="ค้นชื่อไฟล์ / ชนิด / โฟลเดอร์" aria-label="ค้นหาไฟล์ในทะเบียน" /><select className="bm-select" value={documentLimit} onChange={e => setDocumentLimit(Number(e.target.value))} aria-label="จำนวนรายการ"><option value={10}>10 รายการ</option><option value={20}>20 รายการ</option></select></div>}>
      {documentListError ? <ErrorBox title="อ่านทะเบียนไฟล์ D1 ไม่สำเร็จ" message={documentListError} /> : filteredDocuments.length ? <div className="bm-table-wrap"><table><thead><tr><th>ไฟล์</th><th>ประเภท</th><th>ขนาด</th><th>สถานะ</th><th>แก้ไขล่าสุด</th></tr></thead><tbody>{filteredDocuments.slice(0, documentLimit).map(row => <tr key={row.id}><td><span className="bm-file-name">{row.name}</span><span className="bm-subline">{row.folder_name || "ไม่มีโฟลเดอร์"}</span></td><td>{row.kind}</td><td>{bytes(row.size_bytes)}</td><td><span className={"bm-pill " + (row.deleted_at ? "" : "good")}>{row.deleted_at ? "ถังขยะ" : "ใช้งาน"}</span></td><td>{date(row.updated_at)}</td></tr>)}</tbody></table></div> : <Empty>{documents.length ? "ไม่พบไฟล์ที่ตรงกับคำค้น" : "ไม่พบระเบียนไฟล์ใน D1"}</Empty>}
    </Section>

    <Section title="รายการ Object · Backblaze B2" subtitle={"แสดง " + number(filteredObjects.length) + " จาก " + number(objects.length) + " รายการในชุดข้อมูลที่โหลด (สูงสุด 200)"} action={<div className="bm-toolbar"><input className="bm-search" value={objectQuery} onChange={e => setObjectQuery(e.target.value)} placeholder="ค้น B2 key / action / ชื่อไฟล์" aria-label="ค้นหา Object ใน B2" /><select className="bm-select" value={objectLimit} onChange={e => setObjectLimit(Number(e.target.value))} aria-label="จำนวน Object"><option value={10}>10 รายการ</option><option value={20}>20 รายการ</option><option value={50}>50 รายการ</option></select></div>}>
      {storageListError ? <ErrorBox title="อ่านรายการ Object จาก B2 ไม่สำเร็จ" message={storageListError} /> : filteredObjects.length ? <>
        <div className="bm-table-wrap"><table><thead><tr><th>B2 Key</th><th>Action</th><th>ขนาด</th><th>D1 เชื่อมโยง</th><th>อัปโหลด</th></tr></thead><tbody>{filteredObjects.slice(0, objectLimit).map((row, i) => <tr key={row.fileId || row.key + ":" + i}><td><span className="bm-mono">{row.key}</span></td><td><span className={"bm-pill " + (row.action === "upload" ? "good" : "")}>{row.action}</span></td><td>{bytes(row.sizeBytes)}</td><td>{row.matchedDocument ? row.matchedDocument.name : <span className="bm-subline">ไม่พบ D1 reference</span>}</td><td>{row.uploadTimestamp ? date(row.uploadTimestamp) : "—"}</td></tr>)}</tbody></table></div>
        <div className="bm-note">รายการนี้เป็นเพียงชุด Object ที่ API ส่งมาในหน้าแรก ไม่ใช่จำนวน Object ทั้ง bucket · Upload ในชุดนี้ {number(objectUploads.length)} · Hide markers {number(objectHides.length)} · Version records ทั้ง bucket {number(storage?.versionRecords)}</div>
      </> : <Empty>{objects.length ? "ไม่พบ Object ที่ตรงกับคำค้น" : "ไม่พบ Object ในรายการนี้"}</Empty>}
    </Section>

    <footer className="bm-footer">ข้อมูล B2 คือ Object versions ที่อ่านได้จาก Backblaze · ข้อมูล D1 คือทะเบียน metadata ไม่ใช่ขนาดไฟล์ฐานข้อมูล · หน้านี้เป็นแบบอ่านอย่างเดียว ไม่มีการลบ แก้ไข หรือย้ายไฟล์</footer>
  </div>;
}
