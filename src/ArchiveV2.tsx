import { useMemo, useRef, useState } from "react";
import { useDocuments } from "./hooks/useDocuments";
import { formatDocumentSize, type DocumentRecord } from "./lib/document-api";

const KINDS = ["ทั้งหมด", "PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"] as const;
type Kind = (typeof KINDS)[number];

const dateFmt = (iso: string) =>
  new Date(iso).toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" });

export default function ArchiveV2({ apiBase, token }: { apiBase: string; token: string }) {
  const docs = useDocuments(apiBase, token);
  const [kind, setKind] = useState<Kind>("ทั้งหมด");
  const [query, setQuery] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [view, setView] = useState<"list" | "grid">("list");
  const fileInput = useRef<HTMLInputElement>(null);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return docs.active
      .filter((d) => kind === "ทั้งหมด" || d.kind === kind)
      .filter((d) => !q || d.name.toLowerCase().includes(q))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [docs.active, kind, query]);

  const selected: DocumentRecord | undefined = docs.active.find((d) => d.id === selectedId);

  async function openDoc(doc: DocumentRecord) {
    const blob = await docs.openContentBlob(doc.id);
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener");
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  async function onPick(files: FileList | null) {
    if (!files) return;
    for (const file of Array.from(files)) {
      await docs.upload(file);
    }
    if (fileInput.current) fileInput.current.value = "";
  }

  return (
    <div className="v2">
      <header className="v2-top">
        <div className="v2-brand">Backupmilky</div>
        <input
          className="v2-search"
          type="search"
          placeholder="ค้นหาชื่อไฟล์"
          aria-label="ค้นหาไฟล์"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button className="v2-btn v2-primary" type="button" onClick={() => fileInput.current?.click()} disabled={docs.busy}>
          อัปโหลด
        </button>
        <input ref={fileInput} type="file" multiple hidden onChange={(e) => void onPick(e.target.files)} />
      </header>

      <div className="v2-body">
        <nav className="v2-side" aria-label="ประเภทไฟล์">
          {KINDS.map((k) => (
            <button
              key={k}
              type="button"
              className={k === kind ? "v2-nav is-active" : "v2-nav"}
              onClick={() => setKind(k)}
            >
              {k}
            </button>
          ))}
        </nav>

        <main className="v2-main">
          <div className="v2-head">
            <div>
              <h1>{kind}</h1>
              <p>{docs.loading ? "กำลังโหลด…" : `${list.length} รายการ`}</p>
            </div>
            <div className="v2-seg" role="group" aria-label="รูปแบบการแสดงผล">
              <button type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>รายการ</button>
              <button type="button" aria-pressed={view === "grid"} onClick={() => setView("grid")}>การ์ด</button>
            </div>
          </div>

          {docs.error && <div className="v2-alert" role="alert">{docs.error}</div>}

          {list.length === 0 && !docs.loading ? (
            <div className="v2-empty">ยังไม่มีไฟล์ อัปโหลดไฟล์แรกได้จากปุ่มด้านบน</div>
          ) : view === "list" ? (
            <div className="v2-list">
              {list.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={d.id === selectedId ? "v2-row is-selected" : "v2-row"}
                  onClick={() => setSelectedId(d.id)}
                  onDoubleClick={() => void openDoc(d)}
                >
                  <span className="v2-name">{d.name}</span>
                  <span className="v2-muted">{d.kind}</span>
                  <span className="v2-muted">{formatDocumentSize(d.size)}</span>
                  <span className="v2-muted">{dateFmt(d.updatedAt)}</span>
                </button>
              ))}
            </div>
          ) : (
            <div className="v2-grid">
              {list.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className={d.id === selectedId ? "v2-card is-selected" : "v2-card"}
                  onClick={() => setSelectedId(d.id)}
                  onDoubleClick={() => void openDoc(d)}
                >
                  <span className="v2-thumb">{d.kind}</span>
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
              <h2>{selected.name}</h2>
              <dl>
                <dt>ประเภท</dt><dd>{selected.kind}</dd>
                <dt>ขนาด</dt><dd>{formatDocumentSize(selected.size)}</dd>
                <dt>แก้ไขล่าสุด</dt><dd>{dateFmt(selected.updatedAt)}</dd>
              </dl>
              <div className="v2-actions">
                <button className="v2-btn v2-primary" type="button" onClick={() => void openDoc(selected)}>เปิดดู</button>
                <button className="v2-btn" type="button" onClick={() => void docs.setPinned(selected.id, !selected.pinned)}>
                  {selected.pinned ? "เลิกปักหมุด" : "ปักหมุด"}
                </button>
                <button className="v2-btn" type="button" onClick={() => void docs.moveToTrash(selected.id).then(() => setSelectedId(null))}>
                  ลบ
                </button>
              </div>
            </>
          ) : (
            <p className="v2-muted">เลือกไฟล์เพื่อดูรายละเอียด</p>
          )}
        </aside>
      </div>
    </div>
  );
}
