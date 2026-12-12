import { Icon } from "./icons";
import ArchiveV2 from "./ArchiveV2";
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
import { Icon as ArchiveIcon, type IconName as ArchiveIconName } from "./icons";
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
import BrandMark from "./BrandMark";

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
    <main className="login">
      <aside className="login-hero" aria-hidden="true">
        <BrandMark className="login-hero-mark" />
        <h2>คลังเอกสารส่วนตัว</h2>
        <p>เก็บ ค้นหา และแชร์ไฟล์ของคุณไว้ในที่เดียว</p>
        <ul>
          <li>อัปโหลด PDF, Excel, Word และรูปภาพ</li>
          <li>ค้นหาเนื้อหาในเอกสารด้วยผู้ช่วย AI</li>
          <li>แชร์ลิงก์พร้อมกำหนดวันหมดอายุ</li>
        </ul>
      </aside>
      <section className="login-pane">
        <form className="login-card" onSubmit={submit} noValidate={false}>
          <div className="login-head">
            <BrandMark className="login-mark" />
            <h1>เข้าสู่ระบบ</h1>
            <p className="login-sub">ใส่อีเมลและรหัสผ่านของบัญชีคุณ</p>
          </div>

          {sessionError && <div className="login-error" role="alert">{sessionError}{onRetrySession && <button type="button" className="login-link" onClick={onRetrySession}>ลองอีกครั้ง</button>}</div>}

          <div className="login-field">
            <label htmlFor="login-email">อีเมล</label>
            <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="login-field">
            <label htmlFor="login-password">รหัสผ่าน</label>
            <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>

          {error && <div className="login-error" role="alert">{error}</div>}

          <button className="login-submit" type="submit" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
        </form>
      </section>
    </main>
  );
}

export default function DocumentArchive() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(true);
  const [sessionCheckError, setSessionCheckError] = useState("");
  const [section, setSection] = useState<Section>("ทั้งหมด");
  const [kind, setKind] = useState<Kind>("ทั้งหมด");
  const [query, setQuery] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const searchWrapRef = useRef<HTMLDivElement>(null);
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
    ["backupmilky.sample-folder-map", "backupmilky.sample-pinned", "backupmilky.sample-trash", "backupmilky.sample-deleted"].forEach((key) => localStorage.removeItem(key));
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
      // AnimatePresence keeps the preview mounted while its exit animation runs.
      // The previous effect cleanup revokes its object URL after that animation.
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
    const source = "";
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
        blob = await documents.openContentBlob(selected.id);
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
      if (currentUrl) {
        // Keep the source alive until Motion has finished removing the exiting
        // preview. Revoking it immediately makes images/media flash or vanish.
        const urlToRevoke = currentUrl;
        window.setTimeout(() => URL.revokeObjectURL(urlToRevoke), 700);
      }
    };
  }, [selected?.id]);

  useEffect(() => {
    if (!notice) return;
    toast(notice);
    const timeout = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const active = documents.active;
  const trash: DocumentRecord[] = documents.trash;
  const libraryItems: DocumentRecord[] = active;
  const searchResults = useMemo(() => {
    const term = query.trim().toLocaleLowerCase("th");
    if (!term) return [];
    return libraryItems.filter((item) => item.name.toLocaleLowerCase("th").includes(term)).sort((a, b) => a.name.localeCompare(b.name, "th")).slice(0, 8);
  }, [libraryItems, query]);
  const openSearchResult = (doc: DocumentRecord) => { setSearchOpen(false); setQuery(""); setSection("ทั้งหมด"); setKind("ทั้งหมด"); setActiveFolderId(null); setSelected(doc); };
  useEffect(() => {
    const closeSearch = (event: PointerEvent) => { if (!searchWrapRef.current?.contains(event.target as Node)) setSearchOpen(false); };
    document.addEventListener("pointerdown", closeSearch);
    return () => document.removeEventListener("pointerdown", closeSearch);
  }, []);
  const libraryTotal = documents.stats.total;
  const recentTotal = documents.stats.recent;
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
  const loadGalleryThumbnail = async (doc: DocumentRecord): Promise<Blob> => documents.openContentBlob(doc.id);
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
      const sourceBlob = await documents.openContentBlob(downloadTarget.id);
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
      setShareTarget(doc);
      setShareExpiry("24");
      setSharePassword("");
      setShareAllowDownload(true);
      setShareLink(null);
      setShareError("");
      return;
    }
    if (action === "pin") {
      await doAction(() => documents.setPinned(doc.id, !doc.pinned), doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว");
      return;
    }
    if (action === "trash") {
      if (!window.confirm(`ย้าย "${doc.name}" ไปถังขยะหรือไม่?`)) return;
      await doAction(() => documents.moveToTrash(doc.id), "ย้ายไปถังขยะแล้ว");
      return;
    }
    if (action === "restore") {
      await doAction(() => documents.restore(doc.id), "กู้คืนเอกสารแล้ว");
      return;
    }
    if (action === "permanent") {
      if (!window.confirm(`ลบ "${doc.name}" ออกจาก Backblaze B2 อย่างถาวรหรือไม่? การลบนี้กู้คืนไม่ได้`)) return;
      await doAction(() => documents.deletePermanently(doc.id), "ลบไฟล์ออกจาก B2 ถาวรแล้ว");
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
        if (action === "pin") await documents.setPinned(doc.id, !allPinned);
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
      await documents.moveToFolder(moveTarget.id, moveFolderId || null);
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
        await documents.moveToFolder(doc.id, bulkMoveFolderId || null);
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
    { label: "ปักหมุด", title: "ปักหมุด", icon: "star", count: documents.stats.pinned },
    { label: "ล่าสุด", title: "ล่าสุด", icon: "clock", count: recentTotal },
    { label: "ถังขยะ", title: "ถังขยะ", icon: "trash", count: documents.stats.trash },
  ];
  const typeCounts = Object.fromEntries(filters.map((item) => [item, item === "ทั้งหมด" ? libraryItems.length : libraryItems.filter((file) => file.kind === item).length])) as Record<Kind, number>;
  const folderCount = (folderId: string) => documents.folders.find((folder) => folder.id === folderId)?.fileCount || 0;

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
  return <ArchiveV2 apiBase={apiBase} token={token} email={user.email} onLogout={() => void logout()} />;
}