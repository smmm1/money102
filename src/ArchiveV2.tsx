import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { askConfirm } from "./ConfirmDialog";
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
import { buildZip } from "./lib/zip-store";
const ZIP_MAX_BYTES = 500 * 1024 * 1024;
// Rough kind for a file picked from disk, used only for the review list before upload.
function guessKind(name: string): string {
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (ext === "pdf") return "PDF";
  if (["xls", "xlsx", "xlsm", "ods", "csv", "tsv"].includes(ext)) return "Excel";
  if (["doc", "docx", "odt", "rtf", "txt", "md"].includes(ext)) return "Word";
  if (["png", "jpg", "jpeg", "gif", "webp", "heic", "svg"].includes(ext)) return "รูปภาพ";
  return "อื่นๆ";
}
const GESTURE_HINT ="คลิกขวาหรือแตะค้างเพื่อดูเมนู · กด Ctrl ค้างแล้วคลิกเพื่อเลือกหลายไฟล์";
const BackofficeStorage = lazy(() => import("./BackofficeStorage"));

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
// One plain sentence per tool, written from what each tool's page actually shows.
const TOOL_DESC: Record<ToolId, string> = {
  assistant: "ถามคำถามแล้วระบบจะหาตำแหน่งในไฟล์ที่เกี่ยวข้องให้",
  download: "เลือกหลายไฟล์แล้วโหลดรวมเป็น ZIP เดียว",
  extract: "ดึงชื่อบริษัท เลขที่เอกสาร วันที่ ยอด และภาษีออกจากเอกสาร",
  compare: "เทียบไฟล์สองไฟล์ว่าข้อความเพิ่ม ลบ หรือเปลี่ยนตรงไหน",
  map: "ดูความสัมพันธ์ระหว่างเอกสาร เช่น ใบเสนอราคาไปใบแจ้งหนี้",
  activity: "ดูประวัติเหตุการณ์และแนวโน้มการใช้งาน",
  inbound: "สร้างลิงก์ให้คนอื่นอัปโหลดไฟล์เข้ามา",
  share: "จัดการลิงก์แชร์ไฟล์ทั้งหมด",
};
const INTEL_LABEL: Record<string, "กิจกรรม" | "รับไฟล์" | "แชร์ไฟล์"> = { activity: "กิจกรรม", inbound: "รับไฟล์", share: "แชร์ไฟล์" };
const INTEL_ID: Record<string, ToolId> = { "กิจกรรม": "activity", "รับไฟล์": "inbound", "แชร์ไฟล์": "share" };

const KindIcon = ({ kind }: { kind: string }) => <Icon name={kindIconName(kind)} size={14} />;

type StorageTab = "overview" | "admin";
type View = "all" | "recent" | "starred" | "trash" | "folder" | "folders" | "storage" | "assistant" | "intelligence";
const FOLDER_COLORS = ["#0f6b6b", "#2f6fb0", "#7a5bb5", "#c2662d", "#b5485b", "#5b6675"];
type Kind = "PDF" | "Excel" | "Word" | "รูปภาพ" | "อื่นๆ";

const KIND_LABEL: Record<Kind, string> = { PDF: "PDF", Excel: "ตาราง", Word: "เอกสาร", รูปภาพ: "รูปภาพ", อื่นๆ: "อื่นๆ" };
const KINDS: Kind[] = ["PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"];

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });

export default function ArchiveV2({ apiBase, token, email, onLogout }: { apiBase: string; token: string; email: string; onLogout: () => void }) {
  const docs = useDocuments(apiBase, token);
  // Show the back-office tab only to accounts the server allows to use it.
  const [canAdmin, setCanAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch(`${apiBase}/api/admin/storage`, { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => { if (alive) setCanAdmin(res.ok); })
      .catch(() => { if (alive) setCanAdmin(false); });
    return () => { alive = false; };
  }, [apiBase, token]);
  const openBackoffice = typeof window !== "undefined" && (window.location.pathname.replace(/\/+$/, "") === "/backoffice" || new URLSearchParams(window.location.search).get("view") === "backoffice");
  // Remember the last place the user was, so a refresh returns them to the same view (the back-office link still opens its page).
  const VIEWS: View[] = ["all", "recent", "starred", "trash", "folder", "folders", "storage", "assistant", "intelligence"];
  const savedPlace = (() => {
    try { const raw = JSON.parse(localStorage.getItem("backupmilky.place") || "null"); return raw && VIEWS.includes(raw.view) ? raw : null; } catch { return null; }
  })();
  const [view, setView] = useState<View>(openBackoffice ? "storage" : (savedPlace?.view ?? "all"));
  const [storageTab, setStorageTab] = useState<StorageTab>(openBackoffice ? "admin" : "overview");
  const storageSlide = useSlideIndicator(storageTab);
  const [toolTab, setToolTab] = useState<ToolId>("assistant");
  const toolGroup = TOOL_TABS.find((t) => t.id === toolTab)?.group;
  const activeTool: ToolId = view === "assistant"
    ? (toolGroup === "assistant" ? toolTab : "assistant")
    : (toolGroup === "intelligence" ? toolTab : "activity");
  const toolSlide = useSlideIndicator(activeTool);
  const [folderId, setFolderId] = useState<string | null>(openBackoffice ? null : (savedPlace?.folderId ?? null));
  useEffect(() => {
    if (openBackoffice) return;
    try { localStorage.setItem("backupmilky.place", JSON.stringify({ view, folderId })); } catch { /* storage blocked: nothing to remember */ }
  }, [view, folderId]);
  // A stale error from an earlier action should not follow the user to another view.
  const placeMounted = useRef(false);
  useEffect(() => { if (!placeMounted.current) { placeMounted.current = true; return; } docs.clearError(); }, [view, folderId]);
  const [kind, setKind] = useState<Kind | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "name" | "size" | "manual">("new");
  // Manual order: cached on this device for instant display, and synced to the account on the server.
  const [manualOrder, setManualOrder] = useState<string[]>(() => {
    try { const raw = JSON.parse(localStorage.getItem("backupmilky.order") || "[]"); return Array.isArray(raw) ? raw.filter((x) => typeof x === "string") : []; } catch { return []; }
  });
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const server = await docs.getOrder();
        const local = (() => { try { const raw = JSON.parse(localStorage.getItem("backupmilky.order") || "[]"); return Array.isArray(raw) ? raw : []; } catch { return []; } })();
        if (!alive) return;
        if (server.length) {
          // The account has a saved order: show it on every device, not only where it was made.
          setManualOrder(server);
          setSort("manual");
          localStorage.setItem("backupmilky.order", JSON.stringify(server));
        } else if (local.length) {
          // First sync from this device: push the existing local order up to the account.
          await docs.saveOrder(local);
        }
      } catch { /* offline or signed out: keep the local cache */ }
    })();
    return () => { alive = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [sortReverse, setSortReverse] = useState(false);
  const [ageFilter, setAgeFilter] = useState<"all" | "7" | "30" | "365">("all");
  const [sizeFilter, setSizeFilter] = useState<"all" | "small" | "medium" | "large">("all");
  const [sideCollapsed, setSideCollapsed] = useState<boolean>(() => {
    try { return window.localStorage.getItem("backupmilky.sideCollapsed") === "1"; } catch { return false; }
  });
  function toggleSide() {
    setSideCollapsed((v) => {
      const next = !v;
      try { window.localStorage.setItem("backupmilky.sideCollapsed", next ? "1" : "0"); } catch { /* storage may be blocked */ }
      return next;
    });
  }
  const [mode, setMode] = useState<"list" | "grid">("grid");
  const [dragId, setDragId] = useState<string | null>(null);
  const [previewOver, setPreviewOver] = useState<string | null>(null);
  const [fileDragging, setFileDragging] = useState(false);
  const rectsRef = useRef<Map<string, DOMRect>>(new Map());
  const [dropKey, setDropKey] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState<null | { id?: string; name: string; color: string }>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [uploadReview, setUploadReview] = useState<{ files: File[]; target: string | null } | null>(null);
  const [arrivedIds, setArrivedIds] = useState<string[]>([]);
  const [notices, setNotices] = useState<{ id: number; text: string; undo?: () => void }[]>([]);
  const notifyId = useRef(0);
  const setNotice = (text: string | null, undo?: () => void) => setNotices((cur) => text ? [...cur.slice(-2), { id: ++notifyId.current, text, undo }] : []);
  useEffect(() => {
    if (notices.length === 0) return;
    const timer = window.setTimeout(() => setNotices((cur) => cur.slice(1)), 6000);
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
    if (sizeFilter !== "all") { const MB = 1024 * 1024; items = items.filter((d) => sizeFilter === "small" ? d.size < MB : sizeFilter === "medium" ? d.size >= MB && d.size < 10 * MB : d.size >= 10 * MB); }
    if (ageFilter !== "all") { const since = Date.now() - Number(ageFilter) * 86400000; items = items.filter((d) => new Date(d.updatedAt).getTime() >= since); }
    if (view === "recent") items = [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 30);
    if (sort === "name") items = [...items].sort((a, b) => a.name.localeCompare(b.name, "th"));
    else if (sort === "size") items = [...items].sort((a, b) => b.size - a.size);
    else if (sort === "manual") {
      const pos = new Map(manualOrder.map((id, i) => [id, i] as const));
      items = [...items].sort((a, b) => (pos.get(a.id) ?? 1e9) - (pos.get(b.id) ?? 1e9) || b.updatedAt.localeCompare(a.updatedAt));
    }
    else items = [...items].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    if (sortReverse && view !== "recent" && sort !== "manual") items = [...items].reverse();
    return items;
  }, [base, view, folderId, kind, query, sort, sortReverse, ageFilter, sizeFilter, manualOrder]);

  // Live preview: while dragging over a file, show the dragged file sitting in front of it.
  const shown = useMemo(() => {
    if (!dragId || !previewOver || previewOver === dragId || view === "trash") return list;
    const ids = list.map((d) => d.id).filter((i) => i !== dragId);
    const at = ids.indexOf(previewOver);
    if (at < 0) return list;
    ids.splice(at, 0, dragId);
    const byId = new Map(list.map((d) => [d.id, d] as const));
    return ids.map((i) => byId.get(i)!).filter(Boolean);
  }, [list, dragId, previewOver, view]);

  // Motion: after each render, glide every card from where it was to where it is now.
  // Positions are read without any glide offset, so a card that is mid-glide is not mistaken for moved.
  const glideTimers = useRef(new WeakMap<HTMLElement, number>());
  useLayoutEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const next = new Map<string, DOMRect>();
    document.querySelectorAll<HTMLElement>("[data-doc-id]").forEach((n) => {
      const id = n.dataset.docId ?? "";
      const r = n.getBoundingClientRect();
      const m = new DOMMatrixReadOnly(getComputedStyle(n).transform === "none" ? undefined : getComputedStyle(n).transform);
      const rest = new DOMRect(r.left - m.e, r.top - m.f, r.width, r.height);
      next.set(id, rest);
      const prev = rectsRef.current.get(id);
      if (!prev || reduce) return;
      const dx = prev.left - rest.left;
      const dy = prev.top - rest.top;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;
      const old = glideTimers.current.get(n);
      if (old) window.clearTimeout(old);
      n.style.transition = "none";
      n.style.transform = "translate(" + dx + "px, " + dy + "px)";
      void n.offsetWidth;
      n.style.transition = "transform 280ms cubic-bezier(.2,.7,.2,1)";
      n.style.transform = "";
      glideTimers.current.set(n, window.setTimeout(() => { n.style.transition = ""; glideTimers.current.delete(n); }, 320));
    });
    rectsRef.current = next;
  });

  const selected = (view === "trash" ? docs.trash : docs.active).find((d) => d.id === selectedId) ?? null;
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      if (t?.closest("input, textarea, select, [contenteditable]")) return;
      if (previewId || renameTarget || detailDoc || shareDlg || folderDialog || ctxMenu) return;
      if (e.key === "Escape") { setMarked([]); return; }
      const targets = marked.length > 0 ? marked : selected ? [selected.id] : [];
      if (targets.length === 0) return;
      if (e.key === "Delete" && view !== "trash") {
        e.preventDefault();
        void trashIds(targets);
      } else if (e.key === "F2" && selected && marked.length <= 1) {
        e.preventDefault();
        rename(selected);
      } else if (e.key === "Enter" && selected && marked.length <= 1 && view !== "trash" && canPreview(selected.name)) {
        e.preventDefault();
        openDoc(selected);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });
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

  // Multi-select: Ctrl/⌘-click toggles, Shift-click selects a range, plain click selects one.
  const [marked, setMarked] = useState<string[]>([]);
  const [band, setBand] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const bandStart = useRef<{ x: number; y: number; additive: boolean } | null>(null);
  const anchorId = useRef<string | null>(null);
  const suppressClick = useRef(false);
  function pickDoc(e: React.MouseEvent, id: string) {
    if (suppressClick.current) { suppressClick.current = false; return; }
    if (e.metaKey || e.ctrlKey) {
      setMarked((cur) => {
        if (cur.includes(id)) return cur.filter((x) => x !== id);
        // the file already selected by a plain click joins the group on the first Ctrl-click
        const base = cur.length === 0 && selectedId && selectedId !== id ? [selectedId] : cur;
        return [...base, id];
      });
      anchorId.current = id;
      return;
    }
    if (e.shiftKey && anchorId.current) {
      const ids = list.map((d) => d.id);
      const a = ids.indexOf(anchorId.current);
      const b = ids.indexOf(id);
      if (a >= 0 && b >= 0) { setMarked(ids.slice(Math.min(a, b), Math.max(a, b) + 1)); return; }
    }
    setMarked([]);
    anchorId.current = id;
    setSelectedId(id);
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

  function openMenuFor(docId: string, clientX: number, clientY: number) {
    const doc = base.find((d) => d.id === docId);
    if (!doc) return;
    if (!marked.includes(docId)) setMarked([]);
    const x = Math.min(clientX, window.innerWidth - 220);
    const y = Math.min(clientY, window.innerHeight - 320);
    setCtxMenu({ doc, x, y, moving: false });
  }
  function onContextMenuFiles(e: React.MouseEvent<HTMLElement>) {
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-doc-id]");
    if (!el) return;
    e.preventDefault();
    openMenuFor(el.dataset.docId!, e.clientX, e.clientY);
  }

  // Touch: holding a file for about half a second opens the same menu.
  const pressTimer = useRef<number | null>(null);
  const pressStartAt = useRef<{ x: number; y: number } | null>(null);
  function pressStart(e: ReactPointerEvent<HTMLElement>) {
    if (e.pointerType !== "touch") return;
    const el = (e.target as HTMLElement).closest<HTMLElement>("[data-doc-id]");
    if (!el) return;
    const docId = el.dataset.docId!;
    pressStartAt.current = { x: e.clientX, y: e.clientY };
    pressTimer.current = window.setTimeout(() => {
      suppressClick.current = true;
      pressTimer.current = null;
      openMenuFor(docId, e.clientX, e.clientY);
    }, 500);
  }
  function pressMove(e: ReactPointerEvent<HTMLElement>) {
    const start = pressStartAt.current;
    if (start && Math.abs(e.clientX - start.x) + Math.abs(e.clientY - start.y) > 10) pressEnd();
  }
  function pressEnd() {
    if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = null; }
    pressStartAt.current = null;
  }

  // Manual order: drop a file onto another file to place it just before that file.
  function reorderDrop(targetId: string) {
    return (e: React.DragEvent) => {
      e.preventDefault();
      if (view === "trash") return;
      const id = e.dataTransfer.getData("text/plain") || dragId;
      setDropKey(null);
      setDragId(null);
      setPreviewOver(null);
      if (!id || id === targetId) return;
      const visible = list.map((d) => d.id).filter((i) => i !== id);
      const at = visible.indexOf(targetId);
      if (at < 0) return;
      visible.splice(at, 0, id);
      const rest = manualOrder.filter((i) => !visible.includes(i));
      const next = [...visible, ...rest];
      setManualOrder(next);
      setSort("manual");
      try { localStorage.setItem("backupmilky.order", JSON.stringify(next)); } catch { /* storage full or blocked: order stays for this session */ }
      void docs.saveOrder(next).catch(() => setNotice("บันทึกลำดับไปยังบัญชีไม่สำเร็จ ลำดับจะยังอยู่ในเครื่องนี้"));
    };
  }
  // Touch: hold a file for a moment, then drag it over others to place it. Holding still longer opens its menu.
  const touchDrag = useRef<{ id: string; timer: number | null; active: boolean; last: string | null } | null>(null);
  function touchStart(e: ReactPointerEvent<HTMLElement>, id: string) {
    if (e.pointerType !== "touch" || view === "trash") return;
    const st = { id, timer: null as number | null, active: false, last: null as string | null };
    st.timer = window.setTimeout(() => {
      st.active = true;
      pressEnd(); // the drag replaces the menu for this press
      setDragId(id);
      if (navigator.vibrate) navigator.vibrate(12);
    }, 350);
    touchDrag.current = st;
  }
  function touchMove(e: ReactPointerEvent<HTMLElement>) {
    const st = touchDrag.current;
    if (!st) return;
    if (!st.active) return;
    e.preventDefault();
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>("[data-doc-id]")?.dataset.docId;
    if (!over || over === st.id || over === st.last) return;
    st.last = over;
    const visible = list.map((d) => d.id);
    const from = visible.indexOf(st.id);
    const to = visible.indexOf(over);
    if (from < 0 || to < 0) return;
    visible.splice(from, 1);
    visible.splice(to, 0, st.id);
    setManualOrder([...visible, ...manualOrder.filter((i) => !visible.includes(i))]);
    setSort("manual");
  }
  function touchEnd() {
    const st = touchDrag.current;
    touchDrag.current = null;
    if (!st) return;
    if (st.timer) window.clearTimeout(st.timer);
    if (!st.active) return;
    setDragId(null);
    setPreviewOver(null);
    try { localStorage.setItem("backupmilky.order", JSON.stringify(manualOrder)); } catch { /* storage blocked */ }
    void docs.saveOrder(manualOrder).catch(() => setNotice("บันทึกลำดับไปยังบัญชีไม่สำเร็จ ลำดับจะยังอยู่ในเครื่องนี้"));
  }
  // Keyboard: hold Alt and press an arrow key to move the focused file one place.
  function moveBy(id: string, delta: number) {
    if (view === "trash") return;
    const visible = list.map((d) => d.id);
    const from = visible.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= visible.length) return;
    [visible[from], visible[to]] = [visible[to], visible[from]];
    const next = [...visible, ...manualOrder.filter((i) => !visible.includes(i))];
    setManualOrder(next);
    setSort("manual");
    try { localStorage.setItem("backupmilky.order", JSON.stringify(next)); } catch { /* storage blocked */ }
    void docs.saveOrder(next).catch(() => setNotice("บันทึกลำดับไปยังบัญชีไม่สำเร็จ ลำดับจะยังอยู่ในเครื่องนี้"));
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-doc-id="${id}"]`)?.focus());
  }
  // Keyboard: hold Alt and press an arrow key to move the focused file one place.
  function moveKey(e: React.KeyboardEvent, id: string) {
    if (!e.altKey) return;
    const delta = e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : 0;
    if (!delta) return;
    e.preventDefault();
    moveBy(id, delta);
  }
  function enterPreview(id: string) {
    return () => { if (dragId && id !== dragId) setPreviewOver(id); };
  }
  function endPreview() {
    setPreviewOver(null);
    setDragId(null);
    setDropKey(null);
  }
  function reorderOver(e: React.DragEvent) {
    if (!dragId || view === "trash") return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
  }

  // Mouse rubber-band selection: drag across empty space in the file area to mark every file the box touches. Shift, Ctrl or Cmd adds to the current selection.
  function bandDown(e: ReactPointerEvent<HTMLElement>) {
    if (e.pointerType !== "mouse" || e.button !== 0) return;
    if ((e.target as HTMLElement).closest("[data-doc-id], button, input, select, a, label")) return;
    const additive = e.shiftKey || e.ctrlKey || e.metaKey;
    const host = e.currentTarget;
    bandStart.current = { x: e.clientX, y: e.clientY, additive };
    setBand({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
    if (!additive) setMarked([]);
    const move = (ev: PointerEvent) => bandTrack(host, ev);
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      bandUp();
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  }
  function bandTrack(host: HTMLElement, e: PointerEvent) {
    const s0 = bandStart.current;
    if (!s0) return;
    setBand({ x0: s0.x, y0: s0.y, x1: e.clientX, y1: e.clientY });
    // Near the top or bottom edge, scroll the list so a selection can reach files that are out of view.
    const sc = scrollParentOf(host) ?? document.scrollingElement as HTMLElement | null;
    if (sc) {
      const edge = sc === document.scrollingElement ? { top: 0, bottom: window.innerHeight } : sc.getBoundingClientRect();
      if (e.clientY > edge.bottom - 40) sc.scrollTop += 14;
      else if (e.clientY < edge.top + 40) sc.scrollTop -= 14;
    }
    const l = Math.min(s0.x, e.clientX), r = Math.max(s0.x, e.clientX);
    const t = Math.min(s0.y, e.clientY), b = Math.max(s0.y, e.clientY);
    if (r - l < 4 && b - t < 4) return;
    const hit = Array.from(host.querySelectorAll<HTMLElement>("[data-doc-id]"))
      .filter((el) => { const q = el.getBoundingClientRect(); return q.left < r && q.right > l && q.top < b && q.bottom > t; })
      .map((el) => el.dataset.docId!);
    setMarked((prev) => (s0.additive ? Array.from(new Set([...prev, ...hit])) : hit));
  }
  function bandUp() {
    bandStart.current = null;
    setBand(null);
  }
  const bandEl = band && (
    <div className="v2-band" aria-hidden="true" style={{ left: Math.min(band.x0, band.x1), top: Math.min(band.y0, band.y1), width: Math.abs(band.x1 - band.x0), height: Math.abs(band.y1 - band.y0) }} />
  );

  const fileMenuEl = ctxMenu && (
    <div className="v2-ctx" role="menu" style={{ left: ctxMenu.x, top: ctxMenu.y }} onPointerDown={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      {marked.length > 1 && marked.includes(ctxMenu.doc.id) ? (
        <>
          <div className="v2-ctx-name">เลือก {marked.length} ไฟล์</div>
          <button type="button" role="menuitem" onClick={() => { const ids = marked; setCtxMenu(null); void bulkDownload(ids); }}>ดาวน์โหลดทีละไฟล์</button>
          <button type="button" role="menuitem" onClick={() => { const ids = marked; setCtxMenu(null); void bulkRun("ปักหมุดแล้ว", ids, (id) => docs.setPinned(id, true)); }}>ปักหมุดทั้งหมด</button>
          {view !== "trash" && <button type="button" role="menuitem" className="is-danger" onClick={() => { const ids = marked; setCtxMenu(null); void trashIds(ids); }}>ลบทั้งหมด</button>}
          <button type="button" role="menuitem" onClick={() => { setCtxMenu(null); setMarked([]); }}>ยกเลิกการเลือก</button>
        </>
      ) : (
      <>
      <div className="v2-ctx-name" title={ctxMenu.doc.name}>{ctxMenu.doc.name}</div>
      {view === "trash" ? (
        <>
          <button type="button" role="menuitem" onClick={() => { setCtxMenu(null); void act("กู้คืนแล้ว", () => docs.restore(ctxMenu.doc.id)); }}>กู้คืน</button>
          <button type="button" role="menuitem" className="is-danger" onClick={async () => { const d = ctxMenu.doc; setCtxMenu(null); if (await askConfirm("ลบถาวร? ไม่สามารถกู้คืนได้")) void act("ลบถาวรแล้ว", () => docs.deletePermanently(d.id)); }}>ลบถาวร</button>
        </>
      ) : (
        <>
          <button type="button" role="menuitem" disabled={!canPreview(ctxMenu.doc.name)} onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); openDoc(d); }}>เปิด</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void downloadDoc(d); }}>ดาวน์โหลด</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); rename(d); }}>เปลี่ยนชื่อ</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void act(d.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว", () => docs.setPinned(d.id, !d.pinned)); }}>{ctxMenu.doc.pinned ? "เลิกปักหมุด" : "ปักหมุด"}</button>
          <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); setShareDlg({ doc: d, hours: 24, allowDownload: true, password: "", busy: false, error: null, url: null, copied: false, existing: null }); void loadExistingShares(d.id); }}>แชร์ไฟล์</button>
          {!ctxMenu.doc.deletedAt && <button type="button" role="menuitem" onClick={() => { const id = ctxMenu.doc.id; setCtxMenu(null); moveBy(id, -1); }}>เลื่อนขึ้น</button>}
          {!ctxMenu.doc.deletedAt && <button type="button" role="menuitem" onClick={() => { const id = ctxMenu.doc.id; setCtxMenu(null); moveBy(id, 1); }}>เลื่อนลง</button>}
          <button type="button" role="menuitem" aria-expanded={ctxMenu.moving} onClick={() => setCtxMenu({ ...ctxMenu, moving: !ctxMenu.moving })}>ย้ายไปโฟลเดอร์</button>
          {ctxMenu.moving && (
            <div className="v2-ctx-sub" role="group" aria-label="เลือกโฟลเดอร์">
              {[{ id: null as string | null, name: "ไฟล์ทั้งหมด" }, ...docs.folders.map((f) => ({ id: f.id as string | null, name: f.name }))].map((f) => (
                <button type="button" role="menuitem" key={f.id ?? "root"} className={ctxMenu.doc.folderId === f.id ? "is-current" : ""} onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void act("ย้ายไฟล์แล้ว", () => docs.moveToFolder(d.id, f.id)); }}>{f.name}</button>
              ))}
            </div>
          )}
          <button type="button" role="menuitem" className="is-danger" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); void trashIds([d.id]); }}>ลบ</button>
        </>
      )}
      <button type="button" role="menuitem" onClick={() => { const d = ctxMenu.doc; setCtxMenu(null); setDetailDoc(d); }}>รายละเอียด</button>
      </>
      )}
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
            {d.purgeAt && <><dt>ลบถาวรภายใน</dt><dd>{dateLabel(d.purgeAt)}</dd></>}
            <dt>รหัสตรวจสอบ</dt><dd className="v2-details-hash">{d.sha256 || "—"}</dd>
          </dl>
          <div className="v2-dialog-actions">
            <button type="button" className="v2-btn" onClick={() => setDetailDoc(null)}>ปิด</button>
          </div>
        </div>
      </div>
    );
  })();

  async function bulkRun(label: string, ids: string[], fn: (id: string) => Promise<unknown>) {
    let done = 0;
    for (const id of ids) {
      try { await fn(id); done++; } catch { /* keep going; the count shows what failed */ }
    }
    setMarked([]);
    setNotice(`${label} ${done} จาก ${ids.length} ไฟล์`);
  }

  // Move files to trash and offer a one-click undo in the toast.
  async function trashIds(ids: string[]) {
    if (selectedId && ids.includes(selectedId)) setSelectedId(null);
    const moved: string[] = [];
    for (const id of ids) {
      try { await docs.moveToTrash(id); moved.push(id); } catch { /* count shows what failed */ }
    }
    setMarked([]);
    if (moved.length === 0) { setNotice("ย้ายไปถังขยะไม่สำเร็จ"); return; }
    const text = ids.length > 1 ? `ย้ายไปถังขยะแล้ว ${moved.length} จาก ${ids.length} ไฟล์` : "ย้ายไปถังขยะแล้ว";
    setNotice(text, () => {
      void (async () => {
        for (const id of moved) { try { await docs.restore(id); } catch { /* keep going */ } }
        setNotice("กู้คืนแล้ว");
      })();
    });
  }
  // One file downloads as-is; several files download together as one ZIP.
  async function bulkDownload(ids: string[]) {
    const picked = ids.map((id) => docs.active.find((x) => x.id === id)).filter((d): d is DocumentRecord => Boolean(d));
    if (picked.length === 0) return;
    if (picked.length === 1) {
      try { downloadBlob(await docs.openContentBlob(picked[0].id), picked[0].name); setNotice("ดาวน์โหลดแล้ว"); }
      catch (cause) { setNotice(cause instanceof Error ? cause.message : "ดาวน์โหลดไม่สำเร็จ"); }
      return;
    }
    const total = picked.reduce((sum, d) => sum + d.size, 0);
    if (total > ZIP_MAX_BYTES) { setNotice("รวมกันเกิน 500 MB ให้ดาวน์โหลดทีละไฟล์แทน"); return; }
    setNotice(`กำลังรวม ${picked.length} ไฟล์เป็น ZIP…`);
    try {
      const used = new Set<string>();
      const entries: { name: string; data: Uint8Array }[] = [];
      for (const d of picked) {
        let name = d.name;
        for (let n = 2; used.has(name); n++) name = d.name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
        used.add(name);
        entries.push({ name, data: new Uint8Array(await (await docs.openContentBlob(d.id)).arrayBuffer()) });
      }
      downloadBlob(buildZip(entries), `ไฟล์ที่เลือก ${picked.length} รายการ.zip`);
      setNotice(`ดาวน์โหลดแล้ว ${picked.length} ไฟล์ใน ZIP`);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "รวมไฟล์ไม่สำเร็จ");
    }
  }

  async function emptyTrash() {
    const ids = docs.trash.map((d) => d.id);
    let done = 0;
    for (const id of ids) { try { await docs.deletePermanently(id); done++; } catch { /* keep going */ } }
    setNotice(`ล้างถังขยะแล้ว ${done} จาก ${ids.length} ไฟล์`);
  }

  // Share: create a link through the same endpoint the sharing tool uses.
  type ShareItem = { id: string; document_id: string; expires_at: string; allow_download: number; revoked_at: string | null; access_count: number; share_url: string | null; password_protected: number };
  const [shareDlg, setShareDlg] = useState<{ doc: DocumentRecord; hours: number; allowDownload: boolean; password: string; busy: boolean; error: string | null; url: string | null; copied: boolean; existing: ShareItem[] | null } | null>(null);
  async function shareApi(path: string, init?: { method?: string; body?: string }) {
    const response = await fetch(apiBase + path, { method: init?.method ?? "GET", body: init?.body, headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" }, cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "ทำรายการไม่สำเร็จ");
    return payload;
  }
  // Loads the links that already exist for this file so they can be managed in the same dialog.
  async function loadExistingShares(docId: string) {
    try {
      const payload = await shareApi("/api/archive/shares");
      const list = ((payload.shares ?? []) as ShareItem[]).filter((x) => x.document_id === docId);
      setShareDlg((cur) => cur && cur.doc.id === docId ? { ...cur, existing: list } : cur);
    } catch (cause) {
      setShareDlg((cur) => cur && cur.doc.id === docId ? { ...cur, error: cause instanceof Error ? cause.message : "โหลดลิงก์แชร์ไม่สำเร็จ" } : cur);
    }
  }
  async function manageShare(item: ShareItem, action: "toggle" | "delete") {
    if (!shareDlg) return;
    if (action === "delete" && !await askConfirm("ลบลิงก์นี้อย่างถาวร? ผู้ที่มีลิงก์เดิมจะเปิดไม่ได้อีก")) return;
    setShareDlg({ ...shareDlg, busy: true, error: null });
    try {
      if (action === "toggle") await shareApi(`/api/archive/shares/${encodeURIComponent(item.id)}`, { method: "PATCH", body: JSON.stringify({ active: Boolean(item.revoked_at) }) });
      else await shareApi(`/api/archive/shares/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      setShareDlg((cur) => cur && { ...cur, busy: false });
      await loadExistingShares(shareDlg.doc.id);
    } catch (cause) {
      setShareDlg((cur) => cur && { ...cur, busy: false, error: cause instanceof Error ? cause.message : "ทำรายการไม่สำเร็จ" });
    }
  }
  const shareStatus = (item: ShareItem) => item.revoked_at ? "ปิดอยู่" : new Date(item.expires_at).getTime() < Date.now() ? "หมดอายุ" : "ใช้งาน";
  async function createShareLink() {
    if (!shareDlg) return;
    if (shareDlg.password && shareDlg.password.length < 8) { setShareDlg({ ...shareDlg, error: "รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร" }); return; }
    setShareDlg({ ...shareDlg, busy: true, error: null });
    try {
      const response = await fetch(apiBase + "/api/archive/shares", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: shareDlg.doc.id, expiresInHours: shareDlg.hours, password: shareDlg.password, allowDownload: shareDlg.allowDownload }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.share?.url) throw new Error(payload.error || "สร้างลิงก์แชร์ไม่สำเร็จ");
      setShareDlg((cur) => cur && { ...cur, busy: false, url: payload.share.url, password: "" });
      void loadExistingShares(shareDlg.doc.id);
    } catch (cause) {
      setShareDlg((cur) => cur && { ...cur, busy: false, error: cause instanceof Error ? cause.message : "สร้างลิงก์แชร์ไม่สำเร็จ" });
    }
  }
  async function copyShareUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setShareDlg((cur) => cur && { ...cur, copied: true });
    } catch {
      setShareDlg((cur) => cur && { ...cur, error: "คัดลอกอัตโนมัติไม่ได้ กรุณาคัดลอกลิงก์ด้วยตนเอง" });
    }
  }
  const shareEl = shareDlg && (
    <div className="v2-dialog-backdrop" onClick={() => !shareDlg.busy && setShareDlg(null)}>
      <form className="v2-dialog v2-share" role="dialog" aria-modal="true" aria-label="แชร์ไฟล์" onClick={(e) => e.stopPropagation()} onSubmit={(e) => { e.preventDefault(); if (shareDlg.url) void copyShareUrl(shareDlg.url); else void createShareLink(); }}>
        <h2>แชร์ {shareDlg.doc.name}</h2>
        {shareDlg.existing && shareDlg.existing.length > 0 && (
          <div className="v2-share-list" aria-label="ลิงก์ที่มีอยู่แล้ว">
            <span className="v2-share-head">ลิงก์ที่ใช้งานอยู่ ({shareDlg.existing.filter((i) => shareStatus(i) === "ใช้งาน").length})</span>
            {shareDlg.existing.filter((i) => shareStatus(i) === "ใช้งาน").map((item) => (
              <div key={item.id} className="v2-share-item">
                <div className="v2-share-meta">
                  <strong>{shareStatus(item)}</strong>
                  <span>หมดอายุ {dateLabel(item.expires_at)} · เปิดดู {item.access_count.toLocaleString("th-TH")} ครั้ง{item.password_protected ? " · มีรหัสผ่าน" : ""}</span>
                </div>
                <div className="v2-share-actions">
                  {item.share_url && !item.revoked_at && <button type="button" className="v2-link" onClick={() => void navigator.clipboard.writeText(item.share_url!).catch(() => undefined)}>คัดลอก</button>}
                  <button type="button" className="v2-link" disabled={shareDlg.busy} onClick={() => void manageShare(item, "toggle")}>{item.revoked_at ? "เปิดใช้งานอีกครั้ง" : "ปิดลิงก์"}</button>
                  <button type="button" className="v2-link v2-danger-text" disabled={shareDlg.busy} onClick={() => void manageShare(item, "delete")}>ลบ</button>
                </div>
              </div>
            ))}
            {shareDlg.existing.some((i) => shareStatus(i) !== "ใช้งาน") && (
              <details className="v2-share-old">
                <summary>ลิงก์ที่ปิดหรือหมดอายุแล้ว ({shareDlg.existing.filter((i) => shareStatus(i) !== "ใช้งาน").length})</summary>
                {shareDlg.existing.filter((i) => shareStatus(i) !== "ใช้งาน").map((item) => (
                  <div key={item.id} className="v2-share-item">
                    <div className="v2-share-meta">
                      <strong>{shareStatus(item)}</strong>
                      <span>หมดอายุ {dateLabel(item.expires_at)} · เปิดดู {item.access_count.toLocaleString("th-TH")} ครั้ง</span>
                    </div>
                    <div className="v2-share-actions">
                      <button type="button" className="v2-link" disabled={shareDlg.busy} onClick={() => void manageShare(item, "toggle")}>{item.revoked_at ? "เปิดใช้งานอีกครั้ง" : "ปิดลิงก์"}</button>
                      <button type="button" className="v2-link v2-danger-text" disabled={shareDlg.busy} onClick={() => void manageShare(item, "delete")}>ลบ</button>
                    </div>
                  </div>
                ))}
              </details>
            )}
          </div>
        )}
        {!shareDlg.url ? (
          <>
            <span className="v2-share-head">สร้างลิงก์ใหม่</span>
            <label className="v2-field"><span>หมดอายุใน</span>
              <select value={shareDlg.hours} onChange={(e) => setShareDlg({ ...shareDlg, hours: Number(e.target.value) })} disabled={shareDlg.busy}>
                <option value={1}>1 ชั่วโมง</option>
                <option value={24}>1 วัน</option>
                <option value={168}>7 วัน</option>
                <option value={720}>30 วัน</option>
              </select>
            </label>
            <label className="v2-check-row"><input type="checkbox" checked={shareDlg.allowDownload} onChange={(e) => setShareDlg({ ...shareDlg, allowDownload: e.target.checked })} disabled={shareDlg.busy} /><span>อนุญาตให้ดาวน์โหลด</span></label>
            <label className="v2-field"><span>รหัสผ่าน (ไม่บังคับ อย่างน้อย 8 ตัวอักษร)</span>
              <input type="password" autoComplete="new-password" value={shareDlg.password} onChange={(e) => setShareDlg({ ...shareDlg, password: e.target.value, error: null })} disabled={shareDlg.busy} />
            </label>
            {shareDlg.error && <div className="v2-alert" role="alert">{shareDlg.error}</div>}
            <div className="v2-dialog-actions">
              <button type="button" className="v2-btn" onClick={() => setShareDlg(null)} disabled={shareDlg.busy}>ยกเลิก</button>
              <button type="submit" className="v2-btn v2-primary" disabled={shareDlg.busy}>{shareDlg.busy ? "กำลังสร้าง…" : "สร้างลิงก์"}</button>
            </div>
          </>
        ) : (
          <>
            <div className="v2-share-url"><input readOnly value={shareDlg.url} onFocus={(e) => e.currentTarget.select()} aria-label="ลิงก์แชร์" /></div>
            {shareDlg.error && <div className="v2-alert" role="alert">{shareDlg.error}</div>}
            <div className="v2-dialog-actions">
              <button type="button" className="v2-btn" onClick={() => setShareDlg(null)}>ปิด</button>
              <button type="submit" className="v2-btn v2-primary">{shareDlg.copied ? "คัดลอกแล้ว" : "คัดลอกลิงก์"}</button>
            </div>
          </>
        )}
      </form>
    </div>
  );

  async function downloadDoc(doc: DocumentRecord) {
    try {
      downloadBlob(await docs.openContentBlob(doc.id), doc.name);
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "ดาวน์โหลดไม่สำเร็จ");
    }
  }

  const previewDoc = previewId ? docs.active.find((d) => d.id === previewId) ?? null : null;

  // Picking files opens a review dialog with previews; nothing uploads until the user confirms.
  // True when the drag carries files from the computer (not an internal file move).
  function isFileDrag(e: React.DragEvent) {
    return !dragId && Array.from(e.dataTransfer?.types || []).includes("Files");
  }
  function onPick(files: FileList | null) {
    if (!files || files.length === 0) return;
    setUploadReview({ files: Array.from(files), target: view === "folder" ? folderId : null });
    if (fileInput.current) fileInput.current.value = "";
  }

  async function confirmUpload() {
    if (!uploadReview) return;
    const { files, target } = uploadReview;
    setUploadReview(null);
    let ok = 0;
    const failed: string[] = [];
    const arrived: string[] = [];
    for (const file of files) {
      try {
        const created = await docs.upload(file, undefined, undefined, target);
        arrived.push(created.id);
        ok++;
      } catch (cause) {
        failed.push(`${file.name}: ${cause instanceof Error ? cause.message : "ไม่สำเร็จ"}`);
      }
    }
    if (arrived.length > 0) {
      // Take the user to where the new files landed and highlight them.
      if (!target) {
        setView("all");
        setFolderId(null);
      }
      setArrivedIds(arrived);
    }
    if (failed.length === 0) setNotice(`อัปโหลดแล้ว ${ok} ไฟล์ · ไปที่ไฟล์ใหม่แล้ว`);
    else setNotice(`สำเร็จ ${ok} ไฟล์ · ไม่สำเร็จ ${failed.length} ไฟล์ (${failed[0]}${failed.length > 1 ? ` และอีก ${failed.length - 1} ไฟล์` : ""})`);
  }

  // After an upload, scroll the first new file into view; every new file glows for about 15 seconds.
  useEffect(() => {
    if (arrivedIds.length === 0) return;
    const first = document.querySelector<HTMLElement>(`[data-doc-id="${CSS.escape(arrivedIds[0])}"]`);
    first?.scrollIntoView({ behavior: "smooth", block: "center" });
    const timer = window.setTimeout(() => setArrivedIds([]), 15000);
    return () => window.clearTimeout(timer);
  }, [arrivedIds]);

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
      setPreviewOver(null);
      if (!id) return;
      const ids = marked.includes(id) && marked.length > 1 ? marked : [id];
      const movable = ids.filter((i) => {
        const doc = docs.active.find((d) => d.id === i);
        return doc && (doc.folderId ?? null) !== target;
      });
      if (!movable.length) return;
      void bulkRun("ย้ายไฟล์แล้ว", movable, (i) => docs.moveToFolder(i, target));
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
    if (!await askConfirm(`ลบโฟลเดอร์ "${f.name}"? ไฟล์ข้างในจะไม่ถูกลบ แต่จะกลับไปอยู่ในไฟล์ทั้งหมด`)) return;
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
      className={"v2-nav" + (active ? " is-active" : "") + (count === 0 ? " is-empty" : "") + (drop !== undefined && dropKey === (drop ?? "root") ? " is-drop" : "")}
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
    <aside className={"v2-side" + (sideCollapsed ? " is-collapsed" : "")} aria-label="เมนู">
      <div className="v2-brand"><BrandMark className="v2-mark" /><span className="v2-brand-text">Backupmilky</span><button type="button" className="v2-side-toggle" onClick={toggleSide} aria-expanded={!sideCollapsed} aria-label={sideCollapsed ? "ขยายเมนู" : "ย่อเมนู"} title={sideCollapsed ? "ขยายเมนู" : "ย่อเมนู"}>{sideCollapsed ? "›" : "‹"}</button></div>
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
          <p className="v2-tool-desc">{TOOL_DESC[activeTool]}</p>
          <Suspense fallback={<div className="v2-empty"><strong>กำลังเปิดหน้า…</strong></div>}>
            {view === "assistant" ? <ArchiveAI tab={activeTool as "assistant" | "download" | "extract" | "compare" | "map"} onTab={(t) => setToolTab(t)} /> : <ArchiveIntelligence tab={INTEL_LABEL[activeTool]} onTab={(t) => setToolTab(INTEL_ID[t])} />}
          </Suspense>
        </main>
        {tabBar}
      </div>
    );
  }
  return (
    <div
      className={"v2" + (view === "storage" ? " is-storage" : "") + (fileDragging ? " is-file-drop" : "")}
      onDragEnter={(e) => { if (isFileDrag(e)) { e.preventDefault(); setFileDragging(true); } }}
      onDragOver={(e) => { if (isFileDrag(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } }}
      onDragLeave={(e) => { if (isFileDrag(e) && !e.currentTarget.contains(e.relatedTarget as Node | null)) setFileDragging(false); }}
      onDrop={(e) => { if (!isFileDrag(e)) return; e.preventDefault(); setFileDragging(false); if (view !== "storage") void onPick(e.dataTransfer.files); }}
    >
      {fileDragging && (
        <div className="v2-file-drop-overlay" aria-hidden="true">
          <strong>วางไฟล์ที่นี่เพื่ออัปโหลด</strong>
          <span>ปล่อยเมาส์เพื่อเริ่มอัปโหลด</span>
        </div>
      )}
      {sideEl}

      <main className="v2-main">
        {fileMenuEl}
        {detailEl}
        {renameEl}
        {shareEl}
        {uploadReview && (() => {
          const total = uploadReview.files.reduce((sum, f) => sum + f.size, 0);
          const destination = uploadReview.target ? docs.folders.find((f) => f.id === uploadReview.target)?.name ?? "โฟลเดอร์" : "ไฟล์ทั้งหมด";
          return (
            <div className="v2-dialog-backdrop" onClick={() => setUploadReview(null)}>
              <div className="v2-dialog v2-upload-review" role="dialog" aria-modal="true" aria-label="ตรวจไฟล์ก่อนอัปโหลด" onClick={(e) => e.stopPropagation()}>
                <h2>อัปโหลด {uploadReview.files.length} ไฟล์</h2>
                <p className="v2-upload-meta">ไปที่ {destination} · รวม {formatDocumentSize(total)}</p>
                <ul className="v2-upload-list">
                  {uploadReview.files.map((file, i) => (
                    <li key={file.name + i} className="v2-upload-item">
                      <div className="v2-upload-thumb"><CardThumb name={file.name} mimeType={file.type} kind={guessKind(file.name)} load={() => Promise.resolve(file)} /></div>
                      <div className="v2-upload-info">
                        <strong title={file.name}>{file.name}</strong>
                        <span>{formatDocumentSize(file.size)} · {guessKind(file.name)}</span>
                      </div>
                      <button type="button" className="v2-link" onClick={() => setUploadReview((cur) => cur && { ...cur, files: cur.files.filter((_, j) => j !== i) })}>เอาออก</button>
                    </li>
                  ))}
                </ul>
                <div className="v2-dialog-actions">
                  <button type="button" className="v2-btn" onClick={() => setUploadReview(null)}>ยกเลิก</button>
                  <button type="button" className="v2-btn v2-primary" disabled={uploadReview.files.length === 0} onClick={() => void confirmUpload()}>อัปโหลด {uploadReview.files.length} ไฟล์</button>
                </div>
              </div>
            </div>
          );
        })()}
        {marked.length > 0 && (
          <div className="v2-bulk" role="toolbar" aria-label="ทำกับไฟล์ที่เลือก">
            <strong>เลือก {marked.length} ไฟล์</strong>
            <button type="button" className="v2-btn" onClick={() => void bulkDownload(marked)}>ดาวน์โหลด</button>
            <button type="button" className="v2-btn" onClick={() => void bulkRun("ปักหมุดแล้ว", marked, (id) => docs.setPinned(id, true))}>ปักหมุด</button>
            <label className="v2-btn v2-select-wrap">ย้ายไปโฟลเดอร์
              <select value="" onChange={async (e) => { const v = e.target.value; const ids = marked; const label = v === "__root" ? "ไฟล์ทั้งหมด" : docs.folders.find((f) => f.id === v)?.name ?? "โฟลเดอร์"; if (v && await askConfirm(`ย้าย ${ids.length} ไฟล์ไปที่ ${label}?`)) void bulkRun("ย้ายไฟล์แล้ว", ids, (id) => docs.moveToFolder(id, v === "__root" ? null : v)); }}>
                <option value="" disabled>เลือกโฟลเดอร์</option>
                <option value="__root">ไฟล์ทั้งหมด</option>
                {docs.folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
              </select>
            </label>
            {view !== "trash" && <button type="button" className="v2-btn v2-danger" onClick={() => void trashIds(marked)}>ลบ</button>}
            <button type="button" className="v2-btn" onClick={() => setMarked([])}>ยกเลิก</button>
          </div>
        )}
        {view !== "storage" && (
        <>
        <header className="v2-top">
          <div className="v2-search-wrap"><input className="v2-search" type="search" placeholder="ค้นหาชื่อไฟล์" aria-label="ค้นหาไฟล์" value={query} onChange={(e) => setQuery(e.target.value)} />{query && <button className="v2-clear" onClick={() => setQuery("")} aria-label="ล้างคำค้น"><Icon name="close" size={14} /></button>}</div>
          <details className="v2-filters">
            <summary>ตัวกรอง{(sizeFilter !== "all" || ageFilter !== "all") ? " · ใช้อยู่" : ""}</summary>
            <div className="v2-filters-body">
              <select className="v2-select" value={sizeFilter} onChange={(e) => setSizeFilter(e.target.value as "all" | "small" | "medium" | "large")} aria-label="ขนาดไฟล์">
                <option value="all">ทุกขนาด</option>
                <option value="small">น้อยกว่า 1 MB</option>
                <option value="medium">1–10 MB</option>
                <option value="large">มากกว่า 10 MB</option>
              </select>
              <select className="v2-select" value={ageFilter} onChange={(e) => setAgeFilter(e.target.value as "all" | "7" | "30" | "365")} aria-label="แก้ไขภายใน">
                <option value="all">ทุกช่วงเวลา</option>
                <option value="7">7 วันล่าสุด</option>
                <option value="30">30 วันล่าสุด</option>
                <option value="365">1 ปีล่าสุด</option>
              </select>
            </div>
          </details>
          <select className="v2-select" value={sort} onChange={(e) => setSort(e.target.value as "new" | "name" | "size" | "manual")} aria-label="เรียงตาม">
            <option value="new">ล่าสุดก่อน</option>
            <option value="name">ชื่อ A–Z</option>
            <option value="size">ขนาด</option>
            <option value="manual">ลำดับเอง (ลากวาง)</option>
          </select>
          {(sort !== "new" || sortReverse) && <button type="button" className="v2-sort-reset" onClick={() => { setSort("new"); setSortReverse(false); }} title="กลับไปเรียงตามล่าสุดก่อน">เรียงใหม่</button>}
          <button type="button" className="v2-sort-dir" aria-pressed={sortReverse} aria-label="สลับลำดับการเรียง" title={sortReverse ? "สลับกลับเป็นลำดับเดิม" : "สลับลำดับการเรียง"} onClick={() => setSortReverse((v) => !v)}>{sortReverse ? "↑" : "↓"}</button>
          <div className="v2-seg" role="group" aria-label="รูปแบบการแสดงผล">
            <button type="button" aria-pressed={mode === "list"} onClick={() => setMode("list")}>รายการ</button>
            <button type="button" aria-pressed={mode === "grid"} onClick={() => setMode("grid")}>การ์ด</button>
          </div>
          <button className="v2-btn v2-upload" onClick={() => fileInput.current?.click()} disabled={docs.busy}><Icon name="upload" size={15} />อัปโหลด</button>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => void onPick(e.target.files)} />
        </header>

        <button className="v2-drop" onClick={() => fileInput.current?.click()} disabled={docs.busy}>
          <strong>{docs.busy ? "กำลังอัปโหลด…" : "ลากไฟล์มาวางหรือกดเพื่อเลือก"}</strong>
          <span>{view === "folder" ? "ไฟล์ใหม่จะเข้าโฟลเดอร์นี้" : "ไฟล์ใหม่จะอยู่ในไฟล์ทั้งหมด"}</span>
        </button>
        </>
        )}

        <div className="v2-head">
          <div>
            {view === "folder" && (
              <nav className="v2-crumbs" aria-label="ตำแหน่งปัจจุบัน">
                <button type="button" onClick={() => go("all")}>ไฟล์ทั้งหมด</button>
                <span aria-hidden="true">/</span>
                <span aria-current="page">{heading}</span>
              </nav>
            )}
            <h1>{heading}</h1>
            <p>{view === "storage" ? "สรุปการใช้พื้นที่ของคุณ" : docs.loading ? "กำลังโหลด…" : view === "folders" ? `${docs.folders.length} โฟลเดอร์` : (query || kind) ? `พบ ${list.length.toLocaleString("th-TH")} จาก ${base.length.toLocaleString("th-TH")} รายการ` : view === "all" && !kind ? "" : `${list.length} รายการ`}</p>
            {view === "trash" && docs.trash.length > 0 && <button type="button" className="v2-btn v2-danger v2-empty-trash" onClick={async () => { if (await askConfirm(`ลบถาวร ${docs.trash.length} ไฟล์ในถังขยะ? ไม่สามารถกู้คืนได้`)) void emptyTrash(); }}>ล้างถังขยะ</button>}
          </div>
        </div>

        {notices.length > 0 && (
          <div className="v2-toast-stack" role="status" aria-live="polite">
            {notices.map((n) => (
              <div key={n.id} className="v2-notice v2-toast">
                <button type="button" className="v2-toast-text" onClick={() => setNotices((cur) => cur.filter((x) => x.id !== n.id))}>{n.text}</button>
                {n.undo && <button type="button" className="v2-toast-undo" onClick={() => { n.undo?.(); setNotices((cur) => cur.filter((x) => x.id !== n.id)); }}>เลิกทำ</button>}
              </div>
            ))}
          </div>
        )}
        {docs.error && <div className="v2-alert" role="alert">{docs.error}</div>}

        {view === "storage" ? (
          <div className="v2-storage-page">
            <nav className="v2-toolrow v2-slide" role="tablist" aria-label="เลือกมุมมองพื้นที่" ref={storageSlide.navRef}>
              <button type="button" role="tab" aria-selected={storageTab === "overview"} className={storageTab === "overview" ? "is-active" : ""} onClick={() => setStorageTab("overview")}>ภาพรวม</button>
{canAdmin &&               <button type="button" role="tab" aria-selected={storageTab === "admin"} className={storageTab === "admin" ? "is-active" : ""} onClick={() => setStorageTab("admin")}>ระบบหลังบ้าน</button>}
              {storageSlide.box && <span className="v2-slide-ind" aria-hidden="true" style={{ transform: `translateX(${storageSlide.box.left}px)`, width: storageSlide.box.width }} />}
            </nav>
            {storageTab === "admin" ? <Suspense fallback={<div className="v2-empty"><strong>กำลังเปิดหน้า…</strong></div>}><BackofficeStorage /></Suspense>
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
                  <div className="v2-meter-row"><div className="v2-meter v2-meter-lg"><span style={{ width: Math.min(100, u.freeUsagePercent) + "%" }} /></div><span className="v2-meter-label">ใช้ {u.freeUsagePercent.toLocaleString("th-TH", { maximumFractionDigits: 1 })}% ของเพดานอ้างอิง</span></div>
                  {(() => {
                    const activeBytes = sum(docs.active);
                    const trashBytes = sum(docs.trash);
                    const total = activeBytes + trashBytes;
                    const activePct = total > 0 ? (activeBytes / total) * 100 : 0;
                    return (
                      <section className="v2-stor-sec v2-breakdown">
                        <h3>สัดส่วนไฟล์ในคลัง</h3>
                        <div className="v2-breakdown-bar" role="img" aria-label={"ใช้งาน " + activePct.toFixed(0) + "% ถังขยะ " + (100 - activePct).toFixed(0) + "%"}>
                          <span className="is-active" style={{ width: activePct + "%" }} />
                          <span className="is-trash" style={{ width: (100 - activePct) + "%" }} />
                        </div>
                        <dl>
                          <div><dt><i className="v2-legend is-active" /> ใช้งาน</dt><dd>{formatDocumentSize(activeBytes)}</dd></div>
                          <div><dt><i className="v2-legend is-trash" /> ถังขยะ</dt><dd>{formatDocumentSize(trashBytes)}</dd></div>
                        </dl>
                      </section>
                    );
                  })()}
                  <section className="v2-stor-sec">
                    <h3>ที่เก็บไฟล์</h3>
                    <dl>
                      <div><dt>พื้นที่ที่ใช้</dt><dd>{formatDocumentSize(u.usedBytes)}</dd></div>
                      <div><dt>เวอร์ชันของไฟล์</dt><dd>{u.fileVersions.toLocaleString("th-TH")}</dd></div>
                      {u.overFreeBytes > 0 && <div><dt>เกินเพดานอ้างอิง</dt><dd>{formatDocumentSize(u.overFreeBytes)}</dd></div>}
                    </dl>
                  </section>
                  <section className="v2-stor-sec">
                    <h3>ทะเบียนไฟล์</h3>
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
          <div className="v2-empty"><strong>{view === "trash" ? "ถังขยะว่างอยู่" : query ? "ไม่พบไฟล์ที่ตรงกับคำค้น" : "ยังไม่มีไฟล์ในมุมมองนี้"}</strong><span>{view === "trash" ? "ไฟล์ที่ย้ายไปถังขยะจะแสดงที่นี่" : query ? "ลองใช้คำอื่น หรือล้างการค้นหา" : "ลากไฟล์มาวาง หรือกดอัปโหลดเพื่อเริ่มต้น"}</span>{view === "all" && !query && !kind && <ol className="v2-steps"><li>กดอัปโหลดหรือลากไฟล์มาวางด้านบน</li><li>คลิกขวาไฟล์เพื่อเปิด ดาวน์โหลด แชร์ หรือย้ายโฟลเดอร์</li><li>ไฟล์ที่ลบจะอยู่ในถังขยะก่อน กู้คืนได้ทันที</li></ol>}{view !== "trash" && !query && <button type="button" className="v2-btn v2-upload" onClick={() => fileInput.current?.click()} disabled={docs.busy}><Icon name="upload" size={15} />อัปโหลดไฟล์แรก</button>}{query && <button type="button" className="v2-link" onClick={() => setQuery("")}>ล้างการค้นหา</button>}</div>
        ) : docs.loading && list.length === 0 ? (
          <div className={mode === "grid" ? "v2-grid v2-skel" : "v2-list v2-skel"} aria-busy="true" aria-label="กำลังโหลดไฟล์">
            {Array.from({ length: 6 }).map((_, i) => mode === "grid" ? <div key={i} className="v2-skel-card"><i /><i /></div> : <div key={i} className="v2-skel-row"><i /><i /></div>)}
          </div>
        ) : mode === "list" ? (
          <div className={"v2-list" + (marked.length > 0 ? " has-bulk" : "")} onContextMenu={onContextMenuFiles} onPointerDown={(e) => { pressStart(e); bandDown(e); }} onPointerMove={(e) => pressMove(e)} onPointerUp={pressEnd} onPointerCancel={pressEnd}>
            <div className="v2-list-head" aria-hidden="true"><span>ชื่อไฟล์</span><span>ประเภท</span><span>ขนาด</span><span>แก้ไขล่าสุด</span></div>
            {shown.map((d) => (
              <button key={d.id} data-doc-id={d.id} data-kind={d.kind} onKeyDown={(e) => moveKey(e, d.id)} onPointerDown={(e) => touchStart(e, d.id)} onPointerMove={touchMove} onPointerUp={touchEnd} onPointerCancel={touchEnd} title={GESTURE_HINT} className={(d.id === selectedId ? "v2-row is-selected" : "v2-row") + (dragId === d.id ? " is-dragging" : "") + (arrivedIds.includes(d.id) ? " is-arrived" : "") + (marked.includes(d.id) ? " is-marked" : "") + (d.pinned ? " is-pinned" : "")} draggable={view !== "trash"} onDragStart={dragStartDoc(d.id)} onDragEnter={enterPreview(d.id)} onDragOver={reorderOver} onDrop={reorderDrop(d.id)} onDragEnd={endPreview} onClick={(e) => pickDoc(e, d.id)} onDoubleClick={() => view !== "trash" && openDoc(d)}>
                <span className="v2-name" title={d.name}>{d.pinned && <span className="v2-pin-mark" title="ปักหมุดไว้" aria-label="ปักหมุดไว้"><Icon name="pin" size={12} /><em>ปักหมุด</em></span>}{d.name}</span>
                <span className={"v2-badge k-" + d.kind}><KindIcon kind={d.kind} />{KIND_LABEL[d.kind as Kind] ?? d.kind}</span>
                <span className="v2-muted">{formatDocumentSize(d.size)}</span>
                <span className="v2-muted">{dateLabel(d.updatedAt)}</span>
                {view !== "trash" && canPreview(d.name) && <span role="button" tabIndex={0} className="v2-eye" data-tip="ดูตัวอย่าง" aria-label={"ดูตัวอย่าง " + d.name} title="ดูตัวอย่าง" onClick={(e) => { e.stopPropagation(); openDoc(d); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); openDoc(d); } }}><Icon name="eye" size={15} /></span>}
              </button>
            ))}
            {bandEl}
          </div>
        ) : (
          <div className={"v2-grid" + (marked.length > 0 ? " has-bulk" : "")} onContextMenu={onContextMenuFiles} onPointerDown={(e) => { pressStart(e); bandDown(e); }} onPointerMove={(e) => pressMove(e)} onPointerUp={pressEnd} onPointerCancel={pressEnd}>
            {shown.map((d) => (
              <button key={d.id} data-doc-id={d.id} data-kind={d.kind} onKeyDown={(e) => moveKey(e, d.id)} onPointerDown={(e) => touchStart(e, d.id)} onPointerMove={touchMove} onPointerUp={touchEnd} onPointerCancel={touchEnd} title={GESTURE_HINT} className={(d.id === selectedId ? "v2-card is-selected" : "v2-card") + (dragId === d.id ? " is-dragging" : "") + (arrivedIds.includes(d.id) ? " is-arrived" : "") + (marked.includes(d.id) ? " is-marked" : "") + (d.pinned ? " is-pinned" : "")} draggable={view !== "trash"} onDragStart={dragStartDoc(d.id)} onDragEnter={enterPreview(d.id)} onDragOver={reorderOver} onDrop={reorderDrop(d.id)} onDragEnd={endPreview} onClick={(e) => pickDoc(e, d.id)} onDoubleClick={() => view !== "trash" && openDoc(d)}>
                <span className={"v2-thumb k-" + d.kind}><CardThumb name={d.name} mimeType={d.mimeType} kind={d.kind} load={() => docs.openContentBlob(d.id)} />{d.pinned && <span className="v2-pin-ribbon" aria-label="ปักหมุดไว้"><Icon name="pin" size={11} />ปักหมุด</span>}</span>
                <span className="v2-name" title={d.name}>{d.name}</span>
                <span className="v2-muted">{formatDocumentSize(d.size)} · {dateLabel(d.updatedAt)}</span>
                {view !== "trash" && (
                  <span
                    role="button"
                    tabIndex={0}
                    className="v2-card-menu"
                    aria-label={"เมนูของ " + d.name}
                    title="เมนู"
                    onClick={(e) => { e.stopPropagation(); e.preventDefault(); const r = e.currentTarget.getBoundingClientRect(); openMenuFor(d.id, r.right, r.bottom); }}
                    onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); const r = e.currentTarget.getBoundingClientRect(); openMenuFor(d.id, r.right, r.bottom); } }}
                  >⋯</span>
                )}
              </button>
            ))}
            {bandEl}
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
              <>
              {selected.purgeAt && <p className="v2-purge-note">จะถูกลบถาวรภายใน {dateLabel(selected.purgeAt)}</p>}
              <div className="v2-actions">
                <button className="v2-btn v2-primary" onClick={() => void act("กู้คืนแล้ว", () => docs.restore(selected.id))}>กู้คืน</button>
                <button className="v2-btn v2-danger" onClick={async () => { if (await askConfirm("ลบถาวร? ไม่สามารถกู้คืนได้")) void act("ลบถาวรแล้ว", () => docs.deletePermanently(selected.id)); }}>ลบถาวร</button>
              </div>
              </>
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
                <button className="v2-btn v2-danger" onClick={() => void trashIds([selected.id])}>ย้ายไปถังขยะ</button>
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
                    {KIND_LABEL[previewDoc.kind as Kind] ?? previewDoc.kind} · {formatDocumentSize(previewDoc.size)} · {previewDoc.folderId ? docs.folders.find((f) => f.id === previewDoc.folderId)?.name ?? "โฟลเดอร์" : "ไฟล์ทั้งหมด"} · แก้ไข {dateLabel(previewDoc.updatedAt)}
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
                  <button className="pvx-btn" onClick={() => { const d = previewDoc; setShareDlg({ doc: d, hours: 24, allowDownload: true, password: "", busy: false, error: null, url: null, copied: false, existing: null }); void loadExistingShares(d.id); }}>แชร์</button>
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

// Nearest ancestor that scrolls vertically (used for edge auto-scroll while selecting).
function scrollParentOf(el: HTMLElement | null): HTMLElement | null {
  let p = el?.parentElement ?? null;
  while (p) {
    const o = getComputedStyle(p).overflowY;
    if ((o === "auto" || o === "scroll") && p.scrollHeight > p.clientHeight) return p;
    p = p.parentElement;
  }
  return null;
}
