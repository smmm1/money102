import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { motion } from "motion/react";
import { useAutoAnimate } from "@formkit/auto-animate/react";
import NumberFlow from "@number-flow/react";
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
import { formatDocumentSize, type DocumentRecord } from "./lib/document-api";
const PdfPreview = lazy(() => import("./PdfPreview"));
const ExcelPreview = lazy(() => import("./ExcelPreview"));
import AccountPanel from "./AccountPanel";
import UploadDashboard from "./UploadDashboard";
import DOMPurify from "dompurify";
import { fileExtension, parseCsvRows, readTextBlob, TextPreview } from "./TextPreview";

const filters = ["ทั้งหมด", "PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"] as const;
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
    <main className="login-shell">
      <form className="login-card" onSubmit={submit}>
        <div className="brand-mark">b.</div>
        <div className="eyebrow">PERSONAL DOCUMENT ARCHIVE</div>
        <h1>เข้าสู่คลังเอกสาร</h1>
        <p>ลงชื่อเข้าใช้เพื่อเข้าถึงเอกสารส่วนตัวของคุณ</p>
        {sessionError && <div className="login-error" role="alert">{sessionError}<button type="button" onClick={onRetrySession}>ลองตรวจสอบ Session อีกครั้ง</button></div>}
        <label htmlFor="login-email">อีเมล</label>
        <input id="login-email" type="email" autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="login-password">รหัสผ่าน</label>
        <input id="login-password" type="password" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        {error && <div className="login-error" role="alert">{error}</div>}
        <button className="primary-button" type="submit" disabled={busy}>{busy ? "กำลังเข้าสู่ระบบ…" : "เข้าสู่ระบบ"}</button>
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
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [sort, setSort] = useState("ใหม่ล่าสุด");
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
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
  const [moveFolderId, setMoveFolderId] = useState("");
  const [moveFolderQuery, setMoveFolderQuery] = useState("");
  const [moveError, setMoveError] = useState("");
  const [renameValue, setRenameValue] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  useEffect(() => {
    const handleWorkspaceKeys = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target?.closest("input, textarea, select, [contenteditable='true']"));
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "p") { event.preventDefault(); setCommandOpen(true); setCommandQuery(""); return; }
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
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", handleWorkspaceKeys);
    return () => window.removeEventListener("keydown", handleWorkspaceKeys);
  }, []);
  const [activeFolderId, setActiveFolderId] = useState<string | null>(null);
  const [folderDialog, setFolderDialog] = useState(false);
  const [folderError, setFolderError] = useState("");
  const [folderEditId, setFolderEditId] = useState<string | null>(null);
  const [folderName, setFolderName] = useState("");
  const [folderColor, setFolderColor] = useState("#D69A36");
  const [folderIcon, setFolderIcon] = useState("folder");
  type DisplayMode = "table" | "list" | "compact" | "cards" | "gallery" | "grouped";
  const [displayMode, setDisplayMode] = useState<DisplayMode>(() => {
    try {
      const saved = localStorage.getItem("backupmilky.display-mode") || localStorage.getItem("backupmilky.folder-view");
      return saved === "list" || saved === "compact" || saved === "cards" || saved === "gallery" || saved === "grouped" ? saved : "table";
    } catch { return "table"; }
  });
  useEffect(() => { setSelectedIds([]); }, [section, kind, query, activeFolderId, displayMode]);

  const displayModes: { id: DisplayMode; label: string; icon: string; description: string }[] = [
    { id: "table", label: "ตาราง", icon: "☷", description: "ข้อมูลครบทุกคอลัมน์" },
    { id: "list", label: "รายการ", icon: "≡", description: "เรียงเป็นแถวอ่านง่าย" },
    { id: "compact", label: "แบบย่อ", icon: "▤", description: "แสดงหลายรายการในพื้นที่น้อย" },
    { id: "cards", label: "การ์ด", icon: "▦", description: "แยกแต่ละรายการเป็นการ์ด" },
    { id: "gallery", label: "แกลเลอรี", icon: "▧", description: "เน้นภาพและไอคอนไฟล์" },
    { id: "grouped", label: "แยกหมวด", icon: "▥", description: "จัดกลุ่มตามประเภทไฟล์" },
  ];
  const renderDisplayModeMenu = () => (
    <details className="display-mode-menu">
      <summary title="เลือกรูปแบบการแสดงผล"><span className="display-mode-current-icon">{displayModes.find((mode) => mode.id === displayMode)?.icon || "☷"}</span><span>มุมมอง</span><b>⌄</b></summary>
      <div className="display-mode-popover">
        <strong>รูปแบบการแสดงผล</strong>
        {displayModes.map((mode) => <button type="button" key={mode.id} className={displayMode === mode.id ? "display-mode-choice selected" : "display-mode-choice"} onClick={(event) => { setDisplayMode(mode.id); const details = event.currentTarget.closest("details"); if (details) details.open = false; }}>
          <span className="display-mode-choice-icon">{mode.icon}</span><span><b>{mode.label}</b><small>{mode.description}</small></span>{displayMode === mode.id && <span className="display-mode-check">✓</span>}
        </button>)}
      </div>
    </details>
  );
  const fileInput = useRef<HTMLInputElement>(null);
  const [tableListRef] = useAutoAnimate<HTMLTableSectionElement>({ duration: 180, easing: "ease-out" });
  const [documentListRef] = useAutoAnimate<HTMLDivElement>({ duration: 180, easing: "ease-out" });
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
  useEffect(() => {
    try {
      localStorage.setItem("backupmilky.display-mode", displayMode);
      localStorage.setItem("backupmilky.folder-view", displayMode);
    } catch { /* storage may be unavailable */ }
  }, [displayMode]);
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
      setPreviewBlob(null);
      return;
    }
    let currentUrl = "";
    let cancelled = false;
    setPreviewUrl("");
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
    if (query.trim()) rows = rows.filter((item) => item.name.toLocaleLowerCase("th").includes(query.trim().toLocaleLowerCase("th")));
    if (sort === "ชื่อ A–Z") rows = [...rows].sort((a, b) => a.name.localeCompare(b.name, "th"));
    if (sort === "ขนาดไฟล์") rows = [...rows].sort((a, b) => b.size - a.size);
    if (sort === "เก่าสุด") rows = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return rows;
  }, [active, trash, libraryItems, section, activeFolderId, kind, query, sort]);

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
  const toggleSelected = (id: string) => setSelectedIds((current) => current.includes(id) ? current.filter((item) => item !== id) : [...current, id]);
  const selectVisible = (checked: boolean) => setSelectedIds((current) => checked ? [...new Set([...current, ...visible.map((doc) => doc.id)])] : current.filter((id) => !visible.some((doc) => doc.id === id)));
  const runBulkAction = async (action: "pin" | "trash" | "restore") => {
    const targets = selectedVisible;
    if (!targets.length) return;
    if (action === "trash" && !window.confirm(`ย้าย ${targets.length} ไฟล์ไปถังขยะใช่หรือไม่?`)) return;
    const allPinned = targets.every((doc) => doc.pinned);
    try {
      for (const doc of targets) {
        if (doc.id.startsWith("sample-")) {
          if (action === "pin") setSamplePinnedIds((ids) => allPinned ? ids.filter((id) => id !== doc.id) : [...new Set([...ids, doc.id])]);
          if (action === "trash") setSampleTrashIds((ids) => [...new Set([...ids, doc.id])]);
          if (action === "restore") setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id));
        } else if (action === "pin") await documents.setPinned(doc.id, !allPinned);
        else if (action === "trash") await documents.moveToTrash(doc.id);
        else await documents.restore(doc.id);
      }
      setSelectedIds([]);
      setNotice(action === "pin" ? (allPinned ? "นำหมุดออกจากไฟล์ที่เลือกแล้ว" : "ปักหมุดไฟล์ที่เลือกแล้ว") : action === "trash" ? "ย้ายไฟล์ที่เลือกไปถังขยะแล้ว" : "กู้คืนไฟล์ที่เลือกแล้ว");
    } catch (cause) {
      setNotice(cause instanceof Error ? `ดำเนินการได้บางส่วน: ${cause.message}` : "ดำเนินการบางไฟล์ไม่สำเร็จ กรุณาตรวจสอบรายการอีกครั้ง");
    }
  };

  const commandItems = [
    { id: "upload", label: "อัปโหลดไฟล์", detail: "เลือกไฟล์จากอุปกรณ์ หรือวางไฟล์ลงในหน้าต่าง", icon: "↑" },
    { id: "overview", label: "ไปหน้าภาพรวม", detail: "สรุปคลังเอกสารและพื้นที่จัดเก็บ", icon: "▦" },
    { id: "all", label: "ดูไฟล์ทั้งหมด", detail: "ค้นหา จัดเรียง และจัดการเอกสาร", icon: "▤" },
    { id: "pinned", label: "เปิดรายการโปรด", detail: "ไฟล์ที่ปักหมุดไว้", icon: "☆" },
    { id: "recent", label: "เปิดไฟล์ล่าสุด", detail: "ไฟล์ที่เพิ่มหรือแก้ไขใน 7 วัน", icon: "◷" },
    { id: "trash", label: "เปิดถังขยะ", detail: "กู้คืนหรือลบไฟล์ถาวร", icon: "♲" },
    { id: "folders", label: "จัดการโฟลเดอร์", detail: "สร้างและจัดระเบียบหมวดเอกสาร", icon: "▰" },
    { id: "refresh", label: "ซิงก์ข้อมูลล่าสุด", detail: "ดึงรายการและสถานะพื้นที่จัดเก็บใหม่", icon: "↻" },
  ];
  const runCommand = (id: string) => {
    setCommandOpen(false);
    setCommandQuery("");
    setQuery(""); setKind("ทั้งหมด"); setActiveFolderId(null);
    if (id === "upload") fileInput.current?.click();
    else if (id === "refresh") void documents.refresh();
    else if (id === "folders") setSection("เอกสาร");
    else setSection(({ overview: "ภาพรวม", all: "ทั้งหมด", pinned: "ปักหมุด", recent: "ล่าสุด", trash: "ถังขยะ" } as Record<string, Section>)[id] || "ภาพรวม");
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

  const saveRename = async () => {
    if (!renameTarget || !renameValue.trim()) return;
    await doAction(() => documents.rename(renameTarget.id, renameValue.trim()), "เปลี่ยนชื่อเอกสารแล้ว");
    setRenameTarget(null);
  };

  if (checkingSession) {
    return <main className="login-shell"><div className="login-card"><div className="brand-mark">b.</div><p>กำลังตรวจสอบบัญชี…</p></div></main>;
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

  const navItems: { label: Section; title: string; icon: string; count?: number }[] = [
    { label: "ภาพรวม", title: "ภาพรวม", icon: "▦", count: libraryTotal },
    { label: "ทั้งหมด", title: "ไฟล์ทั้งหมด", icon: "▤", count: libraryTotal },
    { label: "ปักหมุด", title: "รายการโปรด", icon: "☆", count: documents.stats.pinned + demoActive.filter((file) => file.pinned).length },
    { label: "ล่าสุด", title: "เพิ่มล่าสุด", icon: "◷", count: recentTotal },
    { label: "ถังขยะ", title: "ถังขยะ", icon: "♲", count: documents.stats.trash + demoTrash.length },
  ];
  const typeCounts = Object.fromEntries(filters.map((item) => [item, item === "ทั้งหมด" ? libraryItems.length : libraryItems.filter((file) => file.kind === item).length])) as Record<Kind, number>;
  const folderCount = (folderId: string) => (documents.folders.find((folder) => folder.id === folderId)?.fileCount || 0)
    + sampleFiles.filter((file) => !sampleTrashIds.includes(file.id) && sampleFolderMap[file.id] === folderId).length;
  const totalBytes = libraryItems.reduce((sum, file) => sum + file.size, 0);
  const bytesByKind = Object.fromEntries(filters.filter((item) => item !== "ทั้งหมด").map((item) => [
    item,
    libraryItems.filter((file) => file.kind === item).reduce((sum, file) => sum + file.size, 0),
  ])) as Record<Exclude<Kind, "ทั้งหมด">, number>;
  const formatPercent = (bytes: number) => Math.round((bytes / Math.max(totalBytes, 1)) * 100);
  const storageUsage = documents.storageUsage;
  const storagePercent = storageUsage?.freeUsagePercent ?? 0;
  const storageProgress = Math.min(100, Math.max(0, storagePercent));
  const storageRemainingText = storageUsage
    ? storageUsage.freeRemainingBytes > 0
      ? `เหลือฟรี ${formatDocumentSize(storageUsage.freeRemainingBytes)}`
      : `เกินโควตาฟรี ${formatDocumentSize(storageUsage.overFreeBytes)}`
    : documents.storageError ? "อ่านข้อมูลจาก B2 ไม่สำเร็จ" : "กำลังอ่านข้อมูลจาก B2…";

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark">▤</div><div><strong>backupmilky</strong><span>คลังเอกสารส่วนตัว</span></div><button className="mobile-close" onClick={() => setMobileMenu(false)}>×</button></div>
        <input ref={fileInput} type="file" hidden multiple onChange={uploadSelected} />
        <div className="sidebar-scroll">
          <div className="nav-caption">คลังเอกสาร</div>
          <nav className="sidebar-nav">{navItems.map((item) => <button key={item.label} className={section === item.label ? "nav-item active" : "nav-item"} onClick={() => { setSection(item.label); setActiveFolderId(null); setKind("ทั้งหมด"); setQuery(""); setMobileMenu(false); }}><span className="nav-icon">{item.icon}</span><span>{item.title}</span>{item.count !== undefined && <em>{item.count}</em>}</button>)}</nav>
          <div className="nav-caption folder-caption-title">ประเภทไฟล์</div>
          <nav className="sidebar-nav">{filters.filter((item) => item !== "ทั้งหมด").map((item) => <button key={item} className={kind === item && section === "ทั้งหมด" ? "nav-item active" : "nav-item"} onClick={() => { setKind(item); setSection("ทั้งหมด"); setActiveFolderId(null); setQuery(""); setMobileMenu(false); }}><span className={"kind-dot dot-" + item} /><span>{item}</span><em>{typeCounts[item]}</em></button>)}</nav>
          <div className="nav-section-heading"><span>โฟลเดอร์</span><button type="button" onClick={() => openFolderDialog()} title="สร้างโฟลเดอร์ใหม่">＋ ใหม่</button></div>
          <nav className="sidebar-nav category-nav">
            <button className={section === "เอกสาร" && !activeFolderId ? "nav-item active" : "nav-item"} onClick={() => { setSection("เอกสาร"); setActiveFolderId(null); setKind("ทั้งหมด"); setQuery(""); setMobileMenu(false); }}><span className="nav-icon">▤</span><span>ทุกหมวด</span><em>{documents.folders.length}</em></button>
            {documents.folders.map((folder) => <button key={folder.id} className={section === "โฟลเดอร์" && activeFolderId === folder.id ? "nav-item active" : "nav-item"} onClick={() => { setSection("โฟลเดอร์"); setActiveFolderId(folder.id); setKind("ทั้งหมด"); setQuery(""); setMobileMenu(false); }}><span className="folder-nav-dot" style={{ background: folder.color || "#8b9b91" }}></span><span className="sidebar-folder-name">{folder.name}</span><em>{folderCount(folder.id)}</em></button>)}
          </nav>
        </div>
        <div className="sidebar-bottom">
          <div className="sidebar-account-caption">บัญชีที่กำลังใช้งาน</div>
          <div className="profile"><div className="avatar">{user.email.slice(0, 1).toUpperCase()}</div><div><strong>{user.email}</strong><span>บัญชีส่วนตัว</span></div><button className="more" onClick={() => void logout()} title="ออกจากระบบ">ออก</button></div>
        </div>
      </aside>
      {mobileMenu && <button className="scrim" aria-label="ปิดเมนู" onClick={() => setMobileMenu(false)} />}
      <main className="main" onDragEnter={(event) => { event.preventDefault(); if (event.dataTransfer.types.includes("Files")) setDragActive(true); }} onDragOver={(event) => { event.preventDefault(); if (event.dataTransfer.types.includes("Files")) setDragActive(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragActive(false); }} onDrop={(event) => { event.preventDefault(); setDragActive(false); if (event.dataTransfer.files.length) addUploadFiles(event.dataTransfer.files); }}>
        <header className="topbar topbar-reference"><div className="topbar-leading"><button className="mobile-menu" onClick={() => setMobileMenu(true)}>☰</button><span className="topbar-context">คลังเอกสาร <i>/</i> <b>{section === "เอกสาร" ? "เอกสาร" : section === "ภาพรวม" ? "ภาพรวม" : section === "โฟลเดอร์" ? activeFolder?.name || "โฟลเดอร์" : section}</b></span></div><label className="topbar-search"><span>⌕</span><input ref={searchInputRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหาไฟล์หรือเอกสาร..." aria-label="ค้นหาไฟล์หรือเอกสาร" />{query && <button type="button" className="search-clear" aria-label="ล้างคำค้น" title="ล้างคำค้น" onClick={() => { setQuery(""); searchInputRef.current?.focus(); }}>×</button>}<kbd>Ctrl K</kbd></label><div className="top-actions"><button type="button" className="command-trigger" onClick={() => { setCommandOpen(true); setCommandQuery(""); }} title="เปิดศูนย์คำสั่ง (Ctrl + Shift + P)"><span>⌘</span><span>คำสั่ง</span><kbd>Ctrl ⇧ P</kbd></button><span className="topbar-sync"><i />{documents.error ? "ซิงก์ไม่สำเร็จ" : documents.loading ? "กำลังซิงก์" : "อัปเดตแล้ว"}</span><button className="topbar-refresh" onClick={() => void documents.refresh()} title="รีเฟรชรายการ">↻</button><div className="profile-menu-wrap"><button className="profile-trigger" onClick={() => setProfileMenuOpen((open) => !open)} aria-label="เมนูบัญชี" aria-expanded={profileMenuOpen} title="บัญชีและหลังบ้าน"><span className="profile-trigger-avatar">{user.email.slice(0, 1).toUpperCase()}</span></button>{profileMenuOpen && <><button className="profile-menu-dismiss" aria-label="ปิดเมนู" onClick={() => setProfileMenuOpen(false)} /><div className="profile-menu"><div className="profile-menu-user">{user.email}</div><button onClick={() => { setProfileMenuOpen(false); setAccountOpen(true); }}>บัญชีของฉัน</button>{user.email.toLowerCase() === "s2mtha16@gmail.com" && <button onClick={() => { setProfileMenuOpen(false); window.location.assign("/backoffice"); }}><span>▦</span> หลังบ้านเว็บไซต์</button>}</div></>}</div></div></header>
        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">DOCUMENT LIBRARY</div><h1>{section === "เอกสาร" ? "โฟลเดอร์" : section === "โฟลเดอร์" ? activeFolder?.name || "โฟลเดอร์" : section}</h1><p>{section === "เอกสาร" ? "จัดการโฟลเดอร์และเปิดดูเอกสารของคุณ" : "จัดเก็บและค้นหาเอกสารสำคัญของคุณได้ในที่เดียว"}</p></div>{section === "ภาพรวม" && <button className="primary-button" onClick={() => fileInput.current?.click()} disabled={documents.busy}>＋ <span>อัปโหลดเอกสาร</span></button>}</div>
          {documents.error && <div className="demo-banner"><span className="demo-icon">!</span><div><strong>ระบบแจ้งเตือน</strong><p>{documents.error}</p><button className="filter-button" onClick={() => void documents.refresh()}>ลองอีกครั้ง</button></div></div>}
          {section === "เอกสาร" ? (
            <section className="folder-page">
              <div className="folder-page-heading"><div><h2>โฟลเดอร์ของฉัน</h2><p>เลือกโฟลเดอร์เพื่อเปิดดูเอกสารภายใน หรือสร้างโฟลเดอร์ใหม่</p></div><button className="primary-button" onClick={() => openFolderDialog()}>＋ สร้างโฟลเดอร์</button></div>
              <div className="folder-view-toolbar"><span>จัดเรียงโฟลเดอร์</span>{renderDisplayModeMenu()}</div>
              {documents.folders.length ? (displayMode === "table" ? <div className="folder-table-wrap"><table className="folder-table"><thead><tr><th>ชื่อโฟลเดอร์</th><th>จำนวนเอกสาร</th><th>จัดการ</th></tr></thead><tbody>{documents.folders.map((folder) => <tr key={folder.id}><td><button className="folder-table-name" onClick={() => { setActiveFolderId(folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); }}><span className="folder-card-icon" style={{ color: folder.color, background: folder.color + "18" }}>▰</span><strong>{folder.name}</strong></button></td><td>{(folder.fileCount + sampleFiles.filter((file) => !sampleTrashIds.includes(file.id) && sampleFolderMap[file.id] === folder.id).length).toLocaleString("th-TH")}</td><td><button className="folder-card-edit" title="ตั้งค่าโฟลเดอร์" onClick={() => openFolderDialog(folder)}>···</button></td></tr>)}</tbody></table></div> : displayMode === "grouped" ? <div className="folder-groups">{Array.from(new Set(documents.folders.map((folder) => folder.icon || "folder"))).map((icon) => <section className="folder-group" key={icon}><h3>{icon === "briefcase" ? "งานและธุรกิจ" : icon === "image" ? "รูปภาพ" : icon === "file-text" ? "เอกสาร" : icon === "star" ? "รายการโปรด" : "โฟลเดอร์ทั่วไป"}</h3><div className="folder-grid folder-view-cards">{documents.folders.filter((folder) => (folder.icon || "folder") === icon).map((folder) => (
                <article className="folder-card" key={folder.id}>
                  <button className="folder-card-open" onClick={() => { setActiveFolderId(folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); }}>
                    <span className="folder-card-icon" style={{ color: folder.color, background: folder.color + "18" }}>{folder.icon === "image" ? "▧" : folder.icon === "briefcase" ? "▣" : folder.icon === "file-text" ? "▤" : folder.icon === "star" ? "☆" : "▰"}</span>
                    <span className="folder-card-copy"><strong>{folder.name}</strong><small>{(folder.fileCount + sampleFiles.filter((file) => !sampleTrashIds.includes(file.id) && sampleFolderMap[file.id] === folder.id).length).toLocaleString("th-TH")} เอกสาร</small></span>
                  </button>
                  <button className="folder-card-edit" title="ตั้งค่าโฟลเดอร์" onClick={() => openFolderDialog(folder)}>···</button>
                </article>
              ))}</div></section>)}</div> : <div className={`folder-grid folder-view-${displayMode}`}>{documents.folders.map((folder) => (
                <article className="folder-card" key={folder.id}>
                  <button className="folder-card-open" onClick={() => { setActiveFolderId(folder.id); setSection("โฟลเดอร์"); setKind("ทั้งหมด"); }}>
                    <span className="folder-card-icon" style={{ color: folder.color, background: folder.color + "18" }}>{folder.icon === "image" ? "▧" : folder.icon === "briefcase" ? "▣" : folder.icon === "file-text" ? "▤" : folder.icon === "star" ? "☆" : "▰"}</span>
                    <span className="folder-card-copy"><strong>{folder.name}</strong><small>{(folder.fileCount + sampleFiles.filter((file) => !sampleTrashIds.includes(file.id) && sampleFolderMap[file.id] === folder.id).length).toLocaleString("th-TH")} เอกสาร</small></span>
                  </button>
                  <button className="folder-card-edit" title="ตั้งค่าโฟลเดอร์" onClick={() => openFolderDialog(folder)}>···</button>
                </article>
              ))}</div>) : <div className="folder-empty"><div>▱</div><strong>ยังไม่มีโฟลเดอร์</strong><p>สร้างโฟลเดอร์แรกเพื่อเริ่มจัดหมวดหมู่เอกสาร</p><button className="primary-button" onClick={() => openFolderDialog()}>＋ สร้างโฟลเดอร์แรก</button></div>}
            </section>
          ) : (
          <>
          {section === "ภาพรวม" && <section className="dashboard-stats" aria-label="สรุปคลังเอกสาร">
            <button type="button" className="dashboard-stat dashboard-stat-total dashboard-stat-button" aria-label="เปิดไฟล์ทั้งหมด" onClick={() => { setSection("ทั้งหมด"); setKind("ทั้งหมด"); setActiveFolderId(null); setQuery(""); }}>
              <div className="dashboard-stat-heading"><span className="dashboard-stat-icon">▦</span><span className="dashboard-stat-label">ไฟล์ทั้งหมด</span></div>
              <strong className="dashboard-stat-value"><NumberFlow value={libraryTotal} locales="th-TH" /></strong>
              <span className="dashboard-stat-note">เอกสารในคลังส่วนตัว</span>
            </button>
            <button type="button" className="dashboard-stat dashboard-stat-storage dashboard-stat-button" aria-label="เปิดรายการไฟล์ที่ใช้พื้นที่จัดเก็บ" onClick={() => { setSection("ทั้งหมด"); setKind("ทั้งหมด"); setActiveFolderId(null); setQuery(""); }}>
              <div className="dashboard-stat-heading"><span className="dashboard-stat-icon">▤</span><span className="dashboard-stat-label">พื้นที่จัดเก็บ Backblaze B2</span></div>
              <strong className="dashboard-stat-value">{storageUsage ? `${(storageUsage.usedBytes / 1_000_000_000).toFixed(4)} GB` : "—"} <small>ใช้ไป</small></strong>
              <span className="dashboard-stat-note">{storageUsage ? `เหลือ ${(storageUsage.freeRemainingBytes / 1_000_000_000).toFixed(4)} GB จากโควตาฟรี 10.0000 GB` : storageRemainingText}</span>
              <span className="dashboard-stat-note">{storageUsage ? `ใช้แล้ว ${storagePercent.toFixed(2)}% · ${storageUsage.fileVersions.toLocaleString("th-TH")} เวอร์ชันไฟล์` : "โควตาฟรีทั้งหมด 10.0000 GB"}</span>
              <div className="dashboard-stat-track" role="progressbar" aria-label="ใช้พื้นที่ฟรีของ Backblaze B2" aria-valuemin={0} aria-valuemax={100} aria-valuenow={storageProgress}><i style={{ width: `${storageProgress}%` }} /></div>
              {storageUsage && <span className="dashboard-stat-note">ข้อมูลเฉพาะ bucket นี้ · อัปเดต {new Date(storageUsage.measuredAt).toLocaleTimeString("th-TH", { hour: "2-digit", minute: "2-digit" })}</span>}
              {!storageUsage && documents.storageError && <span className="dashboard-stat-note" role="status">ระบบจะลองอ่านข้อมูลให้อัตโนมัติทุก 15 วินาที</span>}
            </button>
            {filters.filter((item) => item !== "ทั้งหมด").map((item) => {
              const bytes = bytesByKind[item];
              const percent = formatPercent(bytes);
              return <button type="button" className={`dashboard-stat dashboard-stat-kind dashboard-stat-button tone-${kindColor(item)}`} key={item} aria-label={`เปิดรายการ ${item}`} onClick={() => { setSection("ทั้งหมด"); setKind(item); setActiveFolderId(null); setQuery(""); }}>
                <div className="dashboard-stat-heading"><span className="dashboard-stat-dot" /><span className="dashboard-stat-label">{item}</span></div>
                <strong className="dashboard-stat-value"><NumberFlow value={typeCounts[item]} locales="th-TH" /> <small>ไฟล์</small></strong>
                <span className="dashboard-stat-note">{formatDocumentSize(bytes)} · {percent}% ของพื้นที่</span>
                <div className="dashboard-stat-track"><i style={{ width: `${percent}%` }} /></div>
              </button>;
            })}
          </section>}
          <section className="documents-panel">
            <div className="panel-heading"><div><h2>{section === "ภาพรวม" || section === "ล่าสุด" ? "รายการล่าสุด" : "รายการเอกสาร"}</h2><p>{documents.loading ? "กำลังโหลดรายการ…" : `แสดง ${visible.length} รายการ รวมไฟล์ตัวอย่างทดสอบ ${sampleFiles.length} ไฟล์`}</p></div><div className="panel-actions">{renderDisplayModeMenu()}<button className="filter-button" onClick={() => openFolderDialog()}>＋ โฟลเดอร์ใหม่</button><button className="filter-button" onClick={() => void documents.refresh()}>↻ รีเฟรช</button></div></div>
            {selectedVisible.length > 0 && <div className="bulk-toolbar" role="region" aria-label="การจัดการไฟล์ที่เลือก"><div><strong>เลือกแล้ว {selectedVisible.length} ไฟล์</strong><button type="button" onClick={() => setSelectedIds([])}>ยกเลิกการเลือก</button></div><div>{section === "ถังขยะ" ? <button type="button" onClick={() => void runBulkAction("restore")} disabled={documents.busy}>↶ กู้คืนที่เลือก</button> : <><button type="button" onClick={() => void runBulkAction("pin")} disabled={documents.busy}>☆ ปักหมุด / เอาหมุดออก</button><button type="button" className="bulk-danger" onClick={() => void runBulkAction("trash")} disabled={documents.busy}>♲ ย้ายไปถังขยะ</button></>}</div></div>}
            <div className="toolbar toolbar-reference"><div className="toolbar-summary"><strong>{section === "ถังขยะ" ? "รายการที่ลบแล้ว" : section === "ปักหมุด" ? "เอกสารที่บันทึกไว้" : section === "ล่าสุด" ? "รายการล่าสุด" : "ไฟล์ทั้งหมด"}</strong><span>จัดเรียงและกรองเอกสารตามต้องการ</span></div><div className="toolbar-right"><label className="sort-control"><span>เรียงตาม</span><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="เรียงลำดับ"><option>ใหม่ล่าสุด</option><option>เก่าสุด</option><option>ชื่อ A–Z</option><option>ขนาดไฟล์</option></select></label><button className="filter-button" onClick={() => { setKind("ทั้งหมด"); setQuery(""); setSection("ภาพรวม"); }}>↺ <span>ล้างตัวกรอง</span></button></div></div>
            <div className="filter-row">{filters.map((filter) => <button key={filter} className={kind === filter ? "filter-chip selected" : "filter-chip"} onClick={() => setKind(filter)}>{filter}<span>{typeCounts[filter]}</span></button>)}</div>
            {displayMode === "table" ? <div className="table-wrap table-wrap-reference"><table className="archive-table"><thead><tr><th className="file-col"><span>ชื่อไฟล์</span><input className="archive-select-checkbox" type="checkbox" aria-label="เลือกไฟล์ที่แสดงทั้งหมด" checked={visible.length > 0 && visible.every((doc) => selectedIds.includes(doc.id))} onChange={(event) => selectVisible(event.target.checked)} /></th><th>ประเภท</th><th>แก้ไขล่าสุด</th><th>ขนาดไฟล์</th><th>โฟลเดอร์</th><th className="action-col">การดำเนินการ</th></tr></thead><tbody ref={tableListRef}>
              {visible.map((doc) => <tr key={doc.id}>
                <td className="file-name-cell"><input className="archive-select-checkbox" type="checkbox" aria-label={`เลือก ${doc.name}`} checked={selectedIds.includes(doc.id)} onChange={() => toggleSelected(doc.id)} /><button className="file-name file-name-inline" title={doc.name} onClick={() => setSelected(doc)}><span className="file-row-badge">{(doc.name.split(".").pop() || "FILE").toUpperCase()}</span><span className="file-row-title">{doc.name}</span></button></td>
                <td><span className={`type-pill ${kindColor(doc.kind)}`}>{doc.kind}</span></td><td className="muted-cell">{dateLabel(doc.updatedAt)}</td><td className="muted-cell file-size-cell">{formatDocumentSize(doc.size)}</td><td><button type="button" className="folder-move-button" disabled={documents.busy || section === "ถังขยะ"} onClick={() => openMoveDialog(doc)}>{doc.folderId ? "เปลี่ยนโฟลเดอร์" : "＋ ย้ายเข้าโฟลเดอร์"}</button></td>
                <td><div className="row-actions">{section === "ถังขยะ" ? <><button title="กู้คืน" disabled={documents.busy} onClick={() => doc.id.startsWith("sample-") ? (setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id)), setNotice("กู้คืนไฟล์ตัวอย่างแล้ว")) : void doAction(() => documents.restore(doc.id), "กู้คืนเอกสารแล้ว")}>↶</button><button title="ลบถาวร" disabled={documents.busy} onClick={() => { if (window.confirm("ลบเอกสารนี้ถาวรใช่หรือไม่?")) { if (doc.id.startsWith("sample-")) { setSampleFiles((files) => files.filter((file) => file.id !== doc.id)); setSamplePermanentlyDeletedIds((ids) => [...new Set([...ids, doc.id])]); setSampleTrashIds((ids) => ids.filter((id) => id !== doc.id)); setSamplePinnedIds((ids) => ids.filter((id) => id !== doc.id)); setSampleFolderMap((map) => { const next = { ...map }; delete next[doc.id]; return next; }); setNotice("ลบไฟล์ตัวอย่างถาวรแล้ว"); } else void doAction(() => documents.deletePermanently(doc.id), "ลบเอกสารถาวรแล้ว"); } }}>×</button></> : <><button className={doc.pinned ? "pinned" : ""} title={doc.pinned ? "นำออกจากปักหมุด" : "ปักหมุด"} disabled={documents.busy} onClick={() => doc.id.startsWith("sample-") ? (setSamplePinnedIds((ids) => doc.pinned ? ids.filter((id) => id !== doc.id) : [...ids, doc.id]), setNotice(doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดไฟล์ตัวอย่างแล้ว")) : void doAction(() => documents.setPinned(doc.id, !doc.pinned), doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว")}>☆</button>{!doc.id.startsWith("sample-") && <button title="เปลี่ยนชื่อ" onClick={() => { setRenameTarget(doc); setRenameValue(doc.name); }}>✎</button>}<button title="ย้ายไปถังขยะ" disabled={documents.busy} onClick={() => doc.id.startsWith("sample-") ? (setSampleTrashIds((ids) => [...new Set([...ids, doc.id])]), setNotice("ย้ายไฟล์ตัวอย่างไปถังขยะแล้ว")) : void doAction(() => documents.moveToTrash(doc.id), "ย้ายไปถังขยะแล้ว")}>♲</button></>}</div></td>
              </tr>)}
            </tbody></table>
              {documents.loading && <div className="empty-state"><strong>กำลังโหลดเอกสาร…</strong></div>}
              {!documents.loading && visible.length === 0 && <div className="empty-state"><div>⌕</div><strong>{query || kind !== "ทั้งหมด" ? "ไม่พบไฟล์ที่ตรงกับเงื่อนไข" : "ยังไม่มีเอกสารในรายการนี้"}</strong><p>{query || kind !== "ทั้งหมด" ? "ลองเปลี่ยนคำค้นหรือเลือกประเภทไฟล์อื่น" : "อัปโหลดไฟล์แรกเพื่อเริ่มจัดเก็บเอกสารของคุณ"}</p>{query || kind !== "ทั้งหมด" ? <button className="filter-button" onClick={() => { setQuery(""); setKind("ทั้งหมด"); }}>ล้างตัวกรอง</button> : <button className="primary-button" onClick={() => fileInput.current?.click()}>＋ อัปโหลดเอกสาร</button>}</div>}
            </div> : displayMode === "grouped" ? <div className="document-groups">{Array.from(new Set(visible.map((doc) => doc.kind))).map((group) => <section className="document-group" key={group}><h3><span className={`type-pill ${kindColor(group)}`}>{group}</span><small>{visible.filter((doc) => doc.kind === group).length} ไฟล์</small></h3><div className="document-card-grid">{visible.filter((doc) => doc.kind === group).map((doc) => <article className="document-card" key={doc.id}><button className="document-card-main" onClick={() => setSelected(doc)}><span className={`file-icon ${kindColor(doc.kind)}`}>{doc.kind === "รูปภาพ" ? "▧" : doc.kind === "Excel" ? "▦" : "▤"}</span><span><strong>{doc.name}</strong><small>{formatDocumentSize(doc.size)} · {dateLabel(doc.createdAt)}</small></span></button><div className="document-card-meta"><span>{doc.folderId ? documents.folders.find((folder) => folder.id === doc.folderId)?.name || "โฟลเดอร์" : "ไม่จัดหมวดหมู่"}</span><button type="button" className="folder-move-button" disabled={documents.busy || section === "ถังขยะ"} onClick={() => openMoveDialog(doc)}>ย้าย</button></div></article>)}</div></section>)}</div> : <div className={`document-view document-view-${displayMode}`} ref={documentListRef}>{visible.map((doc) => <article className="document-view-item" key={doc.id}><button className="document-view-main" onClick={() => setSelected(doc)}><span className={`file-icon ${kindColor(doc.kind)}`}>{doc.kind === "รูปภาพ" ? "▧" : doc.kind === "Excel" ? "▦" : "▤"}</span><span className="document-view-copy"><strong>{doc.name}</strong><small>{doc.kind} · {formatDocumentSize(doc.size)} · {dateLabel(doc.createdAt)}</small></span></button><span className="document-view-folder">{doc.folderId ? documents.folders.find((folder) => folder.id === doc.folderId)?.name || "โฟลเดอร์" : "ไม่จัดหมวดหมู่"}</span><div className="document-view-actions"><button type="button" className="folder-move-icon" title="ย้ายไปยังโฟลเดอร์" disabled={documents.busy || section === "ถังขยะ"} onClick={() => openMoveDialog(doc)}>↗</button><button className={doc.pinned ? "pinned" : ""} title={doc.pinned ? "นำออกจากปักหมุด" : "ปักหมุด"} disabled={documents.busy} onClick={() => doc.id.startsWith("sample-") ? (setSamplePinnedIds((ids) => doc.pinned ? ids.filter((id) => id !== doc.id) : [...ids, doc.id]), setNotice(doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดไฟล์ตัวอย่างแล้ว")) : void doAction(() => documents.setPinned(doc.id, !doc.pinned), doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว")}>☆</button>{!doc.id.startsWith("sample-") && <button title="เปลี่ยนชื่อ" onClick={() => { setRenameTarget(doc); setRenameValue(doc.name); }}>✎</button>}<button title="ย้ายไปถังขยะ" disabled={documents.busy || section === "ถังขยะ"} onClick={() => doc.id.startsWith("sample-") ? (setSampleTrashIds((ids) => [...new Set([...ids, doc.id])]), setNotice("ย้ายไฟล์ตัวอย่างไปถังขยะแล้ว")) : void doAction(() => documents.moveToTrash(doc.id), "ย้ายไปถังขยะแล้ว")}>♲</button></div></article>)}</div>}
            <div className="table-footer"><span>แสดง {visible.length} จาก {section === "ถังขยะ" ? (documents.stats.trash + demoTrash.length) : section === "ปักหมุด" ? (documents.stats.pinned + demoActive.filter((file) => file.pinned).length) : section === "ล่าสุด" ? recentTotal : section === "โฟลเดอร์" ? (activeFolder?.fileCount || 0) + sampleFiles.filter((file) => !sampleTrashIds.includes(file.id) && sampleFolderMap[file.id] === activeFolderId).length : libraryTotal} รายการ</span><span>ข้อมูลบัญชี + ไฟล์ตัวอย่างทดสอบ</span></div>
          </section>
          </>
          )}
          <footer className="page-footer"><span>backupmilky <b>·</b> คลังเอกสารส่วนตัว</span><span>Private Document Archive</span></footer>
        </div>
      </main>
      {commandOpen && <div className="command-backdrop" onClick={() => setCommandOpen(false)}><section className="command-dialog" role="dialog" aria-modal="true" aria-label="ศูนย์คำสั่ง" onClick={(event) => event.stopPropagation()}><div className="command-dialog-search"><span>⌕</span><input autoFocus value={commandQuery} onChange={(event) => setCommandQuery(event.target.value)} placeholder="พิมพ์เพื่อค้นหาคำสั่ง..." onKeyDown={(event) => { if (event.key === "Escape") setCommandOpen(false); if (event.key === "Enter") { const first = commandItems.find((item) => `${item.label} ${item.detail}`.toLocaleLowerCase("th").includes(commandQuery.trim().toLocaleLowerCase("th"))); if (first) runCommand(first.id); } }} /><kbd>ESC</kbd></div><div className="command-list">{commandItems.filter((item) => `${item.label} ${item.detail}`.toLocaleLowerCase("th").includes(commandQuery.trim().toLocaleLowerCase("th"))).map((item) => <button type="button" key={item.id} onClick={() => runCommand(item.id)}><span className="command-item-icon">{item.icon}</span><span><strong>{item.label}</strong><small>{item.detail}</small></span><span className="command-enter">↵</span></button>)}{commandItems.every((item) => !`${item.label} ${item.detail}`.toLocaleLowerCase("th").includes(commandQuery.trim().toLocaleLowerCase("th"))) && <div className="command-empty">ไม่พบคำสั่งที่ตรงกับคำค้น</div>}</div><footer>เคล็ดลับ: กด <kbd>Ctrl</kbd> + <kbd>Shift</kbd> + <kbd>P</kbd> เพื่อเปิดศูนย์คำสั่ง</footer></section></div>}
      {dragActive && <div className="upload-drop-overlay" aria-live="polite"><div className="upload-drop-card"><span className="upload-drop-icon">↓</span><strong>วางไฟล์เพื่ออัปโหลด</strong><p>ปล่อยไฟล์ที่นี่เพื่อเลือกเอกสารเข้าคิวอัปโหลด</p></div></div>}
      {uploadOpen && <div className="modal-backdrop upload-modal-backdrop" onClick={() => { if (!uploading) setUploadOpen(false); }}><motion.section className="upload-modal upload-modal-uppy" initial={{ opacity: 0, y: 14, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: "spring", stiffness: 360, damping: 30 }} role="dialog" aria-modal="true" aria-labelledby="upload-modal-title" onClick={(event) => event.stopPropagation()}><header className="upload-modal-head"><div><h3 id="upload-modal-title">อัปโหลดเอกสาร</h3><p>เพิ่มหลายไฟล์พร้อมติดตามสถานะและลองส่งใหม่เมื่อมีข้อผิดพลาด</p></div><button type="button" aria-label="ปิด" disabled={uploading} onClick={() => setUploadOpen(false)}>×</button></header><div className="uppy-upload-content"><UploadDashboard apiBase={apiBase} token={token} initialFiles={uploadFiles} onUploadingChange={setUploading} onUploaded={async (count, hasFailures) => { if (count > 0) await documents.refresh(); if (hasFailures) { setNotice(`อัปโหลดสำเร็จ ${count} ไฟล์ · ยังมีไฟล์ที่ไม่สำเร็จ กรุณาลองใหม่ในหน้าต่างนี้`); return; } setUploadOpen(false); setUploadFiles([]); setNotice(`อัปโหลดสำเร็จ ${count} ไฟล์ · แสดงในรายการล่าสุดแล้ว`); setKind("ทั้งหมด"); setQuery(""); setSort("ใหม่ล่าสุด"); setSection("ล่าสุด"); }} /></div></motion.section></div>}{accountOpen && user && <AccountPanel user={user} token={sessionStorage.getItem(SESSION_STORAGE_KEY) || ""} onClose={() => setAccountOpen(false)} onLogout={() => { setAccountOpen(false); void logout(); }} />}
      {selected && <div className="modal-backdrop preview-backdrop" onClick={() => setSelected(null)}><div className="preview-modal" onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><span className={`file-icon large ${kindColor(selected.kind)}`}>▤</span><div><strong>{selected.name}</strong><small>{selected.kind} · {formatDocumentSize(selected.size)}</small></div></div><button onClick={() => setSelected(null)}>×</button></div><div className="preview-body">{previewError ? <div className="preview-placeholder"><strong>เปิดตัวอย่างไม่ได้</strong><p>{previewError}</p></div> : previewText !== null && fileExtension(selected.name) !== "docx" ? <TextPreview name={selected.name} text={previewText} rows={csvPreviewRows} /> : previewHtml ? <article className="word-preview" dangerouslySetInnerHTML={{ __html: previewHtml }} /> : previewUrl && selected.kind === "รูปภาพ" ? <img className="document-image-preview" src={previewUrl} alt={selected.name} /> : previewUrl && selected.name.toLowerCase().endsWith(".pdf") ? <Suspense fallback={<div className="preview-placeholder"><strong>กำลังโหลดตัวแสดง PDF…</strong></div>}><PdfPreview src={previewUrl} /></Suspense> : previewUrl && (selected.kind === "Excel" || isXlsxFile(selected.name)) ? <Suspense fallback={<div className="preview-placeholder"><strong>กำลังโหลดตัวแสดง Excel…</strong></div>}><ExcelPreview src={previewUrl} file={previewBlob || undefined} /></Suspense> : previewUrl ? <div className="preview-placeholder"><strong>ยังไม่มีตัวแสดงตัวอย่างสำหรับไฟล์ชนิดนี้</strong><p>คุณสามารถดาวน์โหลดไฟล์ต้นฉบับได้</p></div> : <div className="preview-placeholder"><strong>กำลังเปิดตัวอย่าง…</strong></div>}</div><div className="modal-foot"><span>เพิ่มเมื่อ {dateLabel(selected.createdAt)}</span><a className="download-button" href={previewUrl || undefined} download={selected.name} aria-disabled={!previewUrl}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" /></svg> ดาวน์โหลด</a><button className="close-preview-button" onClick={() => setSelected(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg> ปิดหน้าต่าง</button></div></div></div>}
      {moveTarget && <div className="modal-backdrop" onClick={() => { if (!documents.busy) setMoveTarget(null); }}><section className="rename-modal folder-modal move-folder-modal" role="dialog" aria-modal="true" aria-labelledby="move-folder-title" onClick={(event) => event.stopPropagation()}><h3 id="move-folder-title">ย้ายไฟล์ไปยังโฟลเดอร์</h3><p className="move-folder-filename" title={moveTarget.name}>{moveTarget.name}</p><label htmlFor="move-folder-search">ค้นหาโฟลเดอร์ปลายทาง</label><input id="move-folder-search" className="move-folder-search" type="search" value={moveFolderQuery} onChange={(event) => { setMoveFolderQuery(event.target.value); setMoveFolderId(""); }} placeholder="พิมพ์ชื่อโฟลเดอร์…" autoComplete="off" /><label htmlFor="move-folder-select">เลือกปลายทาง</label><select id="move-folder-select" className="move-folder-select" value={moveFolderId} onChange={(event) => { setMoveFolderId(event.target.value); setMoveFolderQuery(""); }}><option value="">ไม่จัดหมวดหมู่ (ย้ายออกจากโฟลเดอร์)</option>{documents.folders.filter((folder) => folder.name.toLocaleLowerCase("th").includes(moveFolderQuery.trim().toLocaleLowerCase("th"))).map((folder) => <option key={folder.id} value={folder.id}>{folder.name} · {folderCount(folder.id)} ไฟล์</option>)}</select>{moveFolderQuery.trim() && documents.folders.every((folder) => !folder.name.toLocaleLowerCase("th").includes(moveFolderQuery.trim().toLocaleLowerCase("th"))) && <small className="move-folder-no-results">ไม่พบโฟลเดอร์ที่ตรงกับคำค้น</small>}{moveError && <div className="login-error folder-error" role="alert">{moveError}</div>}<div className="folder-modal-actions"><button className="filter-button" onClick={() => setMoveTarget(null)} disabled={documents.busy}>ยกเลิก</button><button className="primary-button" onClick={() => void saveMove()} disabled={documents.busy || Boolean(moveFolderQuery.trim())}>{documents.busy ? "กำลังย้าย…" : "ยืนยันการย้าย"}</button></div></section></div>}
      {folderDialog && <div className="modal-backdrop" onClick={() => { if (!documents.busy) setFolderDialog(false); }}><div className="rename-modal folder-modal" onClick={(event) => event.stopPropagation()}><h3>{folderEditId ? "ตั้งค่าโฟลเดอร์" : "สร้างโฟลเดอร์"}</h3><p>จัดระเบียบเอกสารด้วยชื่อ สี และไอคอน</p><label>ชื่อโฟลเดอร์</label><input autoFocus value={folderName} onChange={(event) => setFolderName(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveFolder(); }} /><label>สีประจำโฟลเดอร์</label><div className="folder-colors">{["#D69A36","#D66D67","#C45D91","#8B78B8","#6286BB","#3B9A91","#4E9C78","#718078"].map((color) => <button key={color} type="button" aria-label={color} className={folderColor === color ? "color-choice selected" : "color-choice"} style={{ background: color }} onClick={() => setFolderColor(color)} />)}</div><label>ไอคอน</label><div className="folder-icons">{["folder","folder-open","briefcase","image","file-text","star","bookmark","heart","book-open","archive","cloud","shield-check"].map((icon) => <button key={icon} type="button" className={folderIcon === icon ? "icon-choice selected" : "icon-choice"} onClick={() => setFolderIcon(icon)}>{icon === "folder" ? "▰" : icon === "folder-open" ? "▱" : icon === "briefcase" ? "▣" : icon === "image" ? "▧" : icon === "file-text" ? "▤" : icon === "star" ? "☆" : icon === "bookmark" ? "▮" : icon === "heart" ? "♡" : icon === "book-open" ? "▥" : icon === "archive" ? "▤" : icon === "cloud" ? "☁" : "◇"}</button>)}</div>{folderError && <div className="login-error folder-error" role="alert">{folderError}</div>}<div className="folder-modal-actions">{folderEditId && <button className="filter-button danger-button" onClick={() => void deleteFolderFromDialog()} disabled={documents.busy}>ลบโฟลเดอร์</button>}<button className="filter-button" onClick={() => setFolderDialog(false)} disabled={documents.busy}>ยกเลิก</button><button className="primary-button" onClick={() => void saveFolder()} disabled={!folderName.trim() || documents.busy}>{documents.busy ? "กำลังบันทึก…" : "บันทึก"}</button></div></div></div>}
      {renameTarget && <div className="modal-backdrop" onClick={() => setRenameTarget(null)}><div className="rename-modal" onClick={(event) => event.stopPropagation()}><h3>เปลี่ยนชื่อเอกสาร</h3><p>ชื่อใหม่จะแสดงในคลังเอกสารของคุณ</p><input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveRename(); }} /><div><button className="filter-button" onClick={() => setRenameTarget(null)}>ยกเลิก</button><button className="primary-button" onClick={() => void saveRename()} disabled={!renameValue.trim() || documents.busy}>บันทึก</button></div></div></div>}
      <Toaster position="bottom-center" duration={3000} closeButton theme="system" toastOptions={{ className: "backupmilky-toast" }} />
      <nav className="mobile-bottom">{navItems.slice(0, 4).map((item) => <button key={item.label} className={section === item.label ? "active" : ""} onClick={() => { setSection(item.label); setActiveFolderId(null); }}><span>{item.icon}</span>{item.label}</button>)}</nav>
    </div>
  );
}
