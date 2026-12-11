import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import BrandedLoading from "./BrandedLoading";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { toast, Toaster } from "sonner";
import { useDocuments } from "./hooks/useDocuments";
import {
  getApiBaseUrl,
  getAuthApiBaseUrl,
  SESSION_STORAGE_KEY,
  isExpiredSessionError,
  signIn,
  signOut,
  validateSession,
  type SessionUser,
} from "./lib/auth-api";
import { formatDocumentSize, type DocumentRecord, type FolderRecord } from "./lib/document-api";
import ArchiveIcon, { type ArchiveIconName } from "./ArchiveIcon";
import ArchiveAssistantPopup from "./ArchiveAssistantPopup";
const PdfPreview = lazy(() => import("./PdfPreview"));
const ExcelPreview = lazy(() => import("./ExcelPreview"));
import AccountPanel from "./AccountPanel";
import UploadDashboard from "./UploadDashboard";
import ImagePreview from "./ImagePreview";
import MediaPreview from "./MediaPreview";
import DOMPurify from "dompurify";
import { fileExtension, parseCsvRows, readTextBlob, TextPreview } from "./TextPreview";
import { convertDocument, getExportOptions, printDocumentAsPdf } from "./lib/file-converter";

const filters = ["ทั้งหมด", "PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"] as const;
const folderIconOptions = [
  { value: "folder", label: "โฟลเดอร์" },
  { value: "briefcase", label: "งาน" },
  { value: "image", label: "รูปภาพ" },
  { value: "file-text", label: "เอกสาร" },
  { value: "star", label: "รายการโปรด" },
] as const;

const folderGlyphNames: readonly string[] = ["folder", "briefcase", "image", "file-text", "star"];

function FolderGlyph({ name = "folder", className = "", size = 22 }: { name?: string; className?: string; size?: number }) {
  const safeName: ArchiveIconName = folderGlyphNames.includes(name) ? name as ArchiveIconName : "folder";
  return <ArchiveIcon name={safeName} className={className} size={size} />;
}
type Section = "ภาพรวม" | "ทั้งหมด" | "เอกสาร" | "ปักหมุด" | "ล่าสุด" | "ถังขยะ" | "โฟลเดอร์";
type Kind = (typeof filters)[number];

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date(value));
}

function kindColor(kind: DocumentRecord["kind"]): string {
  return ({ PDF: "red", Excel: "green", Word: "blue", รูปภาพ: "amber", อื่นๆ: "gray" })[kind];
}

function isXlsxFile(name: string): boolean {
  return /\.xlsx$/i.test(name);
}

function GalleryThumbnail({ doc, active, enabled, load, onClick }: { doc: DocumentRecord; active: boolean; enabled: boolean; load: () => Promise<Blob>; onClick: () => void }) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const [src, setSrc] = useState("");
  const [blob, setBlob] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  const isImage = doc.kind === "รูปภาพ" || /\.(?:png|jpe?g|gif|webp|avif|bmp|svg|heic|heif|tif?f)$/i.test(doc.name);
  useEffect(() => {
    if (active) buttonRef.current?.scrollIntoView({ block: "nearest", inline: "center", behavior: "smooth" });
  }, [active]);
  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    setSrc("");
    setBlob(null);
    setFailed(false);
    if (!enabled || !isImage) return;
    void load().then((nextBlob) => {
      if (cancelled) return;
      objectUrl = URL.createObjectURL(nextBlob);
      setBlob(nextBlob);
      setSrc(objectUrl);
    }).catch(() => { if (!cancelled) setFailed(true); });
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [doc.id, enabled]);
  return <button ref={buttonRef} type="button" className={"papra-gallery-thumb " + (active ? "is-active" : "")} onClick={onClick} aria-current={active ? "true" : undefined} title={doc.name}>
    <span className="papra-gallery-thumb-preview">{src && isImage ? <ImagePreview src={src} blob={blob} name={doc.name} cacheKey={doc.id + ":" + doc.updatedAt} /> : <span className="papra-gallery-thumb-extension">{failed ? "!" : (fileExtension(doc.name).toUpperCase() || "FILE")}</span>}</span>
    <span className="papra-gallery-thumb-name">{doc.name}</span>
  </button>;
}

function LoginScreen({ onLogin, sessionError, onRetrySession }: { onLogin: (email: string, password: string) => Promise<void>; sessionError?: string; onRetrySession?: () => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await onLogin(email, password);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "เข้าสู่ระบบไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  };

  return (
    <main className="papra-login-shell">
      <form className="papra-login-card" onSubmit={submit}>
        <div className="papra-brand-mark">b.</div>
        <div className="papra-eyebrow">PERSONAL DOCUMENT ARCHIVE</div>
        <h1>เข้าสู่คลังเอกสาร</h1>
        <p>ลงชื่อเข้าใช้เพื่อเข้าถึงเอกสารส่วนตัวของคุณ</p>
        {sessionError && <div className="papra-login-error" role="alert">{sessionError}<button type="button" onClick={onRetrySession}>ลองตรวจสอบ Session อีกครั้ง</button></div>}
        <label htmlFor="login-email">อีเมล</label>
        <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="login-password">รหัสผ่าน</label>
        <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        {error && <div className="papra-login-error" role="alert">{error}</div>}
        <button className="papra-button papra-primary" type="submit" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
        <small>ระบบนี้ใช้บัญชีเดิมเท่านั้น ไม่เปิดสมัครสมาชิกจากหน้านี้</small>
      </form>
    </main>
  );
}

export default function DocumentArchive() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionCheckError, setSessionCheckError] = useState("");
  const [section, setSection] = useState<Section>("ภาพรวม");
  const [kind, setKind] = useState<Kind>("ทั้งหมด");
  const [query, setQuery] = useState("");
  const [advancedFiltersOpen, setAdvancedFiltersOpen] = useState(false);
  const [themeMode, setThemeMode] = useState<"light" | "dark" | "system">(() => {
    try {
      const saved = localStorage.getItem("backupmilky.theme");
      return saved === "dark" || saved === "system" ? saved : "light";
    } catch { return "light"; }
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);
  useEffect(() => { try { localStorage.setItem("backupmilky.theme", themeMode); } catch {} }, [themeMode]);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);
  const darkMode = themeMode === "dark" || (themeMode === "system" && systemDark);
  const cycleTheme = () => setThemeMode((current) => current === "light" ? "dark" : current === "dark" ? "system" : "light");
  const themeLabel = themeMode === "system" ? "ตามอุปกรณ์" : themeMode === "dark" ? "มืด" : "สว่าง";
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [minSizeKb, setMinSizeKb] = useState("");
  const [maxSizeKb, setMaxSizeKb] = useState("");
  const [folderFilter, setFolderFilter] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState("ใหม่ล่าสุด");
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [downloadTarget, setDownloadTarget] = useState<DocumentRecord | null>(null);
  const [downloadFormat, setDownloadFormat] = useState("original");
  const [exporting, setExporting] = useState(false);
  useEffect(() => {
    if (!selected) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = previousOverflow; };
  }, [selected?.id]);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewPdfSource, setPreviewPdfSource] = useState<{ url: string; headers: Record<string, string> } | null>(null);
  const [previewBlob, setPreviewBlob] = useState<Blob | null>(null);
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewHtml, setPreviewHtml] = useState("");
  const [previewError, setPreviewError] = useState("");
  const [sampleFiles, setSampleFiles] = useState<Array<DocumentRecord & { publicUrl: string }>>([]);
  const [sampleFolderMap, setSampleFolderMap] = useState<Record<string, string>>(() => {
    try { return JSON.parse(localStorage.getItem("backupmilky.sample-folder-map") || "{}") as Record<string, string>; }
    catch { return {}; }
  });
  const [samplePinnedIds, setSamplePinnedIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("backupmilky.sample-pinned") || "[]") as string[]; } catch { return []; }
  });
  const [sampleTrashIds, setSampleTrashIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("backupmilky.sample-trash") || "[]") as string[]; } catch { return []; }
  });
  const [samplePermanentlyDeletedIds, setSamplePermanentlyDeletedIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem("backupmilky.sample-deleted") || "[]") as string[]; } catch { return []; }
  });
  const [renameTarget, setRenameTarget] = useState<DocumentRecord | null>(null);
  const [moveTarget, setMoveTarget] = useState<DocumentRecord | null>(null);
  const [bulkMoveOpen, setBulkMoveOpen] = useState(false);
  const [bulkMoveFolderId, setBulkMoveFolderId] = useState("");
  const [bulkMoveError, setBulkMoveError] = useState("");
  const [moveFolderId, setMoveFolderId] = useState("");
  const [moveFolderQuery, setMoveFolderQuery] = useState("");
  const [moveError, setMoveError] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewMode, setViewMode] = useState<"grid" | "list" | "compact">(() => {
    try {
      const saved = localStorage.getItem("backupmilky.view-mode");
      return saved === "grid" || saved === "compact" ? saved : "list";
    } catch { return "list"; }
  });
  const [contextMenu, setContextMenu] = useState<
    | { type: "file"; doc: DocumentRecord; x: number; y: number }
    | { type: "folder"; folder: FolderRecord; x: number; y: number }
    | null
  >(null);
  const [shareTarget, setShareTarget] = useState<DocumentRecord | null>(null);
  const [shareExpiry, setShareExpiry] = useState("24");
  const [sharePassword, setSharePassword] = useState("");
  const [shareAllowDownload, setShareAllowDownload] = useState(true);
  const [shareBusy, setShareBusy] = useState(false);
  const [shareLink, setShareLink] = useState<{ url: string; expiresAt: string } | null>(null);
  const [shareError, setShareError] = useState("");
  useEffect(() => { try { localStorage.setItem("backupmilky.view-mode", viewMode); } catch {} }, [viewMode]);
  useEffect(() => {
    if (!contextMenu) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setContextMenu(null); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [contextMenu]);
  useEffect(() => {
    const handleWorkspaceKeys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target?.closest("input, textarea, select, [contenteditable='true']"));
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }
      if (event.key === "/" && !typing && !event.ctrlKey && !event.metaKey && !event.altKey) {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
      if (event.key === "Escape") {
        setProfileMenuOpen(false);
        setMobileMenu(false);
        setSelected(null);
      }
    };
    window.addEventListener("keydown", handleWorkspaceKeys);
    return () => window.removeEventListener("keydown", handleWorkspaceKeys);
  }, []);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState(false);
  const [folderSearch, setFolderSearch] = useState("");
  const [folderError, setFolderError] = useState("");
  const [folderEditId, setFolderEditId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState("#D69A36");
  const [folderIcon, setFolderIcon] = useState("folder");
  useEffect(() => { setSelectedIds([]); }, [section, kind, query, activeFolderId]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const apiBase = getApiBaseUrl();
  const token = typeof window === "undefined" ? "" : sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const documents = useDocuments(apiBase, user ? token : "");
  const csvPreviewRows = useMemo(
    () => previewText !== null && ["csv", "tsv"].includes(fileExtension(selected?.name || "")) ? parseCsvRows(previewText) : [],
    [previewText, selected?.name],
  );

  useEffect(() => {
    try { localStorage.setItem("backupmilky.sample-folder-map", JSON.stringify(sampleFolderMap)); } catch { /* storage may be unavailable */ }
  }, [sampleFolderMap]);
  useEffect(() => { try { localStorage.setItem("backupmilky.sample-pinned", JSON.stringify(samplePinnedIds)); } catch { /* storage may be unavailable */ } }, [samplePinnedIds]);
  useEffect(() => { try { localStorage.setItem("backupmilky.sample-trash", JSON.stringify(sampleTrashIds)); } catch { /* storage may be unavailable */ } }, [sampleTrashIds]);
  useEffect(() => { try { localStorage.setItem("backupmilky.sample-deleted", JSON.stringify(samplePermanentlyDeletedIds)); } catch { /* storage may be unavailable */ } }, [samplePermanentlyDeletedIds]);

  useEffect(() => {
    let mounted = true;
    fetch("/sample-files/manifest.json", { cache: "no-store" })
      .then((response) => response.ok ? response.json() : [])
      .then((files: Array<{ name: string; url: string; size: number; kind: DocumentRecord["kind"]; mimeType: string }>) => {
        if (!mounted) return;
        const now = new Date().toISOString();
        setSampleFiles(files.map((file, index) => ({ file, index })).filter(({ file, index }) => !samplePermanentlyDeletedIds.includes(`sample-${index}-${file.name}`)).map(({ file, index }) => ({
          id: `sample-${index}-${file.name}`,
          name: file.name,
          kind: file.kind,
          mimeType: file.mimeType,
          size: file.size,
          sha256: "",
          pinned: false,
          folderId: null,
          createdAt: now,
          updatedAt: now,
          deletedAt: null,
          purgeAt: null,
          publicUrl: file.url,
        })));
      })
      .catch(() => { if (mounted) setSampleFiles([]); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    let mounted = true;
    validateSession()
      .then((nextUser) => { if (mounted) setUser(nextUser); })
      .catch((cause) => {
        if (!mounted) return;
        if (isExpiredSessionError(cause)) {
          sessionStorage.removeItem(SESSION_STORAGE_KEY);
          setSessionCheckError("");
        } else {
          setSessionCheckError(cause instanceof Error ? cause.message : "ตรวจสอบ Session ไม่สำเร็จ กรุณาลองอีกครั้ง");
        }
      })
      .finally(() => { if (mounted) setCheckingSession(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!selected) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
      setPreviewPdfSource(null);
      setPreviewBlob(null);
      return;
    }
    let currentUrl = "";
    let cancelled = false;
    setPreviewUrl("");
    setPreviewPdfSource(null);
    setPreviewBlob(null);
    setPreviewText(null);
    setPreviewHtml("");
    setPreviewError("");
    const sample = sampleFiles.find((item) => item.id === selected.id);
    const source = sample ? sample.publicUrl : "";
    const loadPreview = async (url: string, blob: Blob) => {
      setPreviewUrl(url);
      setPreviewBlob(blob);
      const extension = fileExtension(selected.name);
      if (extension === "docx") {
        const arrayBuffer = await blob.arrayBuffer();
        const { default: mammoth } = await import("mammoth");
        const result = await mammoth.convertToHtml({ arrayBuffer });
        if (!cancelled) setPreviewHtml(DOMPurify.sanitize(result.value));
      }
      if (["txt", "md", "csv", "tsv", "json", "log", "yaml", "yml", "ini", "conf", "sql", "env"].includes(extension)) {
        let textContent = await readTextBlob(blob);
        if (extension === "json") { try { textContent = JSON.stringify(JSON.parse(textContent), null, 2); } catch { /* keep original source for invalid JSON */ } }
        if (!cancelled) setPreviewText(textContent);
      }
    };
    const open = async () => {
      try {
        if (!source && selected.name.toLowerCase().endsWith(".pdf")) {
          const stream = documents.openContentStream(selected.id);
          if (!cancelled) setPreviewPdfSource(stream);
          return;
        }
        let blob: Blob;
        if (source) {
          const response = await fetch(source);
          if (!response.ok) throw new Error("อ่านไฟล์ตัวอย่างไม่สำเร็จ");
          blob = await response.blob();
        } else {
          blob = await documents.openContentBlob(selected.id);
        }
        const url = URL.createObjectURL(blob);
        currentUrl = url;
        if (cancelled) {
          URL.revokeObjectURL(url);
          return;
        }
        await loadPreview(url, blob);
      } catch (cause) {
        if (!cancelled) setPreviewError(cause instanceof Error ? cause.message : "เปิดไฟล์ไม่สำเร็จ");
      }
    };
    void open();
    return () => {
      cancelled = true;
      if (currentUrl) URL.revokeObjectURL(currentUrl);
    };
  }, [selected?.id]);

  useEffect(() => {
    if (!notice) return;
    toast(notice);
    const timeout = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const active = documents.active;
  const demoActive = sampleFiles.filter((file) => !sampleTrashIds.includes(file.id)).map((file) => ({ ...file, folderId: sampleFolderMap[file.id] || null, pinned: samplePinnedIds.includes(file.id) }));
  const demoTrash = sampleFiles.filter((file) => sampleTrashIds.includes(file.id)).map((file) => ({ ...file, folderId: sampleFolderMap[file.id] || null, pinned: samplePinnedIds.includes(file.id), deletedAt: file.deletedAt || new Date().toISOString() }));
  const trash: DocumentRecord[] = [...demoTrash, ...documents.trash];
  const libraryItems: DocumentRecord[] = [...demoActive, ...active];
  const libraryTotal = documents.stats.total + demoActive.length;
  const recentTotal = documents.stats.recent + demoActive.length;
  const activeFolder = documents.folders.find((folder) => folder.id === activeFolderId) || null;
  const visible = useMemo(() => {
    let rows: DocumentRecord[] = section === "ถังขยะ" ? trash : libraryItems;
    if (section === "ปักหมุด") rows = rows.filter((item) => item.pinned);
    if (section === "โฟลเดอร์" && activeFolderId) rows = rows.filter((item) => item.folderId === activeFolderId);
    if (section === "ล่าสุด") {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      rows = rows.filter((item) => {
        const created = Date.parse(item.createdAt || "");
        const updated = Date.parse(item.updatedAt || "");
        return (Number.isFinite(created) && created >= cutoff) || (Number.isFinite(updated) && updated >= cutoff);
      }).sort((a, b) => Date.parse(b.createdAt || b.updatedAt || "") - Date.parse(a.createdAt || a.updatedAt || ""));
    }
    if (kind !== "ทั้งหมด") rows = rows.filter((item) => item.kind === kind);
    if (dateFrom || dateTo) rows = rows.filter((item) => {
      const day = (item.updatedAt || item.createdAt || "").slice(0, 10);
      return (!dateFrom || day >= dateFrom) && (!dateTo || day <= dateTo);
    });
    if (minSizeKb !== "") rows = rows.filter((item) => item.size >= Number(minSizeKb) * 1024);
    if (maxSizeKb !== "") rows = rows.filter((item) => item.size <= Number(maxSizeKb) * 1024);
    if (folderFilter) rows = rows.filter((item) => item.folderId === folderFilter);
    if (query.trim()) rows = rows.filter((item) => item.name.toLocaleLowerCase("th").includes(query.trim().toLocaleLowerCase("th")));
    if (sort === "ชื่อ A–Z") rows = [...rows].sort((a, b) => a.name.localeCompare(b.name, "th"));
    if (sort === "ขนาดไฟล์") rows = [...rows].sort((a, b) => b.size - a.size);
    if (sort === "เก่าสุด") rows = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return rows;
  }, [active, trash, libraryItems, section, activeFolderId, kind, query, sort, dateFrom, dateTo, minSizeKb, maxSizeKb, folderFilter]);

  useEffect(() => {
    if (!selected) return;
    const handlePreviewNavigation = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      const index = visible.findIndex((doc) => doc.id === selected.id);
      const next = visible[index + (event.key === "ArrowRight" ? 1 : -1)];
      if (next) { event.preventDefault(); setSelected(next); }
    };
    window.addEventListener("keydown", handlePreviewNavigation);
    return () => window.removeEventListener("keydown", handlePreviewNavigation);
  }, [selected?.id, visible]);

  const login = async (email: string, password: string) => {
    const session = await signIn(email, password);
    setUser(session.user);
  };

  const logout = async () => {
    await signOut();
    setUser(null);
    setSelected(null);
    setPreviewUrl("");
  };

  const selectedVisible = visible.filter((doc) => selectedIds.includes(doc.id));
  const selectedIndex = selected ? visible.findIndex((doc) => doc.id === selected.id) : -1;
  const loadGalleryThumbnail = async (doc: DocumentRecord): Promise<Blob> => {
    const sample = sampleFiles.find((item) => item.id === doc.id);
    if (sample) {
      const response = await fetch(sample.publicUrl);
      if (!response.ok) throw new Error("อ่านภาพตัวอย่างไม่สำเร็จ");
      return response.blob();
    }
    return documents.openContentBlob(doc.id);
  };
  const showFileContextMenu = (event: React.MouseEvent, doc: DocumentRecord) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ type: "file", doc, x: event.clientX, y: event.clientY });
  };
  const showFolderContextMenu = (event: React.MouseEvent, folder: FolderRecord) => {
    event.preventDefault();
    event.stopPropagation();
    setContextMenu({ type: "folder", folder, x: event.clientX, y: event.clientY });
  };
  const openContextMenuAt = (event: React.MouseEvent, item: DocumentRecord | (typeof documents.folders)[number], type: "file" | "folder") => {
    event.stopPropagation();
    const x = Math.min(event.clientX || 24, window.innerWidth - 236);
    const y = Math.min(event.clientY || 80, window.innerHeight - 330);
    setContextMenu(type === "file"
      ? { type, doc: item as DocumentRecord, x: Math.max(8, x), y: Math.max(8, y) }
      : { type, folder: item as FolderRecord, x: Math.max(8, x), y: Math.max(8, y) });
  };
  const downloadDocument = async (doc: DocumentRecord) => {
    setDownloadTarget(doc);
    setDownloadFormat("original");
  };
  const performExport = async () => {
    if (!downloadTarget || exporting) return;
    setExporting(true);
    try {
      const sample = sampleFiles.find((item) => item.id === downloadTarget.id);
      let sourceBlob: Blob;
      if (sample) {
        const response = await fetch(sample.publicUrl);
        if (!response.ok) throw new Error("อ่านไฟล์ต้นฉบับไม่สำเร็จ");
        sourceBlob = await response.blob();
      } else {
        sourceBlob = await documents.openContentBlob(downloadTarget.id);
      }
      const result = await convertDocument(sourceBlob, downloadTarget.name, downloadFormat);
      if (result.printHtml) {
        printDocumentAsPdf(result.printHtml);
        setDownloadTarget(null);
        setNotice("เปิดหน้าพิมพ์แล้ว เลือก “บันทึกเป็น PDF” เพื่อดาวน์โหลด");
        return;
      }
      if (!result.blob) throw new Error("ไม่พบไฟล์ผลลัพธ์หลังแปลง");
      const url = URL.createObjectURL(result.blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = result.filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2000);
      setDownloadTarget(null);
      setNotice(downloadFormat === "original" || downloadFormat === fileExtension(downloadTarget.name) ? "เริ่มดาวน์โหลดไฟล์แล้ว" : "แปลงไฟล์และเริ่มดาวน์โหลดแล้ว");
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : "แปลงหรือดาวน์โหลดไฟล์ไม่สำเร็จ");
    } finally {
      setExporting(false);
    }
  };
  const runFileContextAction = async (action: "open" | "pin" | "rename" | "move" | "download" | "share" | "trash" | "restore" | "permanent", doc: DocumentRecord) => {
    setContextMenu(null);
    if (action === "open") { setSelected(doc); return; }
    if (action === "rename") { setRenameTarget(doc); setRenameValue(doc.name); return; }
    if (action === "move") { openMoveDialog(doc); return; }
    if (action === "download") { await downloadDocument(doc); return; }
    if (action === "share") {
      if (doc.id.startsWith("sample-")) { setNotice("ไฟล์ตัวอย่างยังสร้างลิงก์แชร์ไม่ได้ กรุณาเลือกไฟล์ที่อัปโหลดเข้าคลัง"); return; }
      setShareTarget(doc);
      setShareExpiry("24");
      setSharePassword("");
      setShareAllowDownload(true);
      setShareLink(null);
      setShareError("");
      return;
    }
    if (action === "pin") {
      if (doc.id.startsWith("sample-")) setSamplePinnedIds((ids) => doc.pinned ? ids.filter((id) => id !== doc.id) : [...ids, doc.id]);
      else await doAction(() => documents.setPinned(doc.id, !doc.pinned), doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว");
      return;
    }
    if (action === "trash") {
      if (!window.confirm(`ย้าย "${doc.name}" ไปถังขยะหรือไม่?`)) return;
      if (doc.id.startsWith("sample-")) setSampleTrashIds((ids) => [...new Set([...ids, doc.id])]);
      else await doAction(() => documents.moveToTrash(doc.id), "ย้ายไปถังขยะแล้ว");
      return;
    }
    if (action === "restore") {
      if (doc.id.startsWith("sample-")) setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id));
      else await doAction(() => documents.restore(doc.id), "กู้คืนเอกสารแล้ว");
      return;
    }
    if (action === "permanent") {
      if (!window.confirm(`ลบ "${doc.name}" ออกจาก Backblaze B2 อย่างถาวรหรือไม่? การลบนี้กู้คืนไม่ได้`)) return;
      if (doc.id.startsWith("sample-")) { setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id)); setSamplePermanentlyDeletedIds((ids) => [...new Set([...ids, doc.id])]); }
      else await doAction(() => documents.deletePermanently(doc.id), "ลบไฟล์ออกจาก B2 ถาวรแล้ว");
    }
  };
  const createShareLink = async () => {
    if (!shareTarget || shareBusy) return;
    if (sharePassword && sharePassword.length < 8) { setShareError("รหัสผ่านต้องมีอย่างน้อย 8 ตัวอักษร"); return; }
    setShareBusy(true);
    setShareError("");
    setShareLink(null);
    try {
      const response = await fetch(apiBase + "/api/archive/shares", {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: shareTarget.id, expiresInHours: Number(shareExpiry), password: sharePassword, allowDownload: shareAllowDownload }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.share?.url) throw new Error(payload.error || "สร้างลิงก์แชร์ไม่สำเร็จ");
      setShareLink({ url: payload.share.url, expiresAt: payload.share.expiresAt });
      setSharePassword("");
      setNotice("สร้างลิงก์แชร์แล้ว");
    } catch (cause) {
      setShareError(cause instanceof Error ? cause.message : "สร้างลิงก์แชร์ไม่สำเร็จ");
    } finally {
      setShareBusy(false);
    }
  };

  const toggleSelected = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const selectVisible = (checked: boolean) => setSelectedIds((current) => checked ? [...new Set([...current, ...visible.map((doc) => doc.id)])] : current.filter((id) => !visible.some((doc) => doc.id === id)));
  const runBulkAction = async (action: "pin" | "trash" | "restore" | "permanent") => {
    const targets = selectedVisible;
    if (!targets.length) return;
    if (action === "trash" && !window.confirm(`ย้าย ${targets.length} ไฟล์ไปถังขยะใช่หรือไม่?`)) return;
    if (action === "permanent" && !window.confirm(`ลบ ${targets.length} ไฟล์ออกจาก Backblaze B2 อย่างถาวร? การลบนี้กู้คืนไม่ได้`)) return;
    const allPinned = targets.every((doc) => doc.pinned);
    try {
      for (const doc of targets) {
        if (doc.id.startsWith("sample-")) {
          if (action === "pin") setSamplePinnedIds((ids) => allPinned ? ids.filter((id) => id !== doc.id) : [...new Set([...ids, doc.id])]);
          if (action === "trash") setSampleTrashIds((ids) => [...new Set([...ids, doc.id])]);
          if (action === "restore") setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id));
          if (action === "permanent") { setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id)); setSamplePermanentlyDeletedIds((ids) => [...new Set([...ids, doc.id])]); }
        } else if (action === "pin") await documents.setPinned(doc.id, !allPinned);
        else if (action === "trash") await documents.moveToTrash(doc.id);
        else if (action === "restore") await documents.restore(doc.id);
        else await documents.deletePermanently(doc.id);
      }
      setSelectedIds([]);
      setNotice(action === "pin" ? (allPinned ? "นำหมุดออกจากไฟล์ที่เลือกแล้ว" : "ปักหมุดไฟล์ที่เลือกแล้ว") : action === "trash" ? "ย้ายไฟล์ที่เลือกไปถังขยะแล้ว" : action === "restore" ? "กู้คืนไฟล์ที่เลือกแล้ว" : "ลบไฟล์ที่เลือกออกจาก B2 ถาวรแล้ว");
    } catch (cause) {
      setNotice(cause instanceof Error ? `ดำเนินการได้บางส่วน: ${cause.message}` : "ดำเนินการบางไฟล์ไม่สำเร็จ กรุณาตรวจสอบรายการอีกครั้ง");
    }
  };

  const doAction = async (action: () => Promise<void>, success: string) => {
    try {
      await action();
      setNotice(success);
    } catch {
      // The hook exposes the server error in its error state.
    }
  };

  const addUploadFiles = (files: FileList | File[]) => {
    const incoming = Array.from(files);
    if (!incoming.length) return;
    setUploadFiles((current) => {
      const seen = new Set(current.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
      return [...current, ...incoming.filter((file) => { const key = `${file.name}:${file.size}:${file.lastModified}`; if (seen.has(key)) return false; seen.add(key); return true; })];
    });
    setUploadOpen(true);
  };

  const uploadSelected = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) addUploadFiles(event.target.files);
    event.target.value = "";
  };

  const openFolderDialog = (folder?: { id: string; name: string; color: string; icon: string }) => {
    setFolderError("");
    setFolderEditId(folder?.id || null);
    setFolderName(folder?.name || "");
    setFolderColor(folder?.color || "#D69A36");
    setFolderIcon(folder?.icon || "folder");
    setFolderDialog(true);
  };

  const saveFolder = async () => {
    const name = folderName.trim();
    if (!name || documents.busy) return;
    setFolderError("");
    try {
      if (folderEditId) {
        await documents.updateFolder(folderEditId, { name, color: folderColor, icon: folderIcon });
      } else {
        await documents.createFolder({ name, color: folderColor, icon: folderIcon });
      }
      setNotice(folderEditId ? "บันทึกโฟลเดอร์แล้ว" : "สร้างโฟลเดอร์แล้ว");
      setFolderDialog(false);
    } catch (cause) {
      const status = cause && typeof cause === "object" && "status" in cause ? Number((cause as { status?: unknown }).status) : 0;
      if (status === 401) {
        try {
          // Check the canonical auth service directly before clearing the local session.
          await validateSession();
          setFolderError("บัญชียังเข้าสู่ระบบได้ แต่ Document API ปฏิเสธ session (401) จึงยังสร้างโฟลเดอร์ไม่ได้ กรุณาลองอีกครั้ง หากยังเกิดซ้ำต้องตรวจการเชื่อมต่อระหว่าง Worker");
        } catch (authCause) {
          const authStatus = authCause && typeof authCause === "object" && "status" in authCause ? Number((authCause as { status?: unknown }).status) : 0;
          if (authStatus === 401) {
            sessionStorage.removeItem(SESSION_STORAGE_KEY);
            setUser(null);
            setFolderError("เซสชันเดิมหมดอายุแล้ว กรุณาเข้าสู่ระบบด้วยบัญชีเดิม จากนั้นกดบันทึกโฟลเดอร์อีกครั้ง");
            return;
          }
          setFolderError(authCause instanceof Error ? authCause.message : "ตรวจสอบเซสชันไม่สำเร็จ กรุณาลองใหม่");
        }
        return;
      }
      setFolderError(cause instanceof Error ? cause.message : "บันทึกโฟลเดอร์ไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  };

  const deleteFolderFromDialog = async () => {
    if (!folderEditId || documents.busy) return;
    if (!window.confirm("ลบโฟลเดอร์นี้? ไฟล์ภายในจะกลับไปอยู่ในเอกสารทั้งหมด")) return;
    const folderId = folderEditId;
    setFolderError("");
    try {
      await documents.deleteFolder(folderId);
      setSampleFolderMap((current) => Object.fromEntries(
        Object.entries(current).filter(([, assignedFolderId]) => assignedFolderId !== folderId),
      ));
      setNotice("ลบโฟลเดอร์แล้ว");
      if (activeFolderId === folderId) {
        setActiveFolderId(null);
        setSection("ภาพรวม");
      }
      setFolderDialog(false);
    } catch (cause) {
      setFolderError(cause instanceof Error ? cause.message : "ลบโฟลเดอร์ไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  };

  const openMoveDialog = (doc: DocumentRecord) => {
    setMoveTarget(doc);
    setMoveFolderId(doc.folderId || "");
    setMoveFolderQuery("");
    setMoveError("");
  };

  const saveMove = async () => {
    if (!moveTarget || documents.busy) return;
    setMoveError("");
    try {
      if (moveTarget.id.startsWith("sample-")) {
        setSampleFolderMap((current) => {
          const next = { ...current };
          if (moveFolderId) next[moveTarget.id] = moveFolderId;
          else delete next[moveTarget.id];
          return next;
        });
      } else {
        await documents.moveToFolder(moveTarget.id, moveFolderId || null);
      }
      setNotice(moveFolderId ? "ย้ายไฟล์ไปยังโฟลเดอร์แล้ว" : "นำไฟล์ออกจากโฟลเดอร์แล้ว");
      setMoveTarget(null);
    } catch (cause) {
      setMoveError(cause instanceof Error ? cause.message : "ย้ายไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง");
    }
  };

  const saveBulkMove = async () => {
    const targets = selectedVisible;
    if (!targets.length || documents.busy) return;
    setBulkMoveError("");
    try {
      for (const doc of targets) {
        if (doc.id.startsWith("sample-")) {
          setSampleFolderMap((current) => {
            const next = { ...current };
            if (bulkMoveFolderId) next[doc.id] = bulkMoveFolderId;
            else delete next[doc.id];
            return next;
          });
        } else {
          await documents.moveToFolder(doc.id, bulkMoveFolderId || null);
        }
      }
      setSelectedIds([]);
      setBulkMoveOpen(false);
      setNotice(bulkMoveFolderId ? "ย้ายไฟล์ที่เลือกไปยังโฟลเดอร์แล้ว" : "นำไฟล์ที่เลือกออกจากโฟลเดอร์แล้ว");
    } catch (cause) {
      setBulkMoveError(cause instanceof Error ? cause.message : "ย้ายไฟล์บางรายการไม่สำเร็จ กรุณาตรวจสอบอีกครั้ง");
    }
  };

  const saveRename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    await doAction(() => documents.rename(renameTarget.id, renameValue.trim()), "เปลี่ยนชื่อเอกสารแล้ว");
    setRenameTarget(null);
  };

  if (checkingSession) {
    return <BrandedLoading message="กำลังตรวจสอบบัญชี…" />;
  }
  const retrySessionValidation = async () => {
    setCheckingSession(true);
    setSessionCheckError("");
    try {
      const nextUser = await validateSession();
      setUser(nextUser);
    } catch (cause) {
      if (isExpiredSessionError(cause)) {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        setSessionCheckError("");
      } else {
        setSessionCheckError(cause instanceof Error ? cause.message : "ตรวจสอบ Session ไม่สำเร็จ กรุณาลองอีกครั้ง");
      }
    } finally {
      setCheckingSession(false);
    }
  };

  if (!user) return <LoginScreen onLogin={login} sessionError={sessionCheckError} onRetrySession={retrySessionValidation} />;

  const navItems: { label: Section; title: string; icon: ArchiveIconName; count?: number }[] = [
    { label: "ภาพรวม", title: "ภาพรวม", icon: "overview", count: libraryTotal },
    { label: "ทั้งหมด", title: "ไฟล์", icon: "files", count: libraryTotal },
    { label: "ปักหมุด", title: "ปักหมุด", icon: "star", count: documents.stats.pinned + demoActive.filter((file) => file.pinned).length },
    { label: "ล่าสุด", title: "ล่าสุด", icon: "clock", count: recentTotal },
    { label: "ถังขยะ", title: "ถังขยะ", icon: "trash", count: documents.stats.trash + demoTrash.length },
  ];
  const typeCounts = Object.fromEntries(filters.map((item) => [item, item === "ทั้งหมด" ? libraryItems.length : libraryItems.filter((file) => file.kind === item).length])) as Record<Kind, number>;
  const folderCount = (folderId: string) => (documents.folders.find((folder) => folder.id === folderId)?.fileCount || 0)
    + sampleFiles.filter((file) => !sampleTrashIds.includes(file.id) && sampleFolderMap[file.id] === folderId).length;

  // Breadcrumb actions deliberately update the existing workspace state; no URL
  // changes or full-page reloads are needed for these in-app destinations.
  const goToArchiveOverview = () => {
    setSection("ภาพรวม");
    setActiveFolderId(null);
    setKind("ทั้งหมด");
    setQuery("");
    setFolderFilter("");
    setMobileMenu(false);
  };
  const goToFolderManagement = () => {
    setSection("เอกสาร");
    setActiveFolderId(null);
    setKind("ทั้งหมด");
    setFolderFilter("");
    setMobileMenu(false);
  };
  const breadcrumbItems: { label: string; onClick?: () => void }[] =
    section === "ภาพรวม"
      ? [{ label: "คลังเอกสาร" }]
      : section === "โฟลเดอร์" && activeFolder
        ? [
            { label: "คลังเอกสาร", onClick: goToArchiveOverview },
            { label: "โฟลเดอร์", onClick: goToFolderManagement },
            { label: activeFolder.name },
          ]
        : section === "เอกสาร"
          ? [
              { label: "คลังเอกสาร", onClick: goToArchiveOverview },
              { label: "โฟลเดอร์" },
            ]
          : section === "ทั้งหมด" && kind !== "ทั้งหมด"
            ? [
                { label: "คลังเอกสาร", onClick: goToArchiveOverview },
                { label: "ทั้งหมด", onClick: () => setKind("ทั้งหมด") },
                { label: kind },
              ]
            : [
                { label: "คลังเอกสาร", onClick: goToArchiveOverview },
                { label: section },
              ];

  const dashboardRecentFiles = [...libraryItems]
    .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || "") - Date.parse(a.updatedAt || a.createdAt || ""))
    .slice(0, 5);
  const dashboardKindCounts = filters.filter((item) => item !== "ทั้งหมด").map((item) => ({
    kind: item,
    count: libraryItems.filter((file) => file.kind === item).length,
  }));
  const dashboardFolderSummaries = documents.folders
    .map((folder) => ({ ...folder, fileCount: libraryItems.filter((file) => file.folderId === folder.id).length }))
    .sort((a, b) => b.fileCount - a.fileCount || a.name.localeCompare(b.name, "th"))
    .slice(0, 4);
  const dashboardUnfiledCount = libraryItems.filter((file) => !file.folderId).length;
  const storageUsage = documents.storageUsage;
  // Use the raw byte ratio for the progress indicator. The API's one-decimal
  // display percentage rounds tiny but real usage (for example 121 KB / 10 GB)
  // down to 0.0%, which incorrectly made the bar appear empty.
  const storagePercent = storageUsage && storageUsage.freeLimitBytes > 0
    ? Math.min(100, Math.max(0, storageUsage.usedBytes / storageUsage.freeLimitBytes * 100))
    : 0;

  return (
    <MotionConfig reducedMotion="user">
    <div className="papra-app" data-theme={darkMode ? "dark" : "light"}>
      <header className="papra-top">
        <div className="papra-brand" aria-label="คลังเอกสาร"><span className="papra-brand-mark" aria-hidden="true"><ArchiveIcon name="files" size={16} /></span></div>
        <button className="papra-mobile-menu" type="button" onClick={() => setMobileMenu((open) => !open)} aria-label="เมนู"><ArchiveIcon name="menu" size={19} /></button>
        <label className="papra-search">
          <span aria-hidden="true"><ArchiveIcon name="search" size={18} /></span>
          <input ref={searchInputRef} type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหาชื่อ แท็ก หรือเอกสาร..." aria-label="ค้นหาเอกสาร" />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="ล้างคำค้น"><ArchiveIcon name="close" size={15} /></button>}
          <kbd>Ctrl K</kbd>
        </label>
        <div className="papra-top-actions">
          <button className={advancedFiltersOpen ? "papra-icon-button is-active" : "papra-icon-button"} type="button" onClick={() => setAdvancedFiltersOpen((open) => !open)} aria-label="ตัวกรอง" title="ตัวกรอง"><ArchiveIcon name="filter" /></button>
          <button className="papra-icon-button papra-theme-control" type="button" onClick={cycleTheme} aria-label={"ธีมเว็บไซต์: " + themeLabel + " (กดเพื่อเปลี่ยน)"} title={"ธีมเว็บไซต์: " + themeLabel + " · กดเพื่อเปลี่ยน"}>{themeMode === "system" ? <ArchiveIcon name="theme-auto" /> : darkMode ? <ArchiveIcon name="sun" /> : <ArchiveIcon name="moon" />}</button>
          <button className="papra-button papra-primary papra-upload-icon" type="button" onClick={() => fileInput.current?.click()} disabled={documents.busy} aria-label="อัปโหลดไฟล์" title="อัปโหลดไฟล์"><ArchiveIcon name="upload" size={19} /></button>
          {user.email.toLowerCase() === "s2mtha16@gmail.com" && <a className="papra-button papra-primary" href="/?view=backoffice" aria-label="เข้าสู่ระบบหลังบ้าน" title="เข้าสู่ระบบหลังบ้าน" style={{ textDecoration: "none", whiteSpace: "nowrap" }}>หลังบ้าน <ArchiveIcon name="arrow-up-right" size={14} /></a>}
          <button className="papra-avatar" type="button" onClick={() => setProfileMenuOpen((open) => !open)} aria-label="บัญชี" title="บัญชี"><ArchiveIcon name="user" size={17} /></button>
          {profileMenuOpen && <div className="papra-account-menu"><strong>{user.email}</strong><button type="button" onClick={() => { setProfileMenuOpen(false); window.dispatchEvent(new Event("backupmilky:install")); }}>ติดตั้ง Backupmilky บนอุปกรณ์</button><button type="button" onClick={() => { setProfileMenuOpen(false); setAccountOpen(true); }}>บัญชีของฉัน</button><button type="button" onClick={() => void logout()}>ออกจากระบบ</button></div>}
        </div>
        <input ref={fileInput} type="file" hidden multiple onChange={uploadSelected} />
      </header>

      <div className="papra-layout">
        <aside className={"papra-sidebar " + (mobileMenu ? "is-open" : "")}>
          <div className="papra-sidebar-section">
            <div className="papra-sidebar-heading">คลังเอกสาร</div>
            {navItems.map((item) => <button key={item.label} type="button" className={section === item.label ? "papra-nav-item is-active" : "papra-nav-item"} onClick={() => { setSection(item.label); setActiveFolderId(null); setKind("ทั้งหมด"); setQuery(""); setMobileMenu(false); }} aria-label={item.title} title={item.title}><span className="papra-nav-icon" aria-hidden="true"><ArchiveIcon name={item.icon} size={18} /></span><span className="papra-nav-label">{item.title}</span><small>{item.count}</small></button>)}
            <a className="papra-nav-item" href="/?page=intelligence" style={{textDecoration:"none"}} title="ค้นหาเชิงลึก กิจกรรม พื้นที่จัดเก็บ และแชร์ไฟล์"><span className="papra-nav-icon" aria-hidden="true"><ArchiveIcon name="tools" size={18} /></span><span className="papra-nav-label">เครื่องมือคลัง</span><small><ArchiveIcon name="arrow-up-right" size={12} /></small></a>
          </div>
          <div className="papra-sidebar-section">
            <div className="papra-sidebar-heading">ประเภทไฟล์</div>
            {filters.filter((item) => item !== "ทั้งหมด").map((item) => <button key={item} type="button" className={kind === item && section === "ทั้งหมด" ? "papra-nav-item is-active" : "papra-nav-item"} onClick={() => { setKind(item); setSection("ทั้งหมด"); setActiveFolderId(null); setMobileMenu(false); }}><span className={"papra-kind-dot " + kindColor(item)}></span><span>{item}</span><small>{typeCounts[item]}</small></button>)}
          </div>
          <div className="papra-sidebar-section">
            <div className="papra-sidebar-heading papra-folder-heading"><span>โฟลเดอร์</span><small>{documents.folders.length}</small></div>
            <button type="button" className={section === "เอกสาร" && !activeFolderId ? "papra-nav-item is-active" : "papra-nav-item"} onClick={() => { setSection("เอกสาร"); setActiveFolderId(null); setKind("ทั้งหมด"); setMobileMenu(false); }}><span>จัดการ</span></button>
            {documents.folders.length === 0 && <div className="papra-folder-sidebar-empty">ยังไม่มีโฟลเดอร์</div>}
            {documents.folders.map((folder) => <div className="papra-folder-nav-row" key={folder.id}>
              <button type="button" className={section === "โฟลเดอร์" && activeFolderId === folder.id ? "papra-nav-item is-active" : "papra-nav-item"} onClick={() => { setSection("โฟลเดอร์"); setActiveFolderId(folder.id); setKind("ทั้งหมด"); setMobileMenu(false); }}><span className="papra-folder-dot" style={{ background: folder.color || "#888" }}></span><span className="papra-folder-label">{folder.name}</span><small>{folderCount(folder.id)}</small></button>
              <button type="button" className="papra-folder-edit" onClick={(event) => { event.stopPropagation(); openFolderDialog(folder); }} aria-label={"ตั้งค่า " + folder.name}><ArchiveIcon name="more" size={17} /></button>
            </div>)}
          </div>
          <div className="papra-sidebar-bottom">
            <div className="papra-user"><span className="papra-avatar">{user.email.slice(0, 1).toUpperCase()}</span><span><strong>{user.email}</strong><small>บัญชีส่วนตัว</small></span><button type="button" onClick={() => void logout()}>ออก</button></div>
          </div>
        </aside>
        {mobileMenu && <button className="papra-mobile-scrim" type="button" onClick={() => setMobileMenu(false)} aria-label="ปิดเมนู" />}

        <main className="papra-main" onDragEnter={(event) => { event.preventDefault(); if (event.dataTransfer.types.includes("Files")) setDragActive(true); }} onDragOver={(event) => { event.preventDefault(); if (event.dataTransfer.types.includes("Files")) setDragActive(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false); }} onDrop={(event) => { event.preventDefault(); setDragActive(false); if (event.dataTransfer.files.length) addUploadFiles(event.dataTransfer.files); }}>
          <div className="papra-page-heading">
            <div><nav className="papra-eyebrow papra-breadcrumbs" aria-label="เส้นทางนำทาง"><ol>{breadcrumbItems.map((item, index) => <li key={index}>{item.onClick ? <button type="button" onClick={item.onClick}>{item.label}</button> : <span aria-current="page">{item.label}</span>}</li>)}</ol></nav><h1>{section === "ภาพรวม" ? "ภาพรวมคลังเอกสาร" : section === "เอกสาร" ? "โฟลเดอร์" : section === "โฟลเดอร์" ? activeFolder?.name || "โฟลเดอร์" : section}</h1><p>{section === "ภาพรวม" ? "ภาพรวมพื้นที่จัดเก็บและเอกสารทั้งหมดของคุณ" : "จัดเก็บ ค้นหา และจัดการเอกสารของคุณในที่เดียว"}</p></div>
            <div className="papra-heading-actions"><span className="papra-sync">{documents.error ? "ซิงก์มีปัญหา" : documents.loading ? "กำลังซิงก์…" : "ซิงก์แล้ว"}</span><button type="button" className="papra-button" onClick={() => void documents.refresh()}><ArchiveIcon name="refresh" size={15} /> รีเฟรช</button></div>
          </div>

          {documents.error && <div className="papra-alert" role="alert"><strong>ไม่สามารถโหลดข้อมูลบางส่วนได้</strong><span>{documents.error}</span><button type="button" onClick={() => void documents.refresh()}>ลองอีกครั้ง</button></div>}

          {section === "ภาพรวม" ? <section className="papra-overview" aria-label="ภาพรวมคลังเอกสาร">
            <div className="papra-overview-welcome">
              <div><span className="papra-overview-kicker">WORKSPACE OVERVIEW</span><h2>ทุกอย่างในคลังของคุณ</h2><p>ดูสถานะเอกสาร พื้นที่จัดเก็บ และสิ่งที่ใช้งานล่าสุดได้จากที่เดียว</p></div>
              <div className="papra-overview-actions"><button type="button" className="papra-button" onClick={() => { setSection("ทั้งหมด"); setKind("ทั้งหมด"); }}>ดูไฟล์ทั้งหมด <ArchiveIcon name="arrow-up-right" size={14} /></button><button type="button" className="papra-button papra-primary" onClick={() => fileInput.current?.click()}><ArchiveIcon name="upload" size={15} /> อัปโหลดไฟล์</button></div>
            </div>

            <div className="papra-overview-stats">
              <button type="button" className="papra-overview-stat" onClick={() => { setSection("ทั้งหมด"); setKind("ทั้งหมด"); }}><span className="papra-overview-stat-icon is-files"><ArchiveIcon name="files" /></span><span className="papra-overview-stat-copy"><small>ไฟล์ทั้งหมด</small><strong>{libraryTotal.toLocaleString("th-TH")}</strong><em>ไฟล์ในคลังที่ใช้งานอยู่</em></span><span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span></button>
              <button type="button" className="papra-overview-stat" onClick={() => { setSection("เอกสาร"); setKind("ทั้งหมด"); }}><span className="papra-overview-stat-icon is-folders"><ArchiveIcon name="folder" /></span><span className="papra-overview-stat-copy"><small>โฟลเดอร์</small><strong>{documents.folders.length.toLocaleString("th-TH")}</strong><em>จัดระเบียบเอกสาร</em></span><span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span></button>
              <button type="button" className="papra-overview-stat" onClick={() => { setSection("ปักหมุด"); setKind("ทั้งหมด"); }}><span className="papra-overview-stat-icon is-pinned"><ArchiveIcon name="star" /></span><span className="papra-overview-stat-copy"><small>รายการปักหมุด</small><strong>{(documents.stats.pinned + demoActive.filter((file) => file.pinned).length).toLocaleString("th-TH")}</strong><em>ไฟล์สำคัญที่บันทึกไว้</em></span><span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span></button>
              <button type="button" className="papra-overview-stat" onClick={() => { setSection("ล่าสุด"); setKind("ทั้งหมด"); }}><span className="papra-overview-stat-icon is-recent"><ArchiveIcon name="clock" /></span><span className="papra-overview-stat-copy"><small>เพิ่มใน 7 วัน</small><strong>{recentTotal.toLocaleString("th-TH")}</strong><em>ไฟล์ที่เพิ่งเข้ามา</em></span><span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span></button>
            </div>

            <div className="papra-overview-grid">
              <section className="papra-overview-panel papra-overview-storage">
                <div className="papra-overview-panel-heading">
                  <div><span className="papra-overview-kicker">BACKBLAZE B2 · LIVE</span><h3>พื้นที่จัดเก็บ</h3><small className="papra-overview-storage-bucket">{storageUsage?.bucketName || "backupmilky-files"}</small></div>
                  <button type="button" className="papra-overview-text-link" onClick={() => void documents.refreshStorage()}>{documents.storageError ? <>ลองอีกครั้ง <ArchiveIcon name="refresh" size={13} /></> : <>ตรวจข้อมูลล่าสุด <ArchiveIcon name="refresh" size={13} /></>}</button>
                </div>
                {storageUsage ? <>
                  <div className="papra-overview-storage-value"><strong>{formatDocumentSize(storageUsage.usedBytes)}</strong><span>จากเป้าหมาย {formatDocumentSize(storageUsage.freeLimitBytes)}</span></div>
                  <div className="papra-overview-progress" role="progressbar" aria-label="การใช้พื้นที่จัดเก็บ Backblaze B2" aria-valuenow={Number(storagePercent.toFixed(4))} aria-valuemin={0} aria-valuemax={100} title={`ใช้ ${formatDocumentSize(storageUsage.usedBytes)} จาก ${formatDocumentSize(storageUsage.freeLimitBytes)} (${storagePercent.toFixed(4)}%)`}><span style={{ width: storagePercent + "%", minWidth: storageUsage.usedBytes > 0 ? "2px" : "0" }} /></div>
                  <div className="papra-overview-storage-meta"><span>ใช้ไป {storagePercent.toFixed(1)}%</span><strong>{storageUsage.overFreeBytes > 0 ? "เกินเป้าหมาย " + formatDocumentSize(storageUsage.overFreeBytes) : "เหลือ " + formatDocumentSize(storageUsage.freeRemainingBytes)}</strong></div>
                  <div className="papra-overview-storage-details"><span>{storageUsage.fileVersions.toLocaleString("th-TH")} เวอร์ชันไฟล์ที่จัดเก็บอยู่</span><span>ตรวจจาก Bucket จริง</span></div>
                  <p className="papra-overview-footnote">เป้าหมาย 10 GB · รวมไฟล์ที่ยังอยู่ในถังขยะและเวอร์ชันที่ B2 ยังเก็บไว้ · อัปเดต {dateLabel(storageUsage.measuredAt)}</p>
                </> : <div className="papra-overview-inline-empty">{documents.storageError || "กำลังอ่านข้อมูลพื้นที่จาก Backblaze B2…"}</div>}
              </section>

              <section className="papra-overview-panel papra-overview-types">
                <div className="papra-overview-panel-heading"><div><span className="papra-overview-kicker">FILE BREAKDOWN</span><h3>ประเภทเอกสาร</h3></div><button type="button" className="papra-overview-text-link" onClick={() => { setSection("ทั้งหมด"); setKind("ทั้งหมด"); }}>ดูทั้งหมด →</button></div>
                <div className="papra-overview-type-list">{dashboardKindCounts.map(({ kind: fileKind, count }) => <button type="button" className="papra-overview-type" key={fileKind} onClick={() => { setSection("ทั้งหมด"); setKind(fileKind); }}>
                  <span className={"papra-overview-type-dot " + kindColor(fileKind)} />
                  <span className="papra-overview-type-name">{fileKind}</span>
                  <span className="papra-overview-type-track"><i style={{ width: (libraryTotal ? count / libraryTotal * 100 : 0) + "%" }} /></span>
                  <strong>{count.toLocaleString("th-TH")}</strong>
                </button>)}</div>
              </section>

              <section className="papra-overview-panel papra-overview-recent">
                <div className="papra-overview-panel-heading"><div><span className="papra-overview-kicker">RECENTLY UPDATED</span><h3>ไฟล์ล่าสุด</h3></div><button type="button" className="papra-overview-text-link" onClick={() => { setSection("ล่าสุด"); setKind("ทั้งหมด"); }}>ดูทั้งหมด →</button></div>
                {dashboardRecentFiles.length ? <div className="papra-overview-recent-list">{dashboardRecentFiles.map((file) => <button type="button" className="papra-overview-recent-item" key={file.id} onClick={() => setSelected(file)}>
                  <span className={"papra-overview-file-icon " + kindColor(file.kind)}>{(file.name.split(".").pop() || "FILE").slice(0, 4).toUpperCase()}</span>
                  <span className="papra-overview-recent-copy"><strong title={file.name}>{file.name}</strong><small>{file.kind} · {dateLabel(file.updatedAt || file.createdAt)}</small></span>
                  <span className="papra-overview-recent-size">{formatDocumentSize(file.size)}</span>
                  <span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span>
                </button>)}</div> : <div className="papra-overview-inline-empty">ยังไม่มีไฟล์ในคลัง ลองอัปโหลดไฟล์แรกของคุณ</div>}
              </section>

              <section className="papra-overview-panel papra-overview-folders">
                <div className="papra-overview-panel-heading"><div><span className="papra-overview-kicker">YOUR FOLDERS</span><h3>โฟลเดอร์ที่ใช้งาน</h3></div><button type="button" className="papra-overview-text-link" onClick={() => { setSection("เอกสาร"); setKind("ทั้งหมด"); }}>จัดการ →</button></div>
                <div className="papra-overview-folder-list">
                  {dashboardFolderSummaries.map((folder) => <button type="button" className="papra-overview-folder-item" key={folder.id} onClick={() => { setActiveFolderId(folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); }}>
                    <span className="papra-overview-folder-icon" style={{ color: folder.color || "#829486" }}><FolderGlyph name={folder.icon || "folder"} size={19} /></span>
                    <span><strong>{folder.name}</strong><small>{folder.fileCount.toLocaleString("th-TH")} ไฟล์</small></span><span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span>
                  </button>)}
                  {dashboardUnfiledCount > 0 && <button type="button" className="papra-overview-folder-item is-unfiled" onClick={() => { setSection("ทั้งหมด"); setFolderFilter(""); setKind("ทั้งหมด"); }}><span className="papra-overview-folder-icon"><ArchiveIcon name="files" size={19} /></span><span><strong>ยังไม่จัดโฟลเดอร์</strong><small>{dashboardUnfiledCount.toLocaleString("th-TH")} ไฟล์</small></span><span className="papra-overview-stat-arrow"><ArchiveIcon name="arrow-up-right" size={14} /></span></button>}
                  {!dashboardFolderSummaries.length && !dashboardUnfiledCount && <div className="papra-overview-inline-empty">ยังไม่มีโฟลเดอร์</div>}
                </div>
              </section>
            </div>

            <div className="papra-overview-shortcuts">
              <button type="button" onClick={() => { setSection("ปักหมุด"); setKind("ทั้งหมด"); }}><span><ArchiveIcon name="star" size={20} /></span><strong>ไฟล์ปักหมุด</strong><small>เปิดเอกสารสำคัญของคุณ</small><b><ArchiveIcon name="arrow-up-right" size={14} /></b></button>
              <button type="button" onClick={() => { setSection("ล่าสุด"); setKind("ทั้งหมด"); }}><span><ArchiveIcon name="clock" size={20} /></span><strong>ไฟล์ล่าสุด</strong><small>กลับไปยังไฟล์ที่เพิ่งเพิ่ม</small><b><ArchiveIcon name="arrow-up-right" size={14} /></b></button>
              <button type="button" onClick={() => { setSection("ถังขยะ"); setKind("ทั้งหมด"); }}><span><ArchiveIcon name="trash" size={20} /></span><strong>ถังขยะ</strong><small>{(documents.stats.trash + demoTrash.length).toLocaleString("th-TH")} รายการที่ลบ</small><b><ArchiveIcon name="arrow-up-right" size={14} /></b></button>
            </div>
          </section> : section === "เอกสาร" ? <section className="papra-folder-page papra-folder-workspace">
            <div className="papra-folder-toolbar papra-folder-toolbar-redesigned">
              <div className="papra-folder-toolbar-title"><h3>โฟลเดอร์</h3><span>{documents.folders.length.toLocaleString("th-TH")} โฟลเดอร์ · {libraryItems.length.toLocaleString("th-TH")} ไฟล์</span></div>
              <div className="papra-folder-toolbar-actions">
                <label className="papra-folder-search"><span aria-hidden="true"><ArchiveIcon name="search" size={16} /></span><input type="search" value={folderSearch} onChange={(event) => setFolderSearch(event.target.value)} placeholder="ค้นหาโฟลเดอร์" aria-label="ค้นหาโฟลเดอร์" />{folderSearch && <button type="button" onClick={() => setFolderSearch("")} aria-label="ล้างคำค้น"><ArchiveIcon name="close" size={14} /></button>}</label>
                <button type="button" className="papra-button papra-primary papra-folder-create" onClick={() => openFolderDialog()}><ArchiveIcon name="folder-plus" size={16} /> สร้างโฟลเดอร์</button>
              </div>
            </div>
            {documents.folders.length === 0 ? <div className="papra-folder-empty-state"><span><FolderGlyph name="folder" size={24} /></span><strong>เริ่มต้นจัดระเบียบเอกสาร</strong><p>สร้างโฟลเดอร์แรกเพื่อแยกเอกสารตามหมวดหมู่ที่คุณต้องการ</p><button type="button" className="papra-button papra-primary" onClick={() => openFolderDialog()}><ArchiveIcon name="folder-plus" size={16} /> สร้างโฟลเดอร์แรก</button></div> : documents.folders.filter((folder) => folder.name.toLocaleLowerCase("th").includes(folderSearch.trim().toLocaleLowerCase("th"))).length === 0 ? <div className="papra-folder-empty-state is-search-empty"><span aria-hidden="true">⌕</span><strong>ไม่พบโฟลเดอร์ที่ค้นหา</strong><p>ลองใช้คำค้นอื่น หรือ ล้างคำค้นหาเพื่อดูโฟลเดอร์ทั้งหมด</p><button type="button" className="papra-button" onClick={() => setFolderSearch("")}>ล้างคำค้นหา</button></div> : <div className="papra-folder-grid papra-folder-grid-redesigned">{documents.folders.filter((folder) => folder.name.toLocaleLowerCase("th").includes(folderSearch.trim().toLocaleLowerCase("th"))).map((folder) => {
              const folderFiles = libraryItems
                .filter((file) => file.folderId === folder.id)
                .sort((a, b) => Date.parse(b.updatedAt || b.createdAt || "") - Date.parse(a.updatedAt || a.createdAt || ""));
              return <article className="papra-folder-card papra-folder-card-redesigned" key={folder.id} onContextMenu={(event) => showFolderContextMenu(event, folder)} onClick={() => { setActiveFolderId(folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); }} style={{ "--folder-accent": folder.color || "#7D9A87" } as React.CSSProperties}>
                <button type="button" className="papra-folder-open papra-folder-open-redesigned" onClick={() => { setActiveFolderId(folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); }}>
                  <span className="papra-folder-card-symbol"><FolderGlyph name={folder.icon || "folder"} size={22} /></span>
                  <span className="papra-folder-card-copy"><strong>{folder.name}</strong><small>{folderFiles.length.toLocaleString("th-TH")} ไฟล์</small></span>
                  <span className="papra-folder-card-arrow" aria-hidden="true"><ArchiveIcon name="arrow-up-right" size={14} /></span>
                </button>
                <div className="papra-folder-card-file-list" aria-label={"ไฟล์ในโฟลเดอร์ " + folder.name}>
                  {folderFiles.length === 0 ? <p className="papra-folder-card-no-files">ยังไม่มีไฟล์ในโฟลเดอร์นี้</p> : folderFiles.slice(0, 3).map((file) => (
                    <div className="papra-folder-card-file" key={file.id} title={file.name}>
                      <span className={"papra-folder-file-type papra-kind-" + kindColor(file.kind)}>{file.name.split(".").pop()?.slice(0, 4).toUpperCase()}</span>
                      <span className="papra-folder-file-name">{file.name}</span>
                      <span className="papra-folder-file-size">{formatDocumentSize(file.size)}</span>
                    </div>
                  ))}
                </div>
                <div className="papra-folder-card-foot"><span><i /> {folderFiles.length > 3 ? "แสดง 3 จาก " + folderFiles.length + " ไฟล์" : folderFiles.length + " ไฟล์"}</span><button type="button" className="papra-folder-settings papra-folder-settings-redesigned" onClick={(event) => openContextMenuAt(event, folder, "folder")} aria-label={"เมนู " + folder.name} title="คำสั่งเพิ่มเติม"><ArchiveIcon name="more" size={17} /></button></div>
              </article>;
            })}</div>}
          </section> : <>
            <section className={"papra-filters " + (advancedFiltersOpen ? "is-open" : "")} aria-label="ตัวกรองขั้นสูง">
              <label>ประเภทไฟล์<select value={kind} onChange={(event) => setKind(event.target.value as Kind)}>{filters.map((item) => <option key={item} value={item}>{item}</option>)}</select></label>
              <label>โฟลเดอร์<select value={folderFilter} onChange={(event) => setFolderFilter(event.target.value)}><option value="">ทั้งหมด</option>{documents.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label>
              <label>วันที่ตั้งแต่<input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} /></label>
              <label>วันที่ถึง<input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} /></label>
              <label>ขนาดขั้นต่ำ (KB)<input type="number" min="0" value={minSizeKb} onChange={(event) => setMinSizeKb(event.target.value)} placeholder="0" /></label>
              <label>ขนาดสูงสุด (KB)<input type="number" min="0" value={maxSizeKb} onChange={(event) => setMaxSizeKb(event.target.value)} placeholder="ไม่จำกัด" /></label>
              <label>เรียงตาม<select value={sort} onChange={(event) => setSort(event.target.value)}><option>ใหม่ล่าสุด</option><option>เก่าสุด</option><option>ชื่อ A–Z</option><option>ขนาดไฟล์</option></select></label>
              <div className="papra-filter-actions"><button type="button" className="papra-button" onClick={() => { setKind("ทั้งหมด"); setFolderFilter(""); setDateFrom(""); setDateTo(""); setMinSizeKb(""); setMaxSizeKb(""); setSort("ใหม่ล่าสุด"); }}>ล้างตัวกรอง</button></div>
            </section>

            <div className="papra-chips">
              {kind !== "ทั้งหมด" && <button type="button" className="papra-chip" onClick={() => setKind("ทั้งหมด")}>{kind} <ArchiveIcon name="close" size={12} /></button>}
              {folderFilter && <button type="button" className="papra-chip" onClick={() => setFolderFilter("")}>{documents.folders.find((folder) => folder.id === folderFilter)?.name || "โฟลเดอร์"} <ArchiveIcon name="close" size={12} /></button>}
              {dateFrom && <button type="button" className="papra-chip" onClick={() => setDateFrom("")}>ตั้งแต่ {dateFrom} <ArchiveIcon name="close" size={12} /></button>}
              {dateTo && <button type="button" className="papra-chip" onClick={() => setDateTo("")}>ถึง {dateTo} <ArchiveIcon name="close" size={12} /></button>}
              {minSizeKb && <button type="button" className="papra-chip" onClick={() => setMinSizeKb("")}>≥ {minSizeKb} KB <ArchiveIcon name="close" size={12} /></button>}
              {maxSizeKb && <button type="button" className="papra-chip" onClick={() => setMaxSizeKb("")}>≤ {maxSizeKb} KB <ArchiveIcon name="close" size={12} /></button>}
              {query && <button type="button" className="papra-chip" onClick={() => setQuery("")}>ค้นหา: {query} <ArchiveIcon name="close" size={12} /></button>}
            </div>

            <div className="papra-results-bar"><span>{visible.length.toLocaleString("th-TH")} รายการ</span><span>รวม {formatDocumentSize(visible.reduce((sum, file) => sum + file.size, 0))}</span><div className="papra-view-switcher" role="group" aria-label="รูปแบบการแสดงผล">{([{id:"grid",label:"Grid",icon:"grid"},{id:"list",label:"List",icon:"list"},{id:"compact",label:"Compact",icon:"compact"}] as const).map((mode) => <button key={mode.id} type="button" className={viewMode === mode.id ? "is-active" : ""} aria-pressed={viewMode === mode.id} title={mode.label} onClick={() => setViewMode(mode.id)}><ArchiveIcon name={mode.icon} size={16} /><small>{mode.label}</small></button>)}</div></div>

            {selectedIds.length > 0 && <div className="papra-bulk-bar"><span>เลือกแล้ว {selectedIds.length} รายการ</span>{section !== "ถังขยะ" && <button type="button" onClick={() => { setBulkMoveFolderId(""); setBulkMoveError(""); setBulkMoveOpen(true); }}><ArchiveIcon name="folder-open" size={14} /> ย้ายไปโฟลเดอร์</button>}<button type="button" onClick={() => void runBulkAction("pin")}><ArchiveIcon name="star" size={14} /> ปักหมุด</button><button type="button" onClick={() => void runBulkAction(section === "ถังขยะ" ? "restore" : "trash")}>{section === "ถังขยะ" ? <><ArchiveIcon name="undo" size={14} /> กู้คืน</> : <><ArchiveIcon name="trash" size={14} /> ย้ายไปถังขยะ</>}</button>{section === "ถังขยะ" && <button type="button" className="papra-danger" onClick={() => void runBulkAction("permanent")} disabled={documents.busy}><ArchiveIcon name="trash" size={14} /> ลบถาวรจาก B2</button>}<button type="button" onClick={() => setSelectedIds([])}><ArchiveIcon name="close" size={13} /> ยกเลิก</button></div>}

            <section className={"papra-table papra-reference-table papra-view-" + viewMode} aria-label="รายการเอกสาร">
              {section === "โฟลเดอร์" && activeFolder && <div className="papra-table-folder-context"><span>กำลังดูในโฟลเดอร์</span><strong>{activeFolder.name}</strong></div>}
              <div className="papra-table-head">
                <span className="papra-type-heading"><input type="checkbox" aria-label="เลือกทั้งหมด" checked={visible.length > 0 && visible.every((doc) => selectedIds.includes(doc.id))} onChange={(event) => selectVisible(event.target.checked)} />ประเภท</span>
                <span>ชื่อไฟล์</span><span>พื้นที่</span><span>วันที่</span><span className="papra-size-heading">ขนาด</span>
              </div>
              <div className={"papra-file-collection is-" + viewMode}>
                {visible.map((doc) => <article className={"papra-table-row papra-reference-row papra-file-tile " + (selectedIds.includes(doc.id) ? "is-selected" : "")} key={doc.id} onContextMenu={(event) => showFileContextMenu(event, doc)} onClick={() => setSelected(doc)} tabIndex={0} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); setSelected(doc); } if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) openContextMenuAt(event as unknown as React.MouseEvent, doc, "file"); }}>
                  <span className="papra-type-cell">
                    <input type="checkbox" aria-label={"เลือก " + doc.name} checked={selectedIds.includes(doc.id)} onClick={(event) => event.stopPropagation()} onChange={() => toggleSelected(doc.id)} />
                    <span className={"papra-ext-label " + kindColor(doc.kind)}>{(doc.name.split(".").pop() || "FILE").toUpperCase()}</span>
                  </span>
                  <button type="button" className="papra-file-cell papra-reference-file-cell" onClick={(event) => { event.stopPropagation(); setSelected(doc); }}><strong title={doc.name}>{doc.name}</strong></button>
                  <span className="papra-muted papra-location-cell">{doc.folderId ? documents.folders.find((folder) => folder.id === doc.folderId)?.name || "โฟลเดอร์" : "—"}</span>
                  <span className="papra-muted papra-date-cell">{dateLabel(doc.updatedAt)}</span>
                  <span className="papra-muted papra-size-cell">{formatDocumentSize(doc.size)}</span>
                  <button type="button" className="papra-file-context-trigger" aria-label={"เมนู " + doc.name} title="คำสั่งเพิ่มเติม" onClick={(event) => openContextMenuAt(event, doc, "file")}><ArchiveIcon name="more" size={17} /></button>
                </article>)}
              </div>
              {documents.loading && <div className="papra-loading-list" role="status" aria-label="กำลังโหลดเอกสาร">{Array.from({ length: 5 }, (_, index) => <div className="papra-skeleton-row" key={index}><i /><i /><i /><i /><i /></div>)}</div>}
              {!documents.loading && visible.length === 0 && <div className="papra-empty"><strong>ไม่พบเอกสาร</strong><p>ลองเปลี่ยนคำค้นหาหรือตัวกรอง หรืออัปโหลดไฟล์ใหม่</p><button type="button" className="papra-button papra-primary" onClick={() => fileInput.current?.click()}><ArchiveIcon name="upload" size={16} /> อัปโหลดเอกสาร</button></div>}
            </section>
          </>}
          <footer className="papra-footer"><span>Archive · Private Document Library</span><span>{user.email}</span></footer>
        </main>
        <nav className="papra-mobile-bottom-nav" aria-label="เมนูหลักบนมือถือ">
          <button type="button" className={section === "ภาพรวม" ? "is-active" : ""} aria-current={section === "ภาพรวม" ? "page" : undefined} onClick={() => { setSection("ภาพรวม"); setActiveFolderId(null); setKind("ทั้งหมด"); setMobileMenu(false); }}>
            <ArchiveIcon name="overview" size={19} /><small>ภาพรวม</small>
          </button>
          <button type="button" className={section === "ทั้งหมด" && kind === "ทั้งหมด" ? "is-active" : ""} aria-current={section === "ทั้งหมด" && kind === "ทั้งหมด" ? "page" : undefined} onClick={() => { setSection("ทั้งหมด"); setActiveFolderId(null); setKind("ทั้งหมด"); setMobileMenu(false); }}>
            <ArchiveIcon name="files" size={19} /><small>ทั้งหมด</small>
          </button>
          <button type="button" className={section === "เอกสาร" || section === "โฟลเดอร์" ? "is-active" : ""} aria-current={section === "เอกสาร" || section === "โฟลเดอร์" ? "page" : undefined} onClick={() => { setSection("เอกสาร"); setActiveFolderId(null); setKind("ทั้งหมด"); setMobileMenu(false); }}>
            <ArchiveIcon name="folder" size={19} /><small>โฟลเดอร์</small>
          </button>
          <button type="button" className={section === "ปักหมุด" ? "is-active" : ""} aria-current={section === "ปักหมุด" ? "page" : undefined} onClick={() => { setSection("ปักหมุด"); setActiveFolderId(null); setKind("ทั้งหมด"); setMobileMenu(false); }}>
            <ArchiveIcon name="star" size={19} /><small>ปักหมุด</small>
          </button>
          <button type="button" className={section === "ล่าสุด" ? "is-active" : ""} aria-current={section === "ล่าสุด" ? "page" : undefined} onClick={() => { setSection("ล่าสุด"); setActiveFolderId(null); setKind("ทั้งหมด"); setMobileMenu(false); }}>
            <ArchiveIcon name="clock" size={19} /><small>ล่าสุด</small>
          </button>
        </nav>
      </div>

      <AnimatePresence>{dragActive && <motion.div className="papra-drop-overlay" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.14 }}><motion.div initial={{ y: 8, scale: 0.98 }} animate={{ y: 0, scale: 1 }} exit={{ y: 4, scale: 0.99 }} transition={{ duration: 0.16 }}><strong>วางไฟล์เพื่ออัปโหลด</strong><p>ปล่อยไฟล์ที่นี่เพื่อเพิ่มเอกสาร</p></motion.div></motion.div>}</AnimatePresence>
      <AnimatePresence>{uploadOpen && <motion.div className="papra-modal-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }} onClick={() => { if (!uploading) setUploadOpen(false); }}><motion.section className="papra-modal papra-upload-modal" initial={{ opacity: 0, y: 14, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 8, scale: 0.99 }} transition={{ duration: 0.18, ease: "easeOut" }} role="dialog" aria-modal="true" aria-labelledby="papra-upload-title" onClick={(event) => event.stopPropagation()}><header><div><h2 id="papra-upload-title">อัปโหลดเอกสาร</h2><p>เลือกหลายไฟล์และติดตามสถานะการอัปโหลด</p></div><button type="button" onClick={() => setUploadOpen(false)} disabled={uploading}><ArchiveIcon name="close" size={16} /></button></header><UploadDashboard apiBase={apiBase} token={token} initialFiles={uploadFiles} onUploadingChange={setUploading} onUploaded={async (count, hasFailures) => { if (count > 0) await documents.refresh(); if (hasFailures) { setNotice("อัปโหลดสำเร็จ " + count + " ไฟล์ แต่ยังมีไฟล์ที่ไม่สำเร็จ"); return; } setUploadOpen(false); setUploadFiles([]); setNotice("อัปโหลดสำเร็จ " + count + " ไฟล์"); setKind("ทั้งหมด"); setQuery(""); setSort("ใหม่ล่าสุด"); setSection("ล่าสุด"); }} /></motion.section></motion.div>}</AnimatePresence>
      {accountOpen && user && <AccountPanel user={user} token={sessionStorage.getItem(SESSION_STORAGE_KEY) || ""} onClose={() => setAccountOpen(false)} onLogout={() => { setAccountOpen(false); void logout(); }} />}

      <AnimatePresence>{selected && <><motion.button type="button" className="papra-preview-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} onClick={() => setSelected(null)} aria-label="ปิดหน้าต่างพรีวิว" /><motion.aside className="papra-preview-modal" initial={{ opacity: 0, y: 18, scale: 0.985 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 12, scale: 0.99 }} transition={{ type: "spring", stiffness: 320, damping: 30 }} role="dialog" aria-modal="true" aria-label={`พรีวิวไฟล์ ${selected.name}`}>
        <header className="papra-preview-header">
          <div className="papra-preview-heading">
            <small>FILE PREVIEW</small>
            <h2 title={selected.name}>{selected.name}</h2>
            <div className="papra-preview-meta"><span className="papra-preview-extension">{fileExtension(selected.name).toUpperCase() || "FILE"}</span><span>{formatDocumentSize(selected.size)}</span><span>{selected.kind}</span></div>
          </div>
          <button type="button" className="papra-preview-close" onClick={() => setSelected(null)} aria-label="ปิดหน้าต่างพรีวิว" title="ปิด (Esc)"><ArchiveIcon name="close" size={18} /><small>ปิด</small></button>
        </header>
        <div className="papra-preview-body">
          {previewError ? <div className="papra-preview-message"><strong>เปิดตัวอย่างไม่ได้</strong><p>{previewError}</p></div> : previewText !== null && fileExtension(selected.name) !== "docx" ? <TextPreview name={selected.name} text={previewText} rows={csvPreviewRows} /> : previewHtml ? <article className="word-preview" dangerouslySetInnerHTML={{ __html: previewHtml }} /> : previewUrl && (selected.kind === "รูปภาพ" || /\.(?:heic|heif)$/i.test(selected.name)) ? <ImagePreview src={previewUrl} blob={previewBlob} name={selected.name} cacheKey={`${selected.id}:${selected.updatedAt}:${selected.sha256}`} /> : previewPdfSource ? <Suspense fallback={<div className="papra-preview-message">กำลังโหลด PDF…</div>}><PdfPreview src={previewPdfSource.url} headers={previewPdfSource.headers} /></Suspense> : previewUrl && selected.name.toLowerCase().endsWith(".pdf") ? <Suspense fallback={<div className="papra-preview-message">กำลังโหลด PDF…</div>}><PdfPreview src={previewUrl} /></Suspense> : previewUrl && (selected.kind === "Excel" || isXlsxFile(selected.name)) ? <Suspense fallback={<div className="papra-preview-message">กำลังโหลด Excel…</div>}><ExcelPreview src={previewUrl} file={previewBlob || undefined} /></Suspense> : previewUrl && (selected.mimeType.startsWith("audio/") || selected.mimeType.startsWith("video/")) ? <MediaPreview src={previewUrl} mimeType={selected.mimeType} name={selected.name} /> : previewUrl ? <div className="papra-preview-message"><strong>ยังไม่มีตัวแสดงตัวอย่างเฉพาะสำหรับรูปแบบนี้</strong><p>ดาวน์โหลดไฟล์ต้นฉบับเพื่อเปิดดูด้วยโปรแกรมที่รองรับ</p></div> : <div className="papra-preview-message">กำลังเปิดตัวอย่าง…</div>}
        </div>
        <div className="papra-gallery-strip" aria-label="ไฟล์อื่นในรายการ">
          <button type="button" className="papra-gallery-nav" onClick={() => { const previous = visible[selectedIndex - 1]; if (previous) setSelected(previous); }} disabled={selectedIndex <= 0} aria-label="ไฟล์ก่อนหน้า"><ArchiveIcon name="arrow-left" size={17} /></button>
          <div className="papra-gallery-thumbnails">
            {visible.map((doc, index) => <GalleryThumbnail key={doc.id} doc={doc} active={doc.id === selected.id} enabled={Math.abs(index - selectedIndex) <= 3} load={() => loadGalleryThumbnail(doc)} onClick={() => setSelected(doc)} />)}
          </div>
          <button type="button" className="papra-gallery-nav" onClick={() => { const next = visible[selectedIndex + 1]; if (next) setSelected(next); }} disabled={selectedIndex < 0 || selectedIndex >= visible.length - 1} aria-label="ไฟล์ถัดไป"><ArchiveIcon name="chevron-right" size={17} /></button>
        </div>
        <dl className="papra-file-details"><div><dt>เพิ่มเมื่อ</dt><dd>{dateLabel(selected.createdAt)}</dd></div><div><dt>โฟลเดอร์</dt><dd>{selected.folderId ? documents.folders.find((folder) => folder.id === selected.folderId)?.name || "โฟลเดอร์" : "ไม่จัดหมวดหมู่"}</dd></div></dl>
        <div className="papra-drawer-actions">
          {section === "ถังขยะ" ? <button type="button" className="papra-button" onClick={() => { if (selected.id.startsWith("sample-")) setSampleTrashIds((ids) => ids.filter((id) => id !== selected.id)); else void doAction(() => documents.restore(selected.id), "กู้คืนเอกสารแล้ว"); setSelected(null); }}>กู้คืน</button> : <button type="button" className="papra-button" onClick={() => { if (selected.id.startsWith("sample-")) setSamplePinnedIds((ids) => selected.pinned ? ids.filter((id) => id !== selected.id) : [...ids, selected.id]); else void doAction(() => documents.setPinned(selected.id, !selected.pinned), selected.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว"); setSelected(null); }}>{selected.pinned ? "นำหมุดออก" : "ปักหมุด"}</button>}
          {section === "ถังขยะ" && <button type="button" className="papra-button papra-danger" onClick={() => {
            if (!window.confirm(`ลบ "${selected.name}" ออกจาก Backblaze B2 อย่างถาวรหรือไม่? การลบนี้กู้คืนไม่ได้`)) return;
            if (selected.id.startsWith("sample-")) {
              setSampleTrashIds((ids) => ids.filter((id) => id !== selected.id));
              setSamplePermanentlyDeletedIds((ids) => [...new Set([...ids, selected.id])]);
              setSelected(null);
              setNotice("ลบไฟล์ตัวอย่างออกจากถังขยะแล้ว");
            } else {
              void doAction(() => documents.deletePermanently(selected.id), "ลบไฟล์ออกจาก B2 ถาวรแล้ว");
              setSelected(null);
            }
          }} disabled={documents.busy}>ลบถาวรจาก B2</button>}
          <button type="button" className="papra-button" onClick={() => { openMoveDialog(selected); setSelected(null); }}>ย้ายโฟลเดอร์</button>
          {!selected.id.startsWith("sample-") && section !== "ถังขยะ" && <button type="button" className="papra-button" onClick={() => { setRenameTarget(selected); setRenameValue(selected.name); setSelected(null); }}>เปลี่ยนชื่อ</button>}
          {section !== "ถังขยะ" && <button type="button" className="papra-button papra-danger" onClick={() => { if (selected.id.startsWith("sample-")) setSampleTrashIds((ids) => [...new Set([...ids, selected.id])]); else void doAction(() => documents.moveToTrash(selected.id), "ย้ายไปถังขยะแล้ว"); setSelected(null); }}>ถังขยะ</button>}
          <button type="button" className="papra-button papra-primary" onClick={() => void downloadDocument(selected)}>ดาวน์โหลด</button>
        </div>
      </motion.aside></>}</AnimatePresence>

      {downloadTarget && <div className="papra-modal-backdrop papra-export-backdrop" onClick={() => { if (!exporting) setDownloadTarget(null); }}>
        <section className="papra-modal papra-export-modal" role="dialog" aria-modal="true" aria-labelledby="papra-export-title" onClick={(event) => event.stopPropagation()}>
          <header><div><h2 id="papra-export-title">ดาวน์โหลด / แปลงไฟล์</h2><p>{downloadTarget.name}</p></div><button type="button" onClick={() => setDownloadTarget(null)} disabled={exporting} aria-label="ปิดหน้าต่าง"><ArchiveIcon name="close" size={17} /></button></header>
          <div className="papra-export-options">
            <label htmlFor="papra-export-format">เลือกนามสกุลไฟล์</label>
            <select id="papra-export-format" value={downloadFormat} onChange={(event) => setDownloadFormat(event.target.value)} disabled={exporting}>
              {getExportOptions(downloadTarget.name).map((option) => <option key={option.extension} value={option.extension}>{option.label} · {option.description}</option>)}
            </select>
            {fileExtension(downloadTarget.name) === "pdf" && ["png", "jpg"].includes(downloadFormat) && <p className="papra-export-note">PDF หลายหน้าจะส่งออกเฉพาะหน้าแรกเป็นภาพ</p>}
            {fileExtension(downloadTarget.name) === "pdf" && ["docx", "txt"].includes(downloadFormat) && <p className="papra-export-note">ดึงเฉพาะข้อความที่เลือกได้จาก PDF รูปแบบ ตาราง และภาพสแกนอาจไม่ถูกถอดออกมาครบ</p>}
            {downloadFormat === "csv" && ["xlsx", "xlsm"].includes(fileExtension(downloadTarget.name)) && <p className="papra-export-note">ส่งออกเฉพาะชีตแรกของ Excel เป็น CSV</p>}
            {downloadFormat === "pdf" && ["xlsx", "xlsm"].includes(fileExtension(downloadTarget.name)) && <p className="papra-export-note">ส่งออกชีตแรก สูงสุด 500 แถว และ 30 คอลัมน์</p>}
            {downloadFormat === "pdf" && ["csv", "tsv"].includes(fileExtension(downloadTarget.name)) && <p className="papra-export-note">ตารางที่ส่งออกจำกัด 500 แถวเพื่อป้องกันเบราว์เซอร์ทำงานหนัก</p>}
            {downloadFormat === "pdf" && ["xlsx", "xlsm", "csv", "tsv", "docx", "txt", "md", "json", "log", "yaml", "yml", "ini", "conf", "sql", "env"].includes(fileExtension(downloadTarget.name)) && <p className="papra-export-note">จะเปิดหน้าพิมพ์ของเบราว์เซอร์ จากนั้นเลือก “บันทึกเป็น PDF” รูปแบบอาจต่างจากต้นฉบับบางส่วน</p>}
            {["gif"].includes(fileExtension(downloadTarget.name)) && ["png", "jpg", "webp", "pdf"].includes(downloadFormat) && <p className="papra-export-note">ภาพเคลื่อนไหวจะถูกแปลงเป็นภาพนิ่งเฟรมแรก</p>}
            <p className="papra-export-note">ไฟล์ต้นฉบับจะไม่ถูกแก้ไข การแปลงจะสร้างไฟล์ใหม่ให้ดาวน์โหลด</p>
          </div>
          <footer><button type="button" className="papra-button" onClick={() => setDownloadTarget(null)} disabled={exporting}>ยกเลิก</button><button type="button" className="papra-button papra-primary" onClick={() => void performExport()} disabled={exporting}>{exporting ? "กำลังแปลงไฟล์…" : "ดาวน์โหลดไฟล์"}</button></footer>
        </section>
      </div>}

      {bulkMoveOpen && <div className="papra-modal-backdrop" onClick={() => { if (!documents.busy) setBulkMoveOpen(false); }}><section className="papra-modal papra-form-modal" role="dialog" aria-modal="true" aria-labelledby="papra-bulk-move-title" onClick={(event) => event.stopPropagation()}><header><div><h2 id="papra-bulk-move-title">ย้ายไฟล์ที่เลือก</h2><p>{selectedVisible.length} รายการ · เลือกโฟลเดอร์ปลายทาง</p></div><button type="button" onClick={() => setBulkMoveOpen(false)}><ArchiveIcon name="close" size={16} /></button></header><label>ปลายทาง<select value={bulkMoveFolderId} onChange={(event) => setBulkMoveFolderId(event.target.value)}><option value="">ไม่จัดหมวดหมู่</option>{documents.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name} · {folderCount(folder.id)} ไฟล์</option>)}</select></label>{bulkMoveError && <p className="papra-form-error">{bulkMoveError}</p>}<footer><button type="button" className="papra-button" onClick={() => setBulkMoveOpen(false)}>ยกเลิก</button><button type="button" className="papra-button papra-primary" onClick={() => void saveBulkMove()} disabled={documents.busy}>ย้าย {selectedVisible.length} ไฟล์</button></footer></section></div>}

      {moveTarget && <div className="papra-modal-backdrop" onClick={() => { if (!documents.busy) setMoveTarget(null); }}><section className="papra-modal papra-form-modal" role="dialog" aria-modal="true" aria-labelledby="papra-move-title" onClick={(event) => event.stopPropagation()}><header><div><h2 id="papra-move-title">ย้ายเอกสาร</h2><p>{moveTarget.name}</p></div><button type="button" onClick={() => setMoveTarget(null)}><ArchiveIcon name="close" size={16} /></button></header><label>ค้นหาโฟลเดอร์<input type="search" value={moveFolderQuery} onChange={(event) => { setMoveFolderQuery(event.target.value); setMoveFolderId(""); }} placeholder="พิมพ์ชื่อโฟลเดอร์" /></label><label>ปลายทาง<select value={moveFolderId} onChange={(event) => { setMoveFolderId(event.target.value); setMoveFolderQuery(""); }}><option value="">ไม่จัดหมวดหมู่</option>{documents.folders.filter((folder) => folder.name.toLocaleLowerCase("th").includes(moveFolderQuery.trim().toLocaleLowerCase("th"))).map((folder) => <option key={folder.id} value={folder.id}>{folder.name} · {folderCount(folder.id)} ไฟล์</option>)}</select></label>{moveError && <p className="papra-form-error">{moveError}</p>}<footer><button type="button" className="papra-button" onClick={() => setMoveTarget(null)}>ยกเลิก</button><button type="button" className="papra-button papra-primary" onClick={() => void saveMove()} disabled={documents.busy || Boolean(moveFolderQuery.trim())}>ยืนยันการย้าย</button></footer></section></div>}

      {folderDialog && <div className="papra-modal-backdrop" onClick={() => { if (!documents.busy) setFolderDialog(false); }}><section className="papra-modal papra-form-modal" role="dialog" aria-modal="true" aria-labelledby="papra-folder-title" onClick={(event) => event.stopPropagation()}><header><div><h2 id="papra-folder-title">{folderEditId ? "ตั้งค่าโฟลเดอร์" : "สร้างโฟลเดอร์"}</h2><p>จัดระเบียบเอกสารของคุณ</p></div><button type="button" onClick={() => setFolderDialog(false)}><ArchiveIcon name="close" size={16} /></button></header><label>ชื่อโฟลเดอร์<input autoFocus value={folderName} onChange={(event) => setFolderName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveFolder(); }} placeholder="ชื่อโฟลเดอร์" /></label><label>สีประจำโฟลเดอร์<div className="papra-color-choices">{["#78927B","#9AA889","#B49A75","#B98570","#8D9A91","#A4A19A","#7D8B83","#66796B"].map((color) => <button key={color} type="button" aria-label={color} className={folderColor === color ? "is-selected" : ""} style={{ background: color }} onClick={() => setFolderColor(color)} />)}</div></label><div className="papra-folder-icon-field"><span className="papra-folder-field-label">ไอคอนประจำโฟลเดอร์</span><div className="papra-folder-icon-picker" role="group" aria-label="เลือกไอคอนโฟลเดอร์">{folderIconOptions.map((option) => <button key={option.value} type="button" className={folderIcon === option.value ? "is-selected" : ""} aria-pressed={folderIcon === option.value} onClick={() => setFolderIcon(option.value)}><FolderGlyph name={option.value} size={19} /><span>{option.label}</span></button>)}</div></div>{folderError && <p className="papra-form-error">{folderError}</p>}<footer>{folderEditId && <button type="button" className="papra-button papra-danger" onClick={() => void deleteFolderFromDialog()} disabled={documents.busy}>ลบโฟลเดอร์</button>}<button type="button" className="papra-button" onClick={() => setFolderDialog(false)}>ยกเลิก</button><button type="button" className="papra-button papra-primary" onClick={() => void saveFolder()} disabled={!folderName.trim() || documents.busy}>บันทึก</button></footer></section></div>}

      {shareTarget && <div className="papra-modal-backdrop" onClick={() => { if (!shareBusy) setShareTarget(null); }}><section className="papra-modal papra-form-modal" role="dialog" aria-modal="true" aria-labelledby="papra-share-title" onClick={(event) => event.stopPropagation()}><header><div><h2 id="papra-share-title">สร้างลิงก์แชร์ไฟล์</h2><p title={shareTarget.name}>{shareTarget.name}</p></div><button type="button" onClick={() => setShareTarget(null)} disabled={shareBusy}><ArchiveIcon name="close" size={16} /></button></header>
        {!shareLink ? <>
          <label>ลิงก์ใช้งานได้<select value={shareExpiry} onChange={(event) => setShareExpiry(event.target.value)}><option value="1">1 ชั่วโมง</option><option value="24">24 ชั่วโมง</option><option value="72">3 วัน</option><option value="168">7 วัน</option><option value="720">30 วัน</option></select></label>
          <label>รหัสผ่าน (ไม่บังคับ)<input type="password" autoComplete="new-password" value={sharePassword} onChange={(event) => setSharePassword(event.target.value)} placeholder="อย่างน้อย 8 ตัวอักษร" /></label>
          <label style={{ display: "flex", flexDirection: "row", alignItems: "center", gap: 9 }}><input type="checkbox" style={{ width: 16, height: 16 }} checked={shareAllowDownload} onChange={(event) => setShareAllowDownload(event.target.checked)} /> อนุญาตให้ผู้รับดาวน์โหลดไฟล์</label>
          {shareError && <p className="papra-form-error" role="alert">{shareError}</p>}
          <footer><button type="button" className="papra-button" onClick={() => setShareTarget(null)} disabled={shareBusy}>ยกเลิก</button><button type="button" className="papra-button papra-primary" onClick={() => void createShareLink()} disabled={shareBusy}>{shareBusy ? "กำลังสร้างลิงก์…" : "สร้างลิงก์"}</button></footer>
        </> : <>
          <p role="status" style={{ color: "#47734e" }}>สร้างลิงก์เรียบร้อย · หมดอายุ {new Date(shareLink.expiresAt).toLocaleString("th-TH")}</p>
          <label>ลิงก์สำหรับส่งต่อ<input readOnly value={shareLink.url} onFocus={(event) => event.currentTarget.select()} /></label>
          <footer><button type="button" className="papra-button" onClick={() => setShareTarget(null)}>ปิด</button><button type="button" className="papra-button papra-primary" onClick={() => { void navigator.clipboard.writeText(shareLink.url).then(() => setNotice("คัดลอกลิงก์แล้ว")).catch(() => setShareError("คัดลอกอัตโนมัติไม่ได้ กรุณาเลือกและคัดลอกลิงก์")); }}>คัดลอกลิงก์</button></footer>
          {shareError && <p className="papra-form-error" role="alert">{shareError}</p>}
        </>}
      </section></div>}

      {renameTarget && <div className="papra-modal-backdrop" onClick={() => setRenameTarget(null)}><section className="papra-modal papra-form-modal" role="dialog" aria-modal="true" aria-labelledby="papra-rename-title" onClick={(event) => event.stopPropagation()}><header><div><h2 id="papra-rename-title">เปลี่ยนชื่อเอกสาร</h2><p>ชื่อใหม่จะแสดงในคลังเอกสาร</p></div><button type="button" onClick={() => setRenameTarget(null)}><ArchiveIcon name="close" size={16} /></button></header><label>ชื่อไฟล์<input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveRename(); }} /></label><footer><button type="button" className="papra-button" onClick={() => setRenameTarget(null)}>ยกเลิก</button><button type="button" className="papra-button papra-primary" onClick={() => void saveRename()} disabled={!renameValue.trim() || documents.busy}>บันทึก</button></footer></section></div>}

      {contextMenu && <><button type="button" className="papra-context-dismiss" aria-label="ปิดเมนูคำสั่ง" onClick={() => setContextMenu(null)} /><div className="papra-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} role="menu" aria-label="คำสั่งเพิ่มเติม">
        {contextMenu.type === "file" ? <>
          <div className="papra-context-heading" title={contextMenu.doc.name}>{contextMenu.doc.name}</div>
          <button type="button" role="menuitem" onClick={() => void runFileContextAction("open", contextMenu.doc)}>เปิดตัวอย่าง</button>
          {section === "ถังขยะ" ? <button type="button" role="menuitem" onClick={() => void runFileContextAction("restore", contextMenu.doc)}>กู้คืน</button> : <>
            <button type="button" role="menuitem" onClick={() => void runFileContextAction("pin", contextMenu.doc)}>{contextMenu.doc.pinned ? "นำออกจากรายการปักหมุด" : "ปักหมุด"}</button>
            <button type="button" role="menuitem" onClick={() => void runFileContextAction("rename", contextMenu.doc)} disabled={contextMenu.doc.id.startsWith("sample-")}>เปลี่ยนชื่อ</button>
            <button type="button" role="menuitem" onClick={() => void runFileContextAction("move", contextMenu.doc)}>ย้ายโฟลเดอร์</button>
            <button type="button" role="menuitem" onClick={() => void runFileContextAction("download", contextMenu.doc)}>ดาวน์โหลด</button>
            {!contextMenu.doc.id.startsWith("sample-") && <button type="button" role="menuitem" onClick={() => void runFileContextAction("share", contextMenu.doc)}>สร้างลิงก์แชร์เพื่อดู / ดาวน์โหลด</button>}
            <button type="button" role="menuitem" className="is-danger" onClick={() => void runFileContextAction("trash", contextMenu.doc)}>ย้ายไปถังขยะ</button>
          </>}
          {section === "ถังขยะ" && <button type="button" role="menuitem" className="is-danger" onClick={() => void runFileContextAction("permanent", contextMenu.doc)}>ลบถาวรจาก B2</button>}
        </> : <>
          <div className="papra-context-heading">{contextMenu.folder.name}</div>
          <button type="button" role="menuitem" onClick={() => { setActiveFolderId(contextMenu.folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); setContextMenu(null); }}>เปิดโฟลเดอร์</button>
          <button type="button" role="menuitem" onClick={() => { openFolderDialog(contextMenu.folder); setContextMenu(null); }}>ตั้งค่าโฟลเดอร์</button>
        </>}
      </div></>}
      <ArchiveAssistantPopup documents={documents.active} onOpenDocument={(id) => { const doc = documents.active.find((item) => item.id === id); if (doc) { setSection("ทั้งหมด"); setKind("ทั้งหมด"); setActiveFolderId(null); setSelected(doc); } }} />
      <Toaster position="bottom-center" duration={3000} closeButton theme={darkMode ? "dark" : "light"} />
    </div>
    </MotionConfig>
  );
}
