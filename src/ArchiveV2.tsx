import { Suspense, lazy, useMemo, useRef, useState } from "react";

const ArchiveAI = lazy(() => import("./ArchiveAI"));
const ArchiveIntelligence = lazy(() => import("./ArchiveIntelligence"));
import { useDocuments } from "./hooks/useDocuments";
import { formatDocumentSize, type DocumentRecord } from "./lib/document-api";
import { Icon, kindIconName } from "./icons";
import PreviewPane, { canPreview, downloadBlob } from "./PreviewPane";
import CardThumb, { isImageDoc } from "./CardThumb";

const KindIcon = ({ kind }: { kind: string }) => <Icon name={kindIconName(kind)} size={14} />;

type View = "all" | "recent" | "starred" | "trash" | "folder" | "assistant" | "intelligence";
type Kind = "PDF" | "Excel" | "Word" | "รูปภาพ" | "อื่นๆ";

const KIND_LABEL: Record<Kind, string> = { PDF: "PDF", Excel: "ตาราง", Word: "เอกสาร", รูปภาพ: "รูปภาพ", อื่นๆ: "อื่นๆ" };
const KINDS: Kind[] = ["PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"];

const dateLabel = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });

export default function ArchiveV2({ apiBase, token, email, onLogout }: { apiBase: string; token: string; email: string; onLogout: () => void }) {
  const docs = useDocuments(apiBase, token);
  const [view, setView] = useState<View>("all");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<"new" | "name" | "size">("new");
  const [mode, setMode] = useState<"list" | "grid">("list");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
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
  const heading = view === "trash" ? "ถังขยะ" : view === "recent" ? "เพิ่มล่าสุด" : view === "starred" ? "ปักหมุด" : view === "folder" ? (docs.folders.find((f) => f.id === folderId)?.name ?? "โฟลเดอร์") : kind ? KIND_LABEL[kind] : "ไฟล์ทั้งหมด";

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
    for (const file of Array.from(files)) await act("อัปโหลดแล้ว " + file.name, () => docs.upload(file));
    if (fileInput.current) fileInput.current.value = "";
  }

  async function newFolder() {
    const name = window.prompt("ชื่อโฟลเดอร์ใหม่");
    if (!name?.trim()) return;
    await act("สร้างโฟลเดอร์แล้ว", () => docs.createFolder({ name: name.trim(), color: "#0f6b6b", icon: "folder" }));
  }

  async function rename(doc: DocumentRecord) {
    const name = window.prompt("ชื่อไฟล์ใหม่", doc.name);
    if (!name?.trim() || name.trim() === doc.name) return;
    await act("เปลี่ยนชื่อแล้ว", () => docs.rename(doc.id, name.trim()));
  }

  const sideEl = (
    <aside className="v2-side" aria-label="เมนู">
        <div className="v2-brand">Backupmilky</div>
        <nav className="v2-nav-group">
          <button className={view === "all" && !kind ? "v2-nav is-active" : "v2-nav"} onClick={() => go("all")}><Icon name="all" size={16} className="v2-navico" /><span className="v2-nav-text">ไฟล์ทั้งหมด</span> <span>{docs.active.length}</span></button>
          <button className={view === "recent" ? "v2-nav is-active" : "v2-nav"} onClick={() => go("recent")}><Icon name="recent" size={16} className="v2-navico" /><span className="v2-nav-text">เพิ่มล่าสุด</span></button>
          <button className={view === "starred" ? "v2-nav is-active" : "v2-nav"} onClick={() => go("starred")}><Icon name="pin" size={16} className="v2-navico" /><span className="v2-nav-text">ปักหมุด</span> <span>{count((d) => d.pinned)}</span></button>
          <button className={view === "trash" ? "v2-nav is-active" : "v2-nav"} onClick={() => go("trash")}><Icon name="trash" size={16} className="v2-navico" /><span className="v2-nav-text">ถังขยะ</span> <span>{docs.trash.length}</span></button>
                  <button className={view === "assistant" ? "v2-nav is-active" : "v2-nav"} onClick={() => go("assistant")}><Icon name="all" size={16} className="v2-navico" /><span className="v2-nav-text">ผู้ช่วย AI</span></button>
          <button className={view === "intelligence" ? "v2-nav is-active" : "v2-nav"} onClick={() => go("intelligence")}><Icon name="recent" size={16} className="v2-navico" /><span className="v2-nav-text">เครื่องมือคลัง</span></button>
        </nav>
        <div className="v2-nav-group">
          <div className="v2-label">ประเภท</div>
          {KINDS.map((k) => (
            <button key={k} className={view === "all" && kind === k ? "v2-nav is-active" : "v2-nav"} onClick={() => go("all", { kind: k })}>
              <i className={"v2-dot k-" + k} /><span className="v2-nav-text">{KIND_LABEL[k]}</span> <span>{count((d) => d.kind === k)}</span>
            </button>
          ))}
        </div>
        <div className="v2-nav-group">
          <div className="v2-label v2-row-between">โฟลเดอร์ <button className="v2-link" onClick={() => void newFolder()}>+ เพิ่ม</button></div>
          {docs.folders.length === 0 && <div className="v2-muted v2-pad">ยังไม่มีโฟลเดอร์</div>}
          {docs.folders.map((f) => (
            <button key={f.id} className={view === "folder" && folderId === f.id ? "v2-nav is-active" : "v2-nav"} onClick={() => go("folder", { folder: f.id })}>
              <Icon name="folder" size={16} className="v2-navico" /><span className="v2-nav-text">{f.name}</span> <span>{f.fileCount}</span>
            </button>
          ))}
        </div>
        <div className="v2-storage">
          <div className="v2-muted">พื้นที่ที่ใช้</div>
          <div className="v2-meter"><span style={{ width: Math.min(100, docs.storageUsage?.freeUsagePercent ?? 0) + "%" }} /></div>
          <div className="v2-muted">{docs.storageUsage ? formatDocumentSize(docs.storageUsage.usedBytes) + " จาก " + formatDocumentSize(docs.storageUsage.freeLimitBytes) : docs.storageError ?? "กำลังโหลด…"}</div>
        </div>
        <div className="v2-side-foot">
          <button className="v2-account" onClick={() => setAccountOpen((o) => !o)}>{email}</button>
          {accountOpen && <button className="v2-nav" onClick={onLogout}><Icon name="logout" size={16} className="v2-navico" /><span className="v2-nav-text">ออกจากระบบ</span></button>}
        </div>
      </aside> 
  );
  if (view === "assistant" || view === "intelligence") {
    return (
      <div className="v2 is-tool">
        {sideEl}
        <main className="v2-main v2-tool">
          <header className="v2-tool-head">
            <span className="v2-tool-kicker">เครื่องมือคลัง</span>
            <h1>{view === "assistant" ? "ผู้ช่วย AI" : "คลังเครื่องมือ"}</h1>
            <p>{view === "assistant" ? "ถาม สกัด เปรียบเทียบ และเชื่อมโยงเอกสารจากคลัง" : "ติดตามกิจกรรม รับไฟล์ และควบคุมลิงก์แชร์ทั้งหมดในที่เดียว"}</p>
          </header>
          <Suspense fallback={<div className="v2-empty"><strong>กำลังเปิดหน้า…</strong></div>}>
            {view === "assistant" ? <ArchiveAI /> : <ArchiveIntelligence />}
          </Suspense>
        </main>
      </div>
    );
  }
  return (
    <div className="v2">
      {sideEl}

      <main className="v2-main">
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
          <button className="v2-btn v2-primary" onClick={() => fileInput.current?.click()} disabled={docs.busy}><Icon name="upload" size={15} />อัปโหลด</button>
          <input ref={fileInput} type="file" multiple hidden onChange={(e) => void onPick(e.target.files)} />
        </header>

        <button className="v2-drop" onClick={() => fileInput.current?.click()} disabled={docs.busy}>
          <strong>{docs.busy ? "กำลังอัปโหลด…" : "ลากไฟล์มาวางหรือกดเพื่อเลือก"}</strong>
          <span>PDF, Excel, Word และรูปภาพ</span>
        </button>

        <div className="v2-head">
          <div>
            <h1>{heading}</h1>
            <p>{docs.loading ? "กำลังโหลด…" : `${list.length} รายการ`}</p>
          </div>
        </div>

        {notice && <div className="v2-notice" role="status" onClick={() => setNotice(null)}>{notice}</div>}
        {docs.error && <div className="v2-alert" role="alert">{docs.error}</div>}

        {list.length === 0 && !docs.loading ? (
          <div className="v2-empty"><strong>{view === "trash" ? "ถังขยะว่างอยู่" : query ? "ไม่พบไฟล์ที่ตรงกับคำค้น" : "ยังไม่มีไฟล์ในมุมมองนี้"}</strong><span>{view === "trash" ? "ไฟล์ที่ย้ายไปถังขยะจะแสดงที่นี่" : "ลากไฟล์มาวาง หรือกดอัปโหลดเพื่อเริ่มต้น"}</span></div>
        ) : mode === "list" ? (
          <div className="v2-list">
            {list.map((d) => (
              <button key={d.id} className={d.id === selectedId ? "v2-row is-selected" : "v2-row"} onClick={() => setSelectedId(d.id)} onDoubleClick={() => view !== "trash" && openDoc(d)}>
                <span className="v2-name">{d.pinned ? "● " : ""}{d.name}</span>
                <span className={"v2-badge k-" + d.kind}><KindIcon kind={d.kind} />{KIND_LABEL[d.kind as Kind] ?? d.kind}</span>
                <span className="v2-muted">{formatDocumentSize(d.size)}</span>
                <span className="v2-muted">{dateLabel(d.updatedAt)}</span>
                {view !== "trash" && canPreview(d.name) && <span role="button" tabIndex={0} className="v2-eye" aria-label={"ดูตัวอย่าง " + d.name} title="ดูตัวอย่าง" onClick={(e) => { e.stopPropagation(); openDoc(d); }} onKeyDown={(e) => { if (e.key === "Enter") { e.stopPropagation(); openDoc(d); } }}><Icon name="eye" size={15} /></span>}
              </button>
            ))}
          </div>
        ) : (
          <div className="v2-grid">
            {list.map((d) => (
              <button key={d.id} className={d.id === selectedId ? "v2-card is-selected" : "v2-card"} onClick={() => setSelectedId(d.id)} onDoubleClick={() => view !== "trash" && openDoc(d)}>
                <span className={"v2-thumb k-" + d.kind}>{isImageDoc(d.name, d.mimeType) ? <CardThumb name={d.name} mimeType={d.mimeType} kind={d.kind} load={() => docs.openContentBlob(d.id)} /> : <KindIcon kind={d.kind} />}</span>
                <span className="v2-name">{d.name}</span>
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
      {previewDoc && (
        <div className="v2-modal" role="dialog" aria-modal="true" aria-label={"ตัวอย่าง " + previewDoc.name} onKeyDown={(e) => { if (e.key === "Escape") setPreviewId(null); }}>
          <div className="v2-modal-scrim" onClick={() => setPreviewId(null)} />
          <section className="v2-modal-card">
            <header className="v2-modal-head">
              <div className="v2-modal-title"><strong>{previewDoc.name}</strong><span className="v2-muted">{formatDocumentSize(previewDoc.size)}</span></div>
              <div className="v2-actions">
                <button className="v2-btn" onClick={() => void downloadDoc(previewDoc)}><Icon name="download" size={15} />ดาวน์โหลด</button>
                <button className="v2-btn" onClick={() => setPreviewId(null)} aria-label="ปิด"><Icon name="close" size={15} />ปิด</button>
              </div>
            </header>
            <div className="v2-modal-body">
              <PreviewPane key={previewDoc.id} doc={previewDoc} api={previewApi} />
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
