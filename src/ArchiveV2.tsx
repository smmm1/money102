import { Fragment, Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent } from "react";

const ArchiveAI = lazy(() => import("./ArchiveAI"));
const ArchiveIntelligence = lazy(() => import("./ArchiveIntelligence"));
import { useDocuments } from "./hooks/useDocuments";
import { formatDocumentSize, type DocumentRecord } from "./lib/document-api";
import { Icon, kindIconName, type IconName } from "./icons";
import PreviewPane, { canPreview, downloadBlob } from "./PreviewPane";
import CardThumb from "./CardThumb";
import BrandMark from "./BrandMark";

// Cross-fades a value when it changes: the key remounts the span and replays the fade.
function FadeValue({ value }: { value: string }) {
  return <span key={value} className="v2-fade-val">{value}</span>;
}
import { useSlideIndicator } from "./hooks/useSlideIndicator";
const BackofficeStorage = lazy(() => import("./BackofficeStorage"));
const RouteInventory = lazy(() => import("./RouteInventory"));

type ToolId = "assistant" | "download" | "extract" | "compare" | "map" | "activity" | "inbound" | "share";
const TOOL_TABS: { id: ToolId; label: string; group: "assistant" | "intelligence" }[] = [
  { id: "assistant", label: "ถามเอกสาร", group: "assistant" },
  { id: "download", label: "ดาวน์โหลด", group: "assistant" },
  { id: "extract", label: "สกัดข้อมูล", group: "assistant" },
  { id: "compare", label: "เปรียบเทียบ", group: "assistant" },
  { id: "map", label: "เชื่อมโยง", group: "assistant" },
  { id: "activity", label: "กิจกรรม", group: "intelligence" },
  { id: "inbound", label: "รับไฟล์", group: "intelligence" },
  { id: "share", label: "แชร์ไฟล์", group: "intelligence" },
];
const INTEL_LABEL: Record<string, "กิจกรรม" | "รับไฟล์" | "แชร์ไฟล์"> = { activity: "กิจกรรม", inbound: "รับไฟล์", share: "แชร์ไฟล์" };
const INTEL_ID: Record<string, ToolId> = { "กิจกรรม": "activity", "รับไฟล์": "inbound", "แชร์ไฟล์": "share" };

const KindIcon = ({ kind }: { kind: string }) => <Icon name={kindIconName(kind)} size={14} />;

type StorageTab = "overview" | "admin" | "routes";
type View = "all" | "recent" | "starred" | "trash" | "folder" | "folders" | "storage" | "assistant" | "intelligence";
const FOLDER_COLORS = ["#0f6b6b", "#2f6fb0", "#7a5bb5", "#c2662d", "#b5485b", "#5b6675"];
type Kind = "PDF" | "Excel" | "Word" | "รูปภาพ" | "อื่นๆ";

const KIND_LABEL: Record<Kind, string> = { PDF: "PDF", Excel: "ตาราง", Word: "เอกสาร", รูปภาพ: "รูปภาพ", อื่นๆ: "อื่นๆ" };
const KINDS: Kind[] = ["PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"];

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });

export default function ArchiveV2({ apiBase, token, email, onLogout }: { apiBase: string; token: string; email: string; onLogout: () => void }) {
  const docs = useDocuments(apiBase, token);
  const openBackoffice = typeof window !== "undefined" && (window.location.pathname.replace(/\/+$/, "") === "/backoffice" || new URLSearchParams(window.location.search).get("view") === "backoffice");
  const [view, setView] = useState<View>(openBackoffice ? "storage" : "all");
  const [storageTab, setStorageTab] = useState<StorageTab>(openBackoffice ? "admin" : "overview");
  const storageSlide = useSlideIndicator(storageTab);
  const [toolTab, setToolTab] = useState<ToolId>("assistant");
  const toolGroup = TOOL_TABS.find((t) => t.id === toolTab)?.group;
  const activeTool: ToolId = view === "assistant"
    ? (toolGroup === "assistant" ? toolTab : "assistant")
    : (toolGroup === "intelligence" ? toolTab : "activity");
  const toolSlide = useSlideIndicator(activeTool);
  const [folderId, setFolderId] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "name" | "size">("new");
  const [mode, setMode] = useState<"list" | "grid">("grid");
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<null | { id?: string; name: string; color: string }>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notices, setNotices] = useState<{ id: number; text: string }[]>([]);
  const notifyId = useRef(0);
  const setNotice = (text: string | null) => setNotices((cur) => text ? [...cur.slice(-2), { id: ++notifyId.current, text }] : []);
  useEffect(() => {
    if (notices.length === 0) return;
    const timer = window.setTimeout(() => setNotices((cur) => cur.slice(1)), 4200);
    return () => window.clearTimeout(timer);
  }, [notices]);
  const [accountOpen, setAccountOpen] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const previewApi = useMemo(() => ({ openContentBlob: docs.openContentBlob, openContentStream: docs.openContentStream }), [docs.openContentBlob, docs.openContentStream]);

  const base = view === "trash" ? docs.trash : docs.active;

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    let items = base.filter((d) => {
      if (view === "starred" && !d.pinned) return false;
      if (view === "folder" && d.folderId !== folderId) return false;
      if (kind && d.kind !== kind) return false;
      if (q && !d.name.toLowerCase().includes(q)) return false;
      return true;
    });
    if (view === "recent") items = [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 30);
    if (sort === "name") items = [...items].sort((a, b) => a.name.localeCompare(b.name, "th"));
    else if (sort === "size") items = [...items].sort((a, b) => b.size - a.size);
    else items = [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    return items;
  }, [base, view, folderId, kind, query, sort]);

  const selected = (view === "trash" ? docs.trash : docs.active).find((d) => d.id === selectedId) ?? null;
  const count = (fn: (d: DocumentRecord) => boolean) => docs.active.filter(fn).length;
  const heading = view === "storage" ? "พื้นที่จัดเก็บ" : view === "folders" ? "โฟลเดอร์" : view === "trash" ? "ถังขยะ" : view === "recent" ? "เพิ่มล่าสุด" : view === "starred" ? "ปักหมุด" : view === "folder" ? (docs.folders.find((f) => f.id === folderId)?.name ?? "โฟลเดอร์") : kind ? KIND_LABEL[kind] : "ไฟล์ทั้งหมด";

  function tiltCard(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType !== "mouse" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const card = (e.target as HTMLElement).closest<HTMLElement>(".v2-card");
    if (!card) return;
    const r = card.getBoundingClientRect();
    const x = (e.clientX - r.left) / r.width - 0.5;
    const y = (e.clientY - r.top) / r.height - 0.5;
    card.style.transform = `perspective(800px) rotateX(${(-y * 6).toFixed(2)}deg) rotateY(${(x * 6).toFixed(2)}deg) translateY(-2px)`;
  }
  function untiltCard(e: ReactPointerEvent<HTMLDivElement>) {
    e.currentTarget.querySelectorAll<HTMLElement>(".v2-card").forEach((el) => { el.style.transform = ""; });
  }

  function go(next: View, extra?: { folder?: string | null; kind?: Kind | null }) {
    setView(next);
    setFolderId(extra?.folder ?? null);
    setKind(extra?.kind ?? null);
    setSelectedId(null);
  }

  async function act(label: string, fn: () => Promise<unknown>) {
    try {
      await fn();
      setNotice(label);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "ทำรายการไม่สำเร็จ");
    }
  }

  function openDoc(doc: DocumentRecord) {
    setPreviewId(doc.id);
  }

  // Right-click menu and details dialog for a file.
  const [ctxMenu, setCtxMenu] = useState<{ doc: DocumentRecord; x: number; y: number; moving: boolean } | null>(null);
  const [detailDoc, setDetailDoc] = useState<DocumentRecord | null>(null);
  useEffect(() => {
    if (!ctxMenu) return;
    const close = () => setCtxMenu(null);
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [ctxMenu]);

  function onContextMenuFiles(e: React.MouseEvent<HTMLElement>) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-doc-id]");
    if (!el) return;
    const doc = base.find((d) => d.id === el.dataset.docId);
    if (!doc) return;
    e.preventDefault();
    const x = Math.min(e.clientX, window.innerWidth - 220);
    const y = Math.min(e.clientY, window.innerHeight - 280);
    setCtxMenu({ doc, x, y, moving: false });
  }

  const fileMenuEl = ctxMenu && (
    <div className="v2-ctx" role="menu" style={{ left: ctxMenu.x, top: ctxMenu.y }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <div className="v2-ctx-name" title={ctxMenu.doc.name}>{ctxMenu.doc.name}</div>
      {view === "trash" ? (
        <>
          <button type="button" role="menuitem" onClick={() => { setCtxMenu(null); void act("กู้คืนแล้ว", () => docs.restore(ctxMenu.doc.id)); }}>กู้คืน</button>
          <button type="button" role="menuitem" className="is-danger" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); if (window.confirm("ลบถาวร? ไม่สามารถกู้คืนได้")) void act("ลบถาวรแล้ว", () => docs.deletePermanently(d.id)); }}>ลบถาวร</button>
        </>
      ) : (
        <>
          <button type="button" role="menuitem" disabled={!canPreview(ctxMenu.doc.name)} onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); openDoc(d); }}>เปิด</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void downloadDoc(d); }}>ดาวน์โหลด</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); rename(d); }}>เปลี่ยนชื่อ</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void act(d.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว", () => docs.setPinned(d.id, !d.pinned)); }}>{ctxMenu.doc.pinned ? "เลิกปักหมุด" : "ปักหมุด"}</button>
          <button type="button" role="menuitem" aria-expanded={ctxMenu.moving} onClick={() => setCtxMenu({ ...ctxMenu, moving: !ctxMenu.moving })}>ย้ายไปโฟลเดอร์</button>
          {ctxMenu.moving && (
            <div className="v2-ctx-sub" role="group" aria-label="เลือกโฟลเดอร์">
              {[{ id: null as string | null, name: "ไฟล์ทั้งหมด" }, ...docs.folders.map((f) => ({ id: f.id as string | null, name: f.name }))].map((f) => (
                <button type="button" role="menuitem" key={f.id ?? "root"} className={ctxMenu.doc.folderId === f.id ? "is-current" : ""} onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void act("ย้ายไฟล์แล้ว", () => docs.moveToFolder(d.id, f.id)); }}>{f.name}</button>
              ))}
            </div>
          )}
          <button type="button" role="menuitem" className="is-danger" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); if (window.confirm("ย้ายไฟล์นี้ไปถังขยะ?")) void act("ย้ายไปถังขยะแล้ว", () => docs.moveToTrash(d.id)); }}>ลบ</button>
        </>
      )}
      <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); setDetailDoc(d); }}>รายละเอียด</button>
    </div>
  );

  const detailEl = detailDoc && (() => {
    const d = docs.active.find((x) => x.id === detailDoc.id) ?? docs.trash.find((x) => x.id === detailDoc.id) ?? detailDoc;
    const folder = d.folderId ? docs.folders.find((f) => f.id === d.folderId)?.name ?? "โฟลเดอร์" : "ไฟล์ทั้งหมด";
    return (
      <div className="v2-dialog-backdrop" onClick={() => setDetailDoc(null)}>
        <div className="v2-dialog v2-details" role="dialog" aria-modal="true" aria-label={"รายละเอียด " + d.name} onClick={(e) => e.stopPropagation()}>
          <div className={"v2-preview k-" + d.kind}><KindIcon kind={d.kind} /><small>{KIND_LABEL[d.kind as Kind] ?? d.kind}</small></div>
          <h2 className="v2-details-name">{d.name}</h2>
          <dl className="v2-details-list">
            <dt>ประเภท</dt><dd>{KIND_LABEL[d.kind as Kind] ?? d.kind}</dd>
            <dt>ขนาด</dt><dd>{formatDocumentSize(d.size)}</dd>
            <dt>โฟลเดอร์</dt><dd>{folder}</dd>
            <dt>ชนิดไฟล์</dt><dd>{d.mimeType || "—"}</dd>
            <dt>สร้างเมื่อ</dt><dd>{dateLabel(d.createdAt)}</dd>
            <dt>แก้ไขล่าสุด</dt><dd>{dateLabel(d.updatedAt)}</dd>
            <dt>ปักหมุด</dt><dd>{d.pinned ? "ใช่" : "ไม่"}</dd>
            <dt>Checksum</dt><dd className="v2-details-hash">{d.sha256 || "—"}</dd>
          </dl>
          <div className="v2-dialog-actions">
            <button type="button" className="v2-btn" onClick={() => setDetailDoc(null)}>ปิด</button>
          </div>
        </div>
      </div>
    );
  })();

  async function downloadDoc(doc: DocumentRecord) {
    try {
      downloadBlob(await docs.openContentBlob(doc.id), doc.name);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "ดาวน์โหลดไม่สำเร็จ");
    }
  }

  const previewDoc = previewId ? docs.active.find((d) => d.id === previewId) ?? null : null;

  async function onPick(files: FileList | null) {
    if (!files) return;
    const target = view === "folder" ? folderId : null;
    for (const file of Array.from(files)) await act("อัปโหลดแล้ว " + file.name, () => docs.upload(file, undefined, undefined, target));
    if (fileInput.current) fileInput.current.value = "";
  }

  // Drag and drop: any file row or card can be dropped on a folder (or on "ไฟล์ทั้งหมด" to unfile it).
  function dragStartDoc(id: string) {
    return (e: React.DragEvent) => {
      e.dataTransfer.setData("text/plain", id);
      e.dataTransfer.effectAllowed = "move";
      setDragId(id);
    };
  }
  function dragOver(key: string) {
    return (e: React.DragEvent) => {
      if (!dragId) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (dropKey !== key) setDropKey(key);
    };
  }
  function dropMove(target: string | null) {
    return (e: React.DragEvent) => {
      e.preventDefault();
      const id = e.dataTransfer.getData("text/plain") || dragId;
      setDropKey(null);
      setDragId(null);
      if (!id) return;
      const doc = docs.active.find((d) => d.id === id);
      if (!doc || (doc.folderId ?? null) === target) return;
      void act("ย้ายไฟล์แล้ว", () => docs.moveToFolder(id, target));
    };
  }
  function newFolder() {
    setFolderDialog({ name: "", color: FOLDER_COLORS[0] });
  }
  function editFolder(f: { id: string; name: string; color: string }) {
    setFolderDialog({ id: f.id, name: f.name, color: f.color });
  }
  async function saveFolder() {
    if (!folderDialog) return;
    const name = folderDialog.name.trim();
    if (!name) return;
    const dialog = folderDialog;
    setFolderDialog(null);
    if (dialog.id) await act("บันทึกโฟลเดอร์แล้ว", () => docs.updateFolder(dialog.id!, { name, color: dialog.color }));
    else await act("สร้างโฟลเดอร์แล้ว", () => docs.createFolder({ name, color: dialog.color, icon: "folder" }));
  }
  async function removeFolder(f: { id: string; name: string }) {
    if (!window.confirm(`ลบโฟลเดอร์ "${f.name}"? ไฟล์ข้างในจะไม่ถูกลบ แต่จะกลับไปอยู่ในไฟล์ทั้งหมด`)) return;
    await act("ลบโฟลเดอร์แล้ว", () => docs.deleteFolder(f.id));
  }

  // Rename opens a dialog. The dialog closes only after the server has saved the new name,
  // and the list then shows the name the server returned.
  const [renameTarget, setRenameTarget] = useState<{ doc: DocumentRecord; value: string; error: string | null; busy: boolean } | null>(null);
  function rename(doc: DocumentRecord) {
    setRenameTarget({ doc, value: doc.name, error: null, busy: false });
  }
  async function saveRename() {
    if (!renameTarget) return;
    const name = renameTarget.value.trim();
    if (!name) { setRenameTarget({ ...renameTarget, error: "กรุณาใส่ชื่อไฟล์" }); return; }
    if (name === renameTarget.doc.name) { setRenameTarget(null); return; }
    setRenameTarget({ ...renameTarget, busy: true, error: null });
    try {
      await docs.rename(renameTarget.doc.id, name);
      setRenameTarget(null);
      setNotice("เปลี่ยนชื่อแล้ว");
    } catch (cause) {
      setRenameTarget((cur) => cur && { ...cur, busy: false, error: cause instanceof Error ? cause.message : "เปลี่ยนชื่อไม่สำเร็จ" });
    }
  }
  const renameEl = renameTarget && (
    <div className="v2-dialog-backdrop" onClick={() => !renameTarget.busy && setRenameTarget(null)}>
      <form className="v2-dialog" role="dialog" aria-modal="true" aria-label="เปลี่ยนชื่อไฟล์" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); void saveRename(); }}>
        <h2>เปลี่ยนชื่อไฟล์</h2>
        <label className="v2-field"><span>ชื่อใหม่</span>
          <input autoFocus value={renameTarget.value} onChange={(e) => setRenameTarget({ ...renameTarget, value: e.target.value, error: null })} disabled={renameTarget.busy} />
        </label>
        {renameTarget.error && <div className="v2-alert" role="alert">{renameTarget.error}</div>}
        <div className="v2-dialog-actions">
          <button type="button" className="v2-btn" onClick={() => setRenameTarget(null)} disabled={renameTarget.busy}>ยกเลิก</button>
          <button type="submit" className="v2-btn v2-primary" disabled={renameTarget.busy || !renameTarget.value.trim()}>{renameTarget.busy ? "กำลังบันทึก…" : "บันทึก"}</button>
        </div>
      </form>
    </div>
  );

  const navBtn = (active: boolean, onClick: () => void, icon: IconName | null, label: string, count?: number | null, dot?: string, drop?: string | null) => (
    <button
      className={"v2-nav" + (active ? " is-active" : "") + (drop !== undefined && dropKey === (drop ?? "root") ? " is-drop" : "")}
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      onDragOver={drop !== undefined ? dragOver(drop ?? "root") : undefined}
      onDragLeave={drop !== undefined ? () => setDropKey(null) : undefined}
      onDrop={drop !== undefined ? dropMove(drop) : undefined}
    >
      {icon ? <Icon name={icon} size={16} className="v2-navico" /> : <i className={"v2-dot " + (dot ?? "")} aria-hidden="true" />}
      <span className="v2-nav-text">{label}</span>
      {count != null && <em className="v2-count">{count}</em>}
    </button>
  );
  const sideEl = (
    <aside className="v2-side" aria-label="เมนู">
      <div className="v2-brand"><BrandMark className="v2-mark" />Backupmilky</div>
      <nav className="v2-sec" aria-label="คลังไฟล์">
        <div className="v2-label">คลังไฟล์</div>
        {navBtn(view === "all" && !kind, () => go("all"), "all", "ไฟล์ทั้งหมด", docs.active.length, undefined, null)}
        {navBtn(view === "recent", () => go("recent"), "recent", "เพิ่มล่าสุด")}
        {navBtn(view === "starred", () => go("starred"), "pin", "ปักหมุด", count((d) => d.pinned))}
        {navBtn(view === "trash", () => go("trash"), "trash", "ถังขยะ", docs.trash.length)}
      </nav>
      <nav className="v2-sec" aria-label="เครื่องมือ">
        <div className="v2-label">เครื่องมือ</div>
        {navBtn(view === "assistant" || view === "intelligence", () => go("assistant"), "tools", "เครื่องมือ")}
      </nav>
      <div className="v2-sec">
        <div className="v2-label">ประเภท</div>
        {KINDS.map((k) => navBtn(view === "all" && kind === k, () => go("all", { kind: k }), null, KIND_LABEL[k], count((d) => d.kind === k), "k-" + k))}
      </div>
      <div className="v2-sec">
        <div className="v2-label v2-row-between"><button className="v2-link" onClick={() => go("folders")}>โฟลเดอร์</button><button className="v2-link" onClick={() => newFolder()}>+ เพิ่ม</button></div>
        {docs.folders.length === 0 && <div className="v2-muted v2-pad">ยังไม่มีโฟลเดอร์</div>}
        {docs.folders.map((f) => navBtn(view === "folder" && folderId === f.id, () => go("folder", { folder: f.id }), "folder", f.name, f.fileCount, undefined, f.id))}
      </div>
      <button type="button" className="v2-storage" onClick={() => go("storage")} aria-label="ดูรายละเอียดพื้นที่จัดเก็บ">
        <div className="v2-muted">พื้นที่ที่ใช้</div>
        <div className="v2-meter"><span style={{ width: Math.min(100, docs.storageUsage?.freeUsagePercent ?? 0) + "%" }} /></div>
        <div className="v2-muted">{docs.storageUsage ? formatDocumentSize(docs.storageUsage.usedBytes) + " จาก " + formatDocumentSize(docs.storageUsage.freeLimitBytes) : docs.storageError ?? "กำลังโหลด…"}</div>
      </button>
      <div className="v2-side-foot">
        <button className="v2-account" onClick={() => setAccountOpen((o) => !o)}>{email}</button>
        {accountOpen && navBtn(false, onLogout, "logout", "ออกจากระบบ")}
      </div>
    </aside>
  );
  const tabBar = (
    <nav className="v2-tabbar" aria-label="เมนูมือถือ">
      <button type="button" className={view === "all" && !kind ? "is-active" : ""} aria-current={view === "all" && !kind ? "page" : undefined} onClick={() => go("all")}><Icon name="all" size={18} /><span>ไฟล์</span></button>
      <button type="button" className={view === "recent" ? "is-active" : ""} aria-current={view === "recent" ? "page" : undefined} onClick={() => go("recent")}><Icon name="recent" size={18} /><span>ล่าสุด</span></button>
      <button type="button" className={view === "folders" || view === "folder" ? "is-active" : ""} aria-current={view === "folders" || view === "folder" ? "page" : undefined} onClick={() => go("folders")}><Icon name="folder" size={18} /><span>โฟลเดอร์</span></button>
      <button type="button" className={view === "assistant" || view === "intelligence" ? "is-active" : ""} aria-current={view === "assistant" || view === "intelligence" ? "page" : undefined} onClick={() => go("assistant")}><Icon name="tools" size={18} /><span>เครื่องมือ</span></button>
    </nav>
  );
  if (view === "assistant" || view === "intelligence") {
    return (
      <div className="v2 is-tool">
        {sideEl}
        <main className="v2-main v2-tool">
          <header className="v2-tool-head v2-tool-bar">
            <h1>เครื่องมือ</h1>
          </header>
          <nav className="v2-toolrow v2-slide" role="tablist" aria-label="เลือกเครื่องมือ" ref={toolSlide.navRef}>
            {TOOL_TABS.map((t, i) => (
              <Fragment key={t.id}>
                {i === 5 && <span className="v2-toolsep" aria-hidden="true" />}
                <button type="button" role="tab" aria-selected={activeTool === t.id} className={activeTool === t.id ? "is-active" : ""} onClick={() => { setToolTab(t.id); if (view !== t.group) setView(t.group); }}>{t.label}</button>
              </Fragment>
            ))}
            {toolSlide.box && <span className="v2-slide-ind" aria-hidden="true" style={{ transform: `translateX(${toolSlide.box.left}px)`, width: toolSlide.box.width }} />}
          </nav>
          <Suspense fallback={<div className="v2-empty"><strong>กำลังเปิดหน้า…</strong></div>}>
            {view === "assistant" ? <ArchiveAI tab={activeTool as "assistant" | "download" | "extract" | "compare" | "map"} onTab={(t) => setToolTab(t)} /> : <ArchiveIntelligence tab={INTEL_LABEL[activeTool]} onTab={(t) => setToolTab(INTEL_ID[t])} />}
          </Suspense>
        </main>
        {tabBar}
      </div>
    );
  }
  return (
    <div className="v2">
      {sideEl}

      <main className="v2-main">
        {fileMenuEl}
        {detailEl}
        {renameEl}
        <header className="v2-top">
          <div className="v2-search-wrap"><input className="v2-search" type="search" placeholder="ค้นหาชื่อไฟล์" aria-label="ค้นหาไฟล์" value={query} onChange={(e) => setQuery(e.target.value)} />{query && <button className="v2-clear" onClick={() => setQuery("")} aria-label="ล้างคำค้น"><Icon name="close" size={14} /></button>}</div>
          <select className="v2-select" value={sort} onChange={(e) => setSort(e.target.value as "new" | "name" | "size")} aria-label="เรียงตาม">
            <option value="new">ล่าสุดก่อน</option>
            <option value="name">ชื่อ A–Z</option>
            <option value="size">ขนาด</option>
          </select>
          <div className="v2-seg" role="group" aria-label="รูปแบบการแสดงผล">
            <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>รายการ</button>
            <button type="button" aria-pressed={mode === "grid"} onClick={() => setMode("grid")}>การ์ด</button>
          </div>
          <button className="v2-btn v2-upload" onClick={() => fileInput.current?.click()} disabled={docs.busy}><Icon name="upload" size={15} />อัปโหลด</button>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => void onPick(e.target.files)} />
        </header>

        <button className="v2-drop" onClick={() => fileInput.current?.click()} disabled={docs.busy}>
          <strong>{docs.busy ? "กำลังอัปโหลด…" : "ลากไฟล์มาวางหรือกดเพื่อเลือก"}</strong>
          <span>PDF, Excel, Word และรูปภาพ</span>
        </button>

        <div className="v2-head">
          <div>
            <h1>{heading}</h1>
            <p>{view === "storage" ? "สรุปการใช้พื้นที่ของคุณ" : docs.loading ? "กำลังโหลด…" : view === "folders" ? `${docs.folders.length} โฟลเดอร์` : `${list.length} รายการ`}</p>
          </div>
        </div>

        {notices.length > 0 && (
          <div className="v2-toast-stack" role="status" aria-live="polite">
            {notices.map((n) => <button type="button" key={n.id} className="v2-notice v2-toast" onClick={() => setNotices((cur) => cur.filter((x) => x.id !== n.id))}>{n.text}</button>)}
          </div>
        )}
        {docs.error && <div className="v2-alert" role="alert">{docs.error}</div>}

        {view === "storage" ? (
          <div className="v2-storage-page">
            <nav className="v2-toolrow v2-slide" role="tablist" aria-label="เลือกมุมมองพื้นที่" ref={storageSlide.navRef}>
              <button type="button" role="tab" aria-selected={storageTab === "overview"} className={storageTab === "overview" ? "is-active" : ""} onClick={() => setStorageTab("overview")}>ภาพรวม</button>
              <button type="button" role="tab" aria-selected={storageTab === "admin"} className={storageTab === "admin" ? "is-active" : ""} onClick={() => setStorageTab("admin")}>ระบบหลังบ้าน</button>
              <button type="button" role="tab" aria-selected={storageTab === "routes"} className={storageTab === "routes" ? "is-active" : ""} onClick={() => setStorageTab("routes")}>ทะเบียนลิงก์</button>
              {storageSlide.box && <span className="v2-slide-ind" aria-hidden="true" style={{ transform: `translateX(${storageSlide.box.left}px)`, width: storageSlide.box.width }} />}
            </nav>
            {storageTab === "admin" ? <Suspense fallback={<div className="v2-empty"><strong>กำลังเปิดหน้า…</strong></div>}><BackofficeStorage /></Suspense>
            : storageTab === "routes" ? <Suspense fallback={<div className="v2-empty"><strong>กำลังเปิดหน้า…</strong></div>}><RouteInventory /></Suspense>
            : docs.storageUsage ? (() => {
              const u = docs.storageUsage;
              const sum = (xs: DocumentRecord[]) => xs.reduce((n, d) => n + d.size, 0);
              return (
                <>
                  <div className="v2-stat-grid">
                    <div className="v2-stat"><span>ใช้ไปแล้ว</span><strong><FadeValue value={formatDocumentSize(u.usedBytes)} /></strong></div>
                    <div className="v2-stat"><span>เหลือ</span><strong><FadeValue value={formatDocumentSize(u.freeRemainingBytes)} /></strong></div>
                    <div className="v2-stat"><span>เพดานอ้างอิง</span><strong><FadeValue value={formatDocumentSize(u.freeLimitBytes)} /></strong></div>
                  </div>
                  <div className="v2-meter v2-meter-lg"><span style={{ width: Math.min(100, u.freeUsagePercent) + "%" }} /></div>
                  <section className="v2-stor-sec">
                    <h3>Backblaze B2</h3>
                    <dl>
                      <div><dt>พื้นที่ที่ใช้</dt><dd>{formatDocumentSize(u.usedBytes)}</dd></div>
                      <div><dt>เวอร์ชันของไฟล์</dt><dd>{u.fileVersions.toLocaleString("th-TH")}</dd></div>
                      {u.overFreeBytes > 0 && <div><dt>เกินเพดานอ้างอิง</dt><dd>{formatDocumentSize(u.overFreeBytes)}</dd></div>}
                    </dl>
                  </section>
                  <section className="v2-stor-sec">
                    <h3>Cloudflare D1 · ทะเบียนไฟล์</h3>
                    <dl>
                      <div><dt>ไฟล์ที่ใช้งาน</dt><dd>{docs.active.length.toLocaleString("th-TH")} ไฟล์ · {formatDocumentSize(sum(docs.active))}</dd></div>
                      <div><dt>ในถังขยะ</dt><dd>{docs.trash.length.toLocaleString("th-TH")} ไฟล์ · {formatDocumentSize(sum(docs.trash))}</dd></div>
                    </dl>
                  </section>
                </>
              );
            })() : <p className="v2-muted">{docs.storageError ?? "กำลังโหลดข้อมูลพื้นที่…"}</p>}
          </div>
        ) : view === "folders" ? (
          <div className="v2-folders">
            <button type="button" className={"v2-fcard v2-fcard-root" + (dropKey === "root" ? " is-drop" : "")} onClick={() => go("all")} onDragOver={dragOver("root")} onDragLeave={() => setDropKey(null)} onDrop={dropMove(null)}>
              <span className="v2-fdot" style={{ background: "#8a94a3" }} />
              <span className="v2-fname">ไฟล์ทั้งหมด</span>
              <span className="v2-fcount">{count(() => true).toLocaleString("th-TH")} ไฟล์</span>
            </button>
            {docs.folders.map((f) => (
              <div key={f.id} className={"v2-fcard" + (dropKey === f.id ? " is-drop" : "")} onDragOver={dragOver(f.id)} onDragLeave={() => setDropKey(null)} onDrop={dropMove(f.id)}>
                <button type="button" className="v2-fopen" onClick={() => go("folder", { folder: f.id })}>
                  <span className="v2-fdot" style={{ background: f.color }} />
                  <span className="v2-fname">{f.name}</span>
                  <span className="v2-fcount">{f.fileCount.toLocaleString("th-TH")} ไฟล์</span>
                </button>
                <div className="v2-factions">
                  <button type="button" className="v2-link" onClick={() => editFolder(f)}>เปลี่ยนชื่อ</button>
                  <button type="button" className="v2-link v2-danger-text" onClick={() => void removeFolder(f)}>ลบ</button>
                </div>
              </div>
            ))}
            {docs.folders.length === 0 && (
              <div className="v2-empty v2-empty-wide"><strong>ยังไม่มีโฟลเดอร์</strong><span>สร้างโฟลเดอร์ แล้วลากไฟล์มาวางเพื่อจัดหมวด</span></div>
            )}
          </div>
        ) : list.length === 0 && !docs.loading ? (
          <div className="v2-empty"><strong>{view === "trash" ? "ถังขยะว่างอยู่" : query ? "ไม่พบไฟล์ที่ตรงกับคำค้น" : "ยังไม่มีไฟล์ในมุมมองนี้"}</strong><span>{view === "trash" ? "ไฟล์ที่ย้ายไปถังขยะจะแสดงที่นี่" : "ลากไฟล์มาวาง หรือกดอัปโหลดเพื่อเริ่มต้น"}</span></div>
        ) : docs.loading && list.length === 0 ? (
          <div className={mode === "grid" ? "v2-grid v2-skel" : "v2-list v2-skel"} aria-busy="true" aria-label="กำลังโหลดไฟล์">
            {Array.from({ length: 6 }).map((_, i) => mode === "grid" ? <div key={i} className="v2-skel-card"><i /><i /></div> : <div key={i} className="v2-skel-row"><i /><i /></div>)}
          </div>
        ) : mode === "list" ? (
          <div className="v2-list" onContextMenu={onContextMenuFiles}>
            {list.map((d) => (
              <button key={d.id} data-doc-id={d.id} className={(d.id === selectedId ? "v2-row is-selected" : "v2-row") + (dragId === d.id ? " is-dragging" : "")} draggable={view !== "trash"} onDragStart={dragStartDoc(d.id)} onDragEnd={() => { setDragId(null); setDropKey(null); }} onClick={() => setSelectedId(d.id)} onDoubleClick={() => view !== "trash" && openDoc(d)}>
                <span className="v2-name">{d.pinned && <span className="v2-pin-mark" title="ปักหมุดไว้" aria-label="ปักหมุดไว้"><Icon name="pin" size={12} /></span>}{d.name}</span>
                <span className={"v2-badge k-" + d.kind}><KindIcon kind={d.kind} />{KIND_LABEL[d.kind as Kind] ?? d.kind}</span>
                <span className="v2-muted">{formatDocumentSize(d.size)}</span>
                <span className="v2-muted">{dateLabel(d.updatedAt)}</span>
                {view !== "trash" && canPreview(d.name) && <span role="button" tabIndex={0} className="v2-eye" data-tip="ดูตัวอย่าง" aria-label={"ดูตัวอย่าง " + d.name} title="ดูตัวอย่าง" onClick={(e) => { e.stopPropagation(); openDoc(d); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); openDoc(d); } }}><Icon name="eye" size={15} /></span>}
              </button>
            ))}
          </div>
        ) : (
          <div className="v2-grid" onPointerMove={tiltCard} onPointerLeave={untiltCard} onContextMenu={onContextMenuFiles}>
            {list.map((d) => (
              <button key={d.id} data-doc-id={d.id} className={(d.id === selectedId ? "v2-card is-selected" : "v2-card") + (dragId === d.id ? " is-dragging" : "")} draggable={view !== "trash"} onDragStart={dragStartDoc(d.id)} onDragEnd={() => { setDragId(null); setDropKey(null); }} onClick={() => setSelectedId(d.id)} onDoubleClick={() => view !== "trash" && openDoc(d)}>
                <span className={"v2-thumb k-" + d.kind}><CardThumb name={d.name} mimeType={d.mimeType} kind={d.kind} load={() => docs.openContentBlob(d.id)} /></span>
                <span className="v2-name">{d.pinned && <span className="v2-pin-mark" title="ปักหมุดไว้" aria-label="ปักหมุดไว้"><Icon name="pin" size={12} /></span>}{d.name}</span>
                <span className="v2-muted">{formatDocumentSize(d.size)}</span>
              </button>
            ))}
          </div>
        )}
      </main>

      <aside className="v2-detail" aria-label="รายละเอียดไฟล์">
        {selected ? (
          <>
            <div className={"v2-preview k-" + selected.kind}><KindIcon kind={selected.kind} /><small>{KIND_LABEL[selected.kind as Kind] ?? selected.kind}</small></div>
            <h2>{selected.name}</h2>
            <dl>
              <dt>ประเภท</dt><dd>{KIND_LABEL[selected.kind as Kind] ?? selected.kind}</dd>
              <dt>ขนาด</dt><dd>{formatDocumentSize(selected.size)}</dd>
              <dt>แก้ไขล่าสุด</dt><dd>{dateLabel(selected.updatedAt)}</dd>
            </dl>
            {view === "trash" ? (
              <div className="v2-actions">
                <button className="v2-btn v2-primary" onClick={() => void act("กู้คืนแล้ว", () => docs.restore(selected.id))}>กู้คืน</button>
                <button className="v2-btn v2-danger" onClick={() => { if (window.confirm("ลบถาวร? ไม่สามารถกู้คืนได้")) void act("ลบถาวรแล้ว", () => docs.deletePermanently(selected.id)); }}>ลบถาวร</button>
              </div>
            ) : (
              <div className="v2-actions">
                <button className="v2-btn v2-primary" onClick={() => openDoc(selected)} disabled={!canPreview(selected.name)}><Icon name="eye" size={15} />ดูตัวอย่าง</button>
                <button className="v2-btn" onClick={() => void downloadDoc(selected)}><Icon name="download" size={15} />ดาวน์โหลด</button>
                <button className="v2-btn" onClick={() => void act(selected.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว", () => docs.setPinned(selected.id, !selected.pinned))}>{selected.pinned ? "เลิกปักหมุด" : "ปักหมุด"}</button>
                <button className="v2-btn" onClick={() => void rename(selected)}>เปลี่ยนชื่อ</button>
                <label className="v2-btn v2-select-wrap">ย้ายโฟลเดอร์
                  <select value={selected.folderId ?? ""} onChange={(e) => void act("ย้ายโฟลเดอร์แล้ว", () => docs.moveToFolder(selected.id, e.target.value || null))}>
                    <option value="">ไม่มีโฟลเดอร์</option>
                    {docs.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                  </select>
                </label>
                <button className="v2-btn v2-danger" onClick={() => { if (window.confirm("ย้ายไฟล์นี้ไปถังขยะ?")) void act("ย้ายไปถังขยะแล้ว", () => docs.moveToTrash(selected.id)); }}>ย้ายไปถังขยะ</button>
              </div>
            )}
          </>
        ) : (
          <p className="v2-muted">เลือกไฟล์เพื่อดูรายละเอียด</p>
        )}
      </aside>
      {previewDoc && (() => {
        const idx = list.findIndex((d) => d.id === previewDoc.id);
        const step = (n: number) => {
          const next = idx >= 0 ? list[idx + n] : undefined;
          if (next) setPreviewId(next.id);
        };
        return (
          <div
            className="v2-modal pvx"
            role="dialog"
            aria-modal="true"
            aria-label={"ตัวอย่าง " + previewDoc.name}
            tabIndex={-1}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Escape") setPreviewId(null);
              else if (e.key === "ArrowRight") step(1);
              else if (e.key === "ArrowLeft") step(-1);
            }}
          >
            <div className="v2-modal-scrim" onClick={() => setPreviewId(null)} />
            <section className="pvx-card">
              <header className="pvx-head">
                <span className={"pvx-badge k-" + previewDoc.kind}>
                  <Icon name={kindIconName(previewDoc.kind)} size={16} />
                </span>
                <div className="pvx-title">
                  <strong title={previewDoc.name}>{previewDoc.name}</strong>
                  <span>
                    {KIND_LABEL[previewDoc.kind as Kind] ?? previewDoc.kind} · {formatDocumentSize(previewDoc.size)}
                    {idx >= 0 ? " · " + (idx + 1) + " / " + list.length : ""}
                  </span>
                </div>
                <div className="pvx-actions">
                  <button className="pvx-icon" onClick={() => step(-1)} disabled={idx <= 0} aria-label="ไฟล์ก่อนหน้า">
                    <Icon name="arrow-left" size={16} />
                  </button>
                  <button className="pvx-icon" onClick={() => step(1)} disabled={idx < 0 || idx >= list.length - 1} aria-label="ไฟล์ถัดไป">
                    <Icon name="chevron-right" size={16} />
                  </button>
                  <button className="pvx-btn" onClick={() => void downloadDoc(previewDoc)}>
                    <Icon name="download" size={15} />ดาวน์โหลด
                  </button>
                  <button className="pvx-icon" onClick={() => setPreviewId(null)} aria-label="ปิด (Esc)">
                    <Icon name="close" size={16} />
                  </button>
                </div>
              </header>
              <div className="pvx-body">
                <PreviewPane key={previewDoc.id} doc={previewDoc} api={previewApi} />
              </div>
              <footer className="pvx-foot">
                <span><kbd>←</kbd><kbd>→</kbd> เปลี่ยนไฟล์</span>
                <span><kbd>Esc</kbd> ปิด</span>
              </footer>
            </section>
          </div>
        );
      })()}
      {folderDialog && (
        <div className="v2-dialog-backdrop" onKeyDown={(e) => { if (e.key === "Escape") setFolderDialog(null); }}>
          <form className="v2-dialog" role="dialog" aria-modal="true" aria-label={folderDialog.id ? "เปลี่ยนชื่อโฟลเดอร์" : "สร้างโฟลเดอร์"} onSubmit={(e) => { e.preventDefault(); void saveFolder(); }}>
            <h2>{folderDialog.id ? "เปลี่ยนชื่อโฟลเดอร์" : "สร้างโฟลเดอร์"}</h2>
            <label className="v2-field">
              <span>ชื่อโฟลเดอร์</span>
              <input autoFocus value={folderDialog.name} maxLength={80} placeholder="เช่น ใบเสร็จ 2026" onChange={(e) => setFolderDialog({ ...folderDialog, name: e.target.value })} />
            </label>
            <div className="v2-swatches" role="radiogroup" aria-label="สีโฟลเดอร์">
              {FOLDER_COLORS.map((c) => (
                <button type="button" key={c} role="radio" aria-checked={folderDialog.color === c} aria-label={c} className={"v2-swatch" + (folderDialog.color === c ? " is-on" : "")} style={{ background: c }} onClick={() => setFolderDialog({ ...folderDialog, color: c })} />
              ))}
            </div>
            <div className="v2-dialog-actions">
              <button type="button" className="v2-btn" onClick={() => setFolderDialog(null)}>ยกเลิก</button>
              <button type="submit" className="v2-btn v2-primary" disabled={!folderDialog.name.trim() || docs.busy}>บันทึก</button>
            </div>
          </form>
        </div>
      )}
      {tabBar}
    </div>
  );
}
