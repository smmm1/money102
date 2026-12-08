import { useEffect, useMemo, useRef, useState, type FormEvent, type ChangeEvent } from "react";
import { useDocuments } from "./hooks/useDocuments";
import {
  getApiBaseUrl,
  SESSION_STORAGE_KEY,
  signIn,
  signOut,
  validateSession,
  type SessionUser,
} from "./lib/auth-api";
import { formatDocumentSize, type DocumentRecord } from "./lib/document-api";

const filters = ["ทั้งหมด", "PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"] as const;
type Section = "ทั้งหมด" | "ปักหมุด" | "ล่าสุด" | "ถังขยะ";
type Kind = (typeof filters)[number];

const sampleFiles: Array<DocumentRecord & { publicUrl: string }> = [
  { id: "sample-01", name: "01-project-brief.pdf", kind: "PDF", mimeType: "application/pdf", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/01-project-brief.pdf" },
  { id: "sample-02", name: "02-meeting-summary.pdf", kind: "PDF", mimeType: "application/pdf", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/02-meeting-summary.pdf" },
  { id: "sample-03", name: "03-inventory.csv", kind: "Excel", mimeType: "text/csv", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/03-inventory.csv" },
  { id: "sample-04", name: "04-monthly-summary.csv", kind: "Excel", mimeType: "text/csv", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/04-monthly-summary.csv" },
  { id: "sample-05", name: "05-readme.txt", kind: "อื่นๆ", mimeType: "text/plain", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/05-readme.txt" },
  { id: "sample-06", name: "06-contact-note.txt", kind: "อื่นๆ", mimeType: "text/plain", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/06-contact-note.txt" },
  { id: "sample-07", name: "07-quick-guide.md", kind: "อื่นๆ", mimeType: "text/markdown", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/07-quick-guide.md" },
  { id: "sample-08", name: "08-release-notes.md", kind: "อื่นๆ", mimeType: "text/markdown", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/08-release-notes.md" },
  { id: "sample-09", name: "09-folder-cover.svg", kind: "รูปภาพ", mimeType: "image/svg+xml", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/09-folder-cover.svg" },
  { id: "sample-10", name: "10-status-illustration.svg", kind: "รูปภาพ", mimeType: "image/svg+xml", size: 0, sha256: "", pinned: false, createdAt: "2026-12-08T00:00:00.000Z", updatedAt: "2026-12-08T00:00:00.000Z", deletedAt: null, purgeAt: null, publicUrl: "/sample-files/10-status-illustration.svg" },
];

function dateLabel(value: string): string {
  return new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(new Date(value));
}

function kindColor(kind: DocumentRecord["kind"]): string {
  return ({ PDF: "red", Excel: "green", Word: "blue", รูปภาพ: "amber", อื่นๆ: "gray" })[kind];
}

function LoginScreen({ onLogin }: { onLogin: (email: string, password: string) => Promise<void> }) {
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
  const [section, setSection] = useState<Section>("ทั้งหมด");
  const [kind, setKind] = useState<Kind>("ทั้งหมด");
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("ใหม่ล่าสุด");
  const [selected, setSelected] = useState<DocumentRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState("");
  const [previewText, setPreviewText] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState("");
  const [renameTarget, setRenameTarget] = useState<DocumentRecord | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileMenu, setMobileMenu] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const apiBase = getApiBaseUrl();
  const token = typeof window === "undefined" ? "" : sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const documents = useDocuments(apiBase, user ? token : "");

  useEffect(() => {
    let mounted = true;
    validateSession()
      .then((nextUser) => { if (mounted) setUser(nextUser); })
      .catch(() => { sessionStorage.removeItem(SESSION_STORAGE_KEY); })
      .finally(() => { if (mounted) setCheckingSession(false); });
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!selected) {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl("");
      return;
    }
    let currentUrl = "";
    let cancelled = false;
    setPreviewUrl("");
    setPreviewText(null);
    setPreviewError("");
    const sample = sampleFiles.find((item) => item.id === selected.id);
    const source = sample ? sample.publicUrl : "";
    const loadPreview = async (url: string) => {
      setPreviewUrl(url);
      const extension = selected.name.split(".").pop()?.toLowerCase() || "";
      if (["txt", "md", "csv", "json", "xml"].includes(extension)) {
        const response = await fetch(url);
        if (!response.ok) throw new Error("อ่านไฟล์ตัวอย่างไม่สำเร็จ");
        const content = await response.text();
        if (!cancelled) setPreviewText(content);
      }
    };
    const open = async () => {
      try {
        const url = source || await documents.openContent(selected.id);
        if (!source) currentUrl = url;
        if (cancelled) {
          if (currentUrl) URL.revokeObjectURL(currentUrl);
          return;
        }
        await loadPreview(url);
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
    const timeout = window.setTimeout(() => setNotice(""), 3000);
    return () => window.clearTimeout(timeout);
  }, [notice]);

  const active = documents.active;
  const trash = documents.trash;
  const libraryItems: DocumentRecord[] = [...sampleFiles, ...active];
  const visible = useMemo(() => {
    let rows: DocumentRecord[] = section === "ถังขยะ" ? trash : libraryItems;
    if (section === "ปักหมุด") rows = rows.filter((item) => item.pinned);
    if (section === "ล่าสุด") {
      const cutoff = Date.now() - 7 * 24 * 60 * 60 * 1000;
      rows = rows.filter((item) => new Date(item.updatedAt).getTime() >= cutoff);
    }
    if (kind !== "ทั้งหมด") rows = rows.filter((item) => item.kind === kind);
    if (query.trim()) rows = rows.filter((item) => item.name.toLocaleLowerCase("th").includes(query.trim().toLocaleLowerCase("th")));
    if (sort === "ชื่อ A–Z") rows = [...rows].sort((a, b) => a.name.localeCompare(b.name, "th"));
    if (sort === "ขนาดไฟล์") rows = [...rows].sort((a, b) => b.size - a.size);
    if (sort === "เก่าสุด") rows = [...rows].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    return rows;
  }, [active, trash, libraryItems, section, kind, query, sort]);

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

  const doAction = async (action: () => Promise<void>, success: string) => {
    try {
      await action();
      setNotice(success);
    } catch {
      // The hook exposes the server error in its error state.
    }
  };

  const uploadSelected = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      await documents.upload(file);
      setNotice("อัปโหลดเอกสารแล้ว");
      setSection("ทั้งหมด");
      setKind("ทั้งหมด");
    } catch {
      // The hook exposes the server error in its error state.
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
  if (!user) return <LoginScreen onLogin={login} />;

  const navItems: { label: Section; icon: string; count?: number }[] = [
    { label: "ทั้งหมด", icon: "▦", count: libraryItems.length },
    { label: "ปักหมุด", icon: "☆", count: active.filter((item) => item.pinned).length },
    { label: "ล่าสุด", icon: "◷" },
    { label: "ถังขยะ", icon: "♲", count: trash.length },
  ];

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark">b.</div><div><strong>backupmilky</strong><span>คลังเอกสารส่วนตัว</span></div><button className="mobile-close" onClick={() => setMobileMenu(false)}>×</button></div>
        <button className="upload-button" onClick={() => fileInput.current?.click()} disabled={documents.busy}><span>＋</span> อัปโหลดเอกสาร</button>
        <input ref={fileInput} type="file" hidden onChange={uploadSelected} />
        <div className="nav-caption">พื้นที่ของฉัน</div>
        <nav>{navItems.map((item) => <button key={item.label} className={section === item.label ? "nav-item active" : "nav-item"} onClick={() => { setSection(item.label); setKind("ทั้งหมด"); setMobileMenu(false); }}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.count !== undefined && <em>{item.count}</em>}</button>)}</nav>
        <div className="nav-caption file-caption">ประเภทไฟล์</div>
        <nav>{filters.slice(1).map((item) => <button key={item} className={kind === item ? "nav-item active" : "nav-item"} onClick={() => { setKind(kind === item ? "ทั้งหมด" : item); setSection("ทั้งหมด"); setMobileMenu(false); }}><span className={`kind-dot dot-${item}`}></span><span>{item}</span></button>)}</nav>
        <div className="sidebar-bottom">
          <div className="storage-card"><div className="storage-head"><span>พื้นที่จัดเก็บ</span><b>{documents.loading ? "กำลังโหลด" : "เชื่อมต่อแล้ว"}</b></div><div className="storage-track"><i /></div><p>พื้นที่ส่วนตัวบน Cloud Storage</p></div>
          <button className="settings-link" onClick={() => setNotice("การตั้งค่าบัญชีจะเพิ่มในขั้นตอนถัดไป")}>⚙ ตั้งค่า</button>
          <div className="profile"><div className="avatar">{user.email.slice(0, 1).toUpperCase()}</div><div><strong>{user.email}</strong><span>บัญชีส่วนตัว</span></div><button className="more" onClick={() => void logout()} title="ออกจากระบบ">ออก</button></div>
        </div>
      </aside>
      {mobileMenu && <button className="scrim" aria-label="ปิดเมนู" onClick={() => setMobileMenu(false)} />}
      <main className="main">
        <header className="topbar"><button className="mobile-menu" onClick={() => setMobileMenu(true)}>☰</button><div className="breadcrumb">คลังเอกสาร <span>/</span> <b>{section === "ทั้งหมด" ? "เอกสารทั้งหมด" : section}</b></div><div className="top-actions"><span className="secure-label"><i /> พื้นที่ส่วนตัว</span><button className="help-button" onClick={() => void documents.refresh()}>↻</button></div></header>
        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">DOCUMENT LIBRARY</div><h1>{section === "ทั้งหมด" ? "เอกสารทั้งหมด" : section}</h1><p>จัดเก็บและค้นหาเอกสารสำคัญของคุณได้ในที่เดียว</p></div><button className="primary-button" onClick={() => fileInput.current?.click()} disabled={documents.busy}>＋ <span>อัปโหลดเอกสาร</span></button></div>
          {documents.error && <div className="demo-banner"><span className="demo-icon">!</span><div><strong>ระบบแจ้งเตือน</strong><p>{documents.error}</p><button className="filter-button" onClick={() => void documents.refresh()}>ลองอีกครั้ง</button></div></div>}
          <div className="stats-grid">
            <div className="stat-card"><div className="stat-icon mint">▦</div><div><span>เอกสารทั้งหมด</span><strong>{active.length.toString().padStart(2, "0")} <small>ไฟล์</small></strong></div><span className="stat-note">ในคลังเอกสาร</span></div>
            <div className="stat-card"><div className="stat-icon gold">☆</div><div><span>ปักหมุดไว้</span><strong>{active.filter((item) => item.pinned).length.toString().padStart(2, "0")} <small>ไฟล์</small></strong></div><span className="stat-note">เข้าถึงได้รวดเร็ว</span></div>
            <div className="stat-card"><div className="stat-icon gray">♲</div><div><span>ถังขยะ</span><strong>{trash.length.toString().padStart(2, "0")} <small>ไฟล์</small></strong></div><span className="stat-note">รายการที่ลบชั่วคราว</span></div>
          </div>
          <section className="documents-panel">
            <div className="panel-heading"><div><h2>รายการเอกสาร</h2><p>{documents.loading ? "กำลังโหลดรายการ…" : `แสดง ${visible.length} รายการ`}</p></div><button className="filter-button" onClick={() => void documents.refresh()}>↻ รีเฟรช</button></div>
            <div className="toolbar"><div className="search-box"><span>⌕</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="ค้นหาชื่อเอกสาร..." /></div><div className="toolbar-right"><select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="เรียงลำดับ"><option>ใหม่ล่าสุด</option><option>เก่าสุด</option><option>ชื่อ A–Z</option><option>ขนาดไฟล์</option></select><button className="filter-button" onClick={() => { setKind("ทั้งหมด"); setQuery(""); setSection("ทั้งหมด"); }}>↺ <span>ล้างตัวกรอง</span></button></div></div>
            <div className="filter-row">{filters.map((filter) => <button key={filter} className={kind === filter ? "filter-chip selected" : "filter-chip"} onClick={() => setKind(filter)}>{filter}</button>)}</div>
            <div className="table-wrap"><table><thead><tr><th className="file-col">ชื่อเอกสาร</th><th>ประเภท</th><th>ขนาด</th><th>วันที่เพิ่ม</th><th className="action-col">จัดการ</th></tr></thead><tbody>
              {visible.map((doc) => <tr key={doc.id}>
                <td><button className="file-name" onClick={() => setSelected(doc)}><span className={`file-icon ${kindColor(doc.kind)}`}>{doc.kind === "รูปภาพ" ? "▧" : doc.kind === "Excel" ? "▦" : "▤"}</span><span><strong>{doc.name}</strong><small>แก้ไขล่าสุด {dateLabel(doc.updatedAt)}</small></span></button></td>
                <td><span className={`type-pill ${kindColor(doc.kind)}`}>{doc.kind}</span></td><td className="muted-cell">{doc.id.startsWith("sample-") ? "—" : formatDocumentSize(doc.size)}</td><td className="muted-cell">{dateLabel(doc.createdAt)}</td>
                <td><div className="row-actions">{doc.id.startsWith("sample-") ? <span className="muted-cell">ไฟล์ตัวอย่าง</span> : section === "ถังขยะ" ? <><button title="กู้คืน" disabled={documents.busy} onClick={() => void doAction(() => documents.restore(doc.id), "กู้คืนเอกสารแล้ว")}>↶</button><button title="ลบถาวร" disabled={documents.busy} onClick={() => { if (window.confirm("ลบเอกสารนี้ถาวรใช่หรือไม่?")) void doAction(() => documents.deletePermanently(doc.id), "ลบเอกสารถาวรแล้ว"); }}>×</button></> : <><button className={doc.pinned ? "pinned" : ""} title="ปักหมุด" disabled={documents.busy} onClick={() => void doAction(() => documents.setPinned(doc.id, !doc.pinned), doc.pinned ? "นำหมุดออกแล้ว" : "ปักหมุดแล้ว")}>☆</button><button title="เปลี่ยนชื่อ" onClick={() => { setRenameTarget(doc); setRenameValue(doc.name); }}>✎</button><button title="ย้ายไปถังขยะ" disabled={documents.busy} onClick={() => void doAction(() => documents.moveToTrash(doc.id), "ย้ายไปถังขยะแล้ว")}>♲</button></>}</div></td>
              </tr>)}
            </tbody></table>
              {documents.loading && <div className="empty-state"><strong>กำลังโหลดเอกสาร…</strong></div>}
              {!documents.loading && visible.length === 0 && <div className="empty-state"><div>⌕</div><strong>ยังไม่มีเอกสารในรายการนี้</strong><p>อัปโหลดไฟล์เพื่อเริ่มจัดเก็บเอกสารของคุณ</p></div>}
            </div>
            <div className="table-footer"><span>แสดง {visible.length} จาก {section === "ถังขยะ" ? trash.length : libraryItems.length} รายการ</span><span>ข้อมูลจาก Document API</span></div>
          </section>
          <footer className="page-footer"><span>backupmilky <b>·</b> คลังเอกสารส่วนตัว</span><span>Private Document Archive</span></footer>
        </div>
      </main>
      {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><div className="preview-modal" onClick={(event) => event.stopPropagation()}><div className="modal-head"><div><span className={`file-icon large ${kindColor(selected.kind)}`}>▤</span><div><strong>{selected.name}</strong><small>{selected.kind} · {formatDocumentSize(selected.size)}</small></div></div><button onClick={() => setSelected(null)}>×</button></div><div className="preview-body">{previewError ? <div className="preview-placeholder"><strong>เปิดตัวอย่างไม่ได้</strong><p>{previewError}</p></div> : previewText !== null ? <pre className="text-preview">{previewText}</pre> : previewUrl && selected.kind === "รูปภาพ" ? <img className="document-image-preview" src={previewUrl} alt={selected.name} /> : previewUrl && selected.kind === "PDF" ? <iframe className="document-frame" src={previewUrl} title={selected.name} /> : previewUrl ? <div className="preview-placeholder"><strong>เบราว์เซอร์ยังแสดงตัวอย่างไฟล์ชนิดนี้ไม่ได้</strong><p>คุณยังสามารถดาวน์โหลดไฟล์ต้นฉบับได้จากปุ่มด้านล่าง</p></div> : <div className="preview-placeholder"><strong>กำลังเปิดตัวอย่าง…</strong></div>}</div><div className="modal-foot"><span>เพิ่มเมื่อ {dateLabel(selected.createdAt)}</span><a className="download-button" href={previewUrl || undefined} download={selected.name} aria-disabled={!previewUrl}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v3h16v-3" /></svg> ดาวน์โหลด</a><button className="close-preview-button" onClick={() => setSelected(null)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg> ปิดหน้าต่าง</button></div></div></div>}
      {renameTarget && <div className="modal-backdrop" onClick={() => setRenameTarget(null)}><div className="rename-modal" onClick={(event) => event.stopPropagation()}><h3>เปลี่ยนชื่อเอกสาร</h3><p>ชื่อใหม่จะแสดงในคลังเอกสารของคุณ</p><input autoFocus value={renameValue} onChange={(event) => setRenameValue(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter") void saveRename(); }} /><div><button className="filter-button" onClick={() => setRenameTarget(null)}>ยกเลิก</button><button className="primary-button" onClick={() => void saveRename()} disabled={!renameValue.trim() || documents.busy}>บันทึก</button></div></div></div>}
      {notice && <div className="toast">✓ {notice}</div>}
      <nav className="mobile-bottom">{navItems.slice(0, 3).map((item) => <button key={item.label} className={section === item.label ? "active" : ""} onClick={() => setSection(item.label)}><span>{item.icon}</span>{item.label}</button>)}</nav>
    </div>
  );
}
