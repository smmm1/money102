import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY, validateSession } from "./lib/auth-api";
import { Icon as ArchiveIcon } from "./icons";
import * as pdfjs from "pdfjs-dist";
import ExcelPreview from "./ExcelPreview";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useBackupmilkyTheme } from "./lib/useBackupmilkyTheme";
import { buildZip } from "./lib/zip-store";
import { formatDocumentSize } from "./lib/document-api";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type Doc = { id: string; name: string; kind: string; mime_type?: string; size_bytes: number; updated_at?: string };
type Match = { documentId: string; page: number | null; location: string; quote: string; reason: string; confidence: number; verified: boolean };
type Relationship = { id: string; source_document_id: string; target_document_id: string; relationship_type: string; notes: string; source_name: string; target_name: string };
type Extraction = { documentId: string; documentName: string; extraction: Record<string, unknown>; updatedAt: string };
type AssistantResult = { answer: string; matches: Match[]; scanned: Array<{id:string;name:string;indexed:boolean;size:number}>; notFound: boolean; indexedDocuments: number; totalDocuments: number };

const panel: React.CSSProperties = { background: "var(--papra-card,#fff)", border: "1px solid var(--papra-border,#e7e9e4)", borderRadius: 16, padding: 20 };
const inputStyle: React.CSSProperties = { width: "100%", minWidth: 0, padding: "12px 13px", border: "1px solid var(--papra-border,#dfe3dc)", borderRadius: 10, background: "var(--papra-input,#fff)", color: "inherit", font: "inherit" };
const buttonStyle: React.CSSProperties = { border: "1px solid var(--papra-border,#dfe3dc)", borderRadius: 10, padding: "10px 14px", background: "var(--papra-card,#fff)", color: "inherit", fontWeight: 600, cursor: "pointer" };
const primaryStyle: React.CSSProperties = { ...buttonStyle, background: "var(--accent)", color: "var(--accent-ink)", borderColor: "var(--accent)" };

async function extractBrowserText(file: Blob, name: string): Promise<string> {
  const ext = name.split(".").pop()?.toLowerCase() || "";
  if (["csv", "tsv"].includes(ext)) return (await file.text()).split(/\r?\n/).map((line,index) => line.trim() ? "[แถว " + (index + 1) + "] " + line : "").join("\n").slice(0, 500000);
  if (["txt", "md", "markdown", "json", "log", "yaml", "yml", "xml"].includes(ext)) return (await file.text()).slice(0, 500000);
  const bytes = await file.arrayBuffer();
  if (ext === "pdf") {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(bytes), isEvalSupported: false }).promise;
    const pages: string[] = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      const line = content.items.map(item => "str" in item ? item.str : "").join(" ").replace(/\s+/g, " ").trim();
      if (line) pages.push("[หน้า " + pageNo + "]\n" + line);
      if (pages.join("\n").length > 480000) break;
    }
    await pdf.destroy();
    return pages.join("\n\n").slice(0, 500000);
  }
  if (ext === "docx") {
    const { default: mammoth } = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: bytes });
    return result.value.split(/\n+/).map((paragraph,index) => paragraph.trim() ? "[ย่อหน้า " + (index + 1) + "] " + paragraph.trim() : "").filter(Boolean).join("\n").slice(0, 500000);
  }
  if (ext === "xlsx") {
    const { default: ExcelJS } = await import("exceljs-hardened");
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    const lines: string[] = [];
    workbook.eachSheet(sheet => {
      lines.push("[Sheet: " + sheet.name + "]");
      sheet.eachRow((row, rowNumber) => {
        const values = row.values as unknown[];
        const cells = values.slice(1).map(value => {
          if (value === null || value === undefined) return "";
          if (typeof value === "object" && "text" in value) return String((value as {text:unknown}).text);
          if (typeof value === "object" && "result" in value) return String((value as {result:unknown}).result);
          return String(value);
        });
        if (cells.some(Boolean)) lines.push("Row " + rowNumber + ": " + cells.join(" | "));
      });
    });
    return lines.join("\n").slice(0, 500000);
  }
  throw new Error("ยังไม่รองรับการจัดทำดัชนีไฟล์ ." + ext + " (รูปภาพจะให้ AI อ่านจากต้นฉบับโดยตรง)");
}

export type AiToolTab = "assistant" | "extract" | "compare" | "map" | "download";

export default function ArchiveAI({ tab: controlledTab, onTab }: { tab?: AiToolTab; onTab?: (tab: AiToolTab) => void } = {}) {
  const base = getApiBaseUrl();
  const { darkMode, cycleTheme, themeLabel } = useBackupmilkyTheme();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [docs, setDocs] = useState<Doc[]>([]);
  const [indexedIds, setIndexedIds] = useState<string[]>([]);
  const [localTab, setLocalTab] = useState<AiToolTab>("assistant");
  const tab = controlledTab ?? localTab;
  const setTab = (next: AiToolTab) => { setLocalTab(next); onTab?.(next); };
  const [dlSelected, setDlSelected] = useState<string[]>([]);
  const [dlBusy, setDlBusy] = useState(false);
  const [dlProgress, setDlProgress] = useState("");
  const [query, setQuery] = useState("");
  const [answer, setAnswer] = useState<AssistantResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [indexBusy, setIndexBusy] = useState(false);
  const [indexStatus, setIndexStatus] = useState("");
  const [error, setError] = useState("");
  const [selectedExtract, setSelectedExtract] = useState("");
  const [extraction, setExtraction] = useState<Extraction | null>(null);
  const [extractions, setExtractions] = useState<Extraction[]>([]);
  const [compareA, setCompareA] = useState("");
  const [compareB, setCompareB] = useState("");
  const [comparison, setComparison] = useState<Record<string, unknown> | null>(null);
  const [relationships, setRelationships] = useState<Relationship[]>([]);
  const [sourceId, setSourceId] = useState("");
  const [targetId, setTargetId] = useState("");
  const [relationType, setRelationType] = useState("เกี่ยวข้องกับ");
  const [relationNotes, setRelationNotes] = useState("");
  const [preview, setPreview] = useState<{doc:Doc;url:string;blob:Blob;page:number|null;location:string}|null>(null);
  const [previewText, setPreviewText] = useState("");

  const request = useCallback(async <T,>(path:string, init:RequestInit = {}):Promise<T> => {
    const response = await fetch(base + path, { ...init, headers: { Authorization: "Bearer " + token, ...(init.body ? { "Content-Type": "application/json" } : {}), ...(init.headers || {}) }, cache: "no-store" });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || "คำขอไม่สำเร็จ (" + response.status + ")");
    return payload as T;
  }, [base, token]);

  const refresh = useCallback(async () => {
    if (!base || !token) throw new Error("ไม่พบการตั้งค่า API หรือเซสชันเข้าสู่ระบบ กรุณากลับไปคลังเอกสารและเข้าสู่ระบบใหม่");
    await validateSession();
    const data = await request<{documents:Array<{id:string;name:string;kind:string;mimeType?:string;size:number;updatedAt?:string}>}>("/api/documents?limit=500");
    setDocs((data.documents || []).map(d => ({ id:d.id,name:d.name,kind:d.kind,mime_type:d.mimeType,size_bytes:d.size,updated_at:d.updatedAt })));
    const [extracted, graph, indexStatus] = await Promise.all([
      request<{extractions:Extraction[]}>("/api/archive/ai/extractions").catch(() => ({extractions:[]})),
      request<{relationships:Relationship[]}>("/api/archive/ai/relationships").catch(() => ({relationships:[]})),
      request<{indexedIds:string[]}>("/api/archive/ai/status").catch(() => ({indexedIds:[]})),
    ]);
    setExtractions(extracted.extractions || []);
    setRelationships(graph.relationships || []);
    setIndexedIds(indexStatus.indexedIds || []);
  }, [base, token, request]);

  useEffect(() => { void refresh().catch(e => { setError(e instanceof Error ? e.message : "โหลดข้อมูลไม่สำเร็จ"); }); }, [refresh]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);

  const activeDocs = useMemo(() => docs, [docs]);
  const openFile = async (docId:string, page:number|null = null, location = "") => {
    const doc = docs.find(item => item.id === docId);
    if (!doc) return;
    setBusy(true); setError("");
    try {
      const response = await fetch(base + "/api/documents/" + encodeURIComponent(doc.id) + "/content", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
      if (!response.ok) throw new Error("เปิดไฟล์ไม่สำเร็จ (" + response.status + ")");
      const source = await response.blob();
      const typedBlob = new Blob([source], { type: doc.mime_type || source.type || "application/octet-stream" });
      const url = URL.createObjectURL(typedBlob);
      let text = "";
      const ext = doc.name.split(".").pop()?.toLowerCase() || "";
      if (["csv","tsv"].includes(ext)) text = (await typedBlob.text()).split(/\r?\n/).map((line,index) => line.trim() ? "[แถว " + (index + 1) + "] " + line : "").join("\n").slice(0, 500000);
      else if (["txt","md","markdown","json","log"].includes(ext)) text = (await typedBlob.text()).slice(0, 500000);
      else if (ext === "docx") {
        const { default: mammoth } = await import("mammoth");
        text = (await mammoth.extractRawText({ arrayBuffer: await typedBlob.arrayBuffer() })).value.split(/\n+/).map((paragraph,index) => paragraph.trim() ? "[ย่อหน้า " + (index + 1) + "] " + paragraph.trim() : "").filter(Boolean).join("\n").slice(0, 500000);
      }
      setPreviewText(text);
      setPreview(old => { if (old) URL.revokeObjectURL(old.url); return { doc, url, blob: typedBlob, page, location }; });
    } catch(e) { setError(e instanceof Error ? e.message : "เปิดไฟล์ไม่สำเร็จ"); }
    finally { setBusy(false); }
  };
  const closePreview = () => setPreview(old => { if (old) URL.revokeObjectURL(old.url); return null; });

  const indexDocument = async (doc: Doc) => {
    const response = await fetch(base + "/api/documents/" + encodeURIComponent(doc.id) + "/content", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
    if (!response.ok) throw new Error("อ่านไฟล์ " + doc.name + " ไม่ได้ (" + response.status + ")");
    const blob = await response.blob();
    const text = await extractBrowserText(blob, doc.name);
    if (!text.trim()) throw new Error("ไม่พบข้อความใน " + doc.name + " (อาจเป็นไฟล์สแกนที่ต้องใช้ OCR)");
    await request("/api/archive/index/" + encodeURIComponent(doc.id), { method: "POST", body: JSON.stringify({ text }) });
    return text;
  };

  const indexAll = async () => {
    setIndexBusy(true); setIndexStatus("กำลังเตรียมอ่านเอกสาร…"); setError("");
    let done = 0, skipped = 0, failed = 0;
    try {
      for (const doc of docs) {
        if (indexedIds.includes(doc.id)) continue;
        const ext = doc.name.split(".").pop()?.toLowerCase() || "";
        if (["jpg","jpeg","png","webp","heic","gif","mp4","mov","zip","xls","pptx"].includes(ext)) { skipped++; continue; }
        try {
          await indexDocument(doc);
          done++;
          setIndexStatus("จัดทำดัชนีแล้ว " + done + " ไฟล์ · ข้าม " + skipped + " · ไม่สำเร็จ " + failed);
        } catch (error) {
          if (error instanceof Error && error.message.includes("ไม่พบข้อความ")) skipped++;
          else failed++;
        }
      }
      await refresh();
      setIndexStatus("เสร็จแล้ว: จัดทำดัชนี " + done + " ไฟล์ · ข้าม " + skipped + " · ไม่สำเร็จ " + failed + " ไฟล์");
    } finally { setIndexBusy(false); }
  };

  const ask = async () => {
    if (!query.trim()) return;
    setBusy(true); setError(""); setAnswer(null);
    try {
      const supportedExtensions = new Set(["pdf","docx","xlsx","csv","tsv","txt","md","markdown","json","log","yaml","yml","xml"]);
      const pending = docs.filter(doc => !indexedIds.includes(doc.id) && supportedExtensions.has(doc.name.split(".").pop()?.toLowerCase() || ""));
      if (pending.length) {
        setIndexStatus("กำลังอ่านเอกสารใหม่ " + pending.length + " ไฟล์ก่อนค้นหา…");
        await indexAll();
      }
      const result = await request<AssistantResult>("/api/archive/ai/assistant", { method:"POST", body:JSON.stringify({query}) });
      setAnswer(result);
    } catch(e) { setError(e instanceof Error ? e.message : "ค้นหาด้วย AI ไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const extract = async () => {
    if (!selectedExtract) return;
    setBusy(true); setError(""); setExtraction(null);
    try {
      let result: Extraction;
      try {
        result = await request<Extraction>("/api/archive/ai/extract", { method:"POST", body:JSON.stringify({documentId:selectedExtract}) });
      } catch (firstError) {
        const message = firstError instanceof Error ? firstError.message : "";
        if (!message.includes("ต้องจัดทำดัชนี")) throw firstError;
        const doc = docs.find(item => item.id === selectedExtract);
        if (!doc) throw firstError;
        setIndexStatus("กำลังเตรียมอ่านข้อความจาก " + doc.name + "…");
        await indexDocument(doc);
        result = await request<Extraction>("/api/archive/ai/extract", { method:"POST", body:JSON.stringify({documentId:selectedExtract}) });
      }
      setExtraction(result); setIndexStatus(""); await refresh();
    } catch(e) { setError(e instanceof Error ? e.message : "สกัดข้อมูลไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const compare = async () => {
    setBusy(true); setError(""); setComparison(null);
    try {
      const pair = [docs.find(doc => doc.id === compareA), docs.find(doc => doc.id === compareB)].filter((doc): doc is Doc => Boolean(doc));
      if (pair.length !== 2) throw new Error("กรุณาเลือกเอกสารสองฉบับ");
      setIndexStatus("กำลังเตรียมเอกสารสำหรับเปรียบเทียบ…");
      await Promise.all(pair.map(indexDocument));
      const result = await request<{comparison:Record<string,unknown>}>("/api/archive/ai/compare", { method:"POST", body:JSON.stringify({documentIds:[compareA,compareB]}) });
      setComparison(result.comparison); setIndexStatus("");
    } catch(e) { setError(e instanceof Error ? e.message : "เปรียบเทียบไม่สำเร็จ"); setIndexStatus(""); }
    finally { setBusy(false); }
  };

  const addRelationship = async () => {
    setBusy(true); setError("");
    try {
      await request("/api/archive/ai/relationships", { method:"POST", body:JSON.stringify({sourceDocumentId:sourceId,targetDocumentId:targetId,relationshipType:relationType,notes:relationNotes}) });
      setRelationNotes(""); await refresh();
    } catch(e) { setError(e instanceof Error ? e.message : "บันทึกความสัมพันธ์ไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const removeRelationship = async (id:string) => {
    if (!window.confirm("ลบเส้นความสัมพันธ์นี้หรือไม่?")) return;
    setBusy(true);
    try { await request("/api/archive/ai/relationships/" + encodeURIComponent(id), {method:"DELETE"}); await refresh(); }
    catch(e) { setError(e instanceof Error ? e.message : "ลบความสัมพันธ์ไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const selectDoc = (value:string, onChange:(v:string)=>void, placeholder:string) => <select value={value} onChange={e=>onChange(e.target.value)}><option value="">{placeholder}</option>{activeDocs.map(doc=><option key={doc.id} value={doc.id}>{doc.name}</option>)}</select>;

  const tabs: Array<[typeof tab, string]> = [["assistant","ถามเอกสาร"],["download","ดาวน์โหลด"],["extract","สกัดข้อมูล"],["compare","เปรียบเทียบ"],["map","เชื่อมโยง"]];
  const pickedName = (id: string) => docs.find(d => d.id === id)?.name || "";
  const selectedDocs = docs.filter(d => dlSelected.includes(d.id));
  const selectedBytes = selectedDocs.reduce((sum, d) => sum + (d.size_bytes || 0), 0);
  const toggleDl = (id: string) => setDlSelected(cur => cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
  const downloadSelected = async () => {
    if (!selectedDocs.length) return;
    setDlBusy(true); setError("");
    try {
      const seen = new Map<string, number>();
      const entries: { name: string; data: Uint8Array }[] = [];
      for (let i = 0; i < selectedDocs.length; i++) {
        const doc = selectedDocs[i];
        setDlProgress("กำลังเตรียมไฟล์ " + (i + 1) + "/" + selectedDocs.length);
        const response = await fetch(base + "/api/documents/" + encodeURIComponent(doc.id) + "/content", { headers: { Authorization: "Bearer " + token }, cache: "no-store" });
        if (!response.ok) throw new Error("โหลด " + doc.name + " ไม่สำเร็จ (" + response.status + ")");
        const data = new Uint8Array(await response.arrayBuffer());
        let name = doc.name.replace(/[\\/:*?"<>|]/g, "_") || "file";
        const n = seen.get(name) ?? 0;
        seen.set(name, n + 1);
        if (n) {
          const dot = name.lastIndexOf(".");
          name = dot > 0 ? name.slice(0, dot) + " (" + (n + 1) + ")" + name.slice(dot) : name + " (" + (n + 1) + ")";
        }
        entries.push({ name, data });
      }
      setDlProgress("กำลังรวมเป็นไฟล์ ZIP");
      const url = URL.createObjectURL(buildZip(entries));
      const link = document.createElement("a");
      link.href = url;
      link.download = "backupmilky-" + new Date().toISOString().slice(0, 10) + ".zip";
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ดาวน์โหลดไม่สำเร็จ");
    } finally {
      setDlBusy(false);
      setDlProgress("");
    }
  };
  const body = (
    <div className="ai2-wrap ai2-intel ai2-assistant" data-theme={darkMode ? "dark" : "light"}>
      <header className="ai2-top">
        <div className="ai2-title">
          <a className="ai2-back" href="/" aria-label="กลับคลังเอกสาร"><ArchiveIcon name="arrow-left" size={15} /> คลังเอกสาร</a>
        </div>
        <div className="ai2-actions">
          <span className="ai2-kpi-inline">{docs.length.toLocaleString("th-TH")} ไฟล์</span>
          <button type="button" className="ai2-btn" onClick={()=>void refresh()} disabled={busy||indexBusy}>รีเฟรช</button>
          <button type="button" className="ai2-btn ai2-icon" onClick={cycleTheme} aria-label={"ธีม: "+themeLabel} title={"ธีม: "+themeLabel}>{darkMode ? "☀" : "☾"}</button>
        </div>
      </header>

      <div className="ai2-tabs" role="tablist">
        {tabs.map(([id,label]) => <button key={id} type="button" role="tab" aria-selected={tab===id} className={"ai2-tab"+(tab===id?" is-active":"")} onClick={()=>setTab(id)}>{label}</button>)}
      </div>

      {error && <div role="alert" className="ai2-alert">{error}</div>}

      {tab==="download" && <section className="ai2-stack">
        <div className="ai2-card">
          <h2>ดาวน์โหลดไฟล์</h2>
          <p className="ai2-muted">เลือกไฟล์ที่ต้องการ แล้วโหลดรวมเป็นไฟล์ ZIP เดียว (แสดงสูงสุด 500 ไฟล์ล่าสุด)</p>
          <div className="ai2-row">
            <button type="button" className="ai2-btn" onClick={()=>setDlSelected(docs.map(d=>d.id))} disabled={dlBusy||!docs.length}>เลือกทั้งหมด</button>
            <button type="button" className="ai2-btn" onClick={()=>setDlSelected([])} disabled={dlBusy||!dlSelected.length}>ยกเลิกการเลือก</button>
          </div>
        </div>
        <div className="ai2-card">
          {docs.length ? <ul className="ai2-list">{docs.map(d=><li key={d.id} className="ai2-item">
            <label className="ai2-row">
              <input type="checkbox" className="ai2-check" checked={dlSelected.includes(d.id)} onChange={()=>toggleDl(d.id)} />
              <span>{d.name}</span>
              <span className="ai2-muted">{d.kind} · {formatDocumentSize(d.size_bytes)}</span>
            </label>
          </li>)}</ul> : <p className="ai2-muted">ยังไม่มีไฟล์ในคลัง</p>}
        </div>
        <div className="ai2-card ai2-foot">
          <span>เลือก {selectedDocs.length.toLocaleString("th-TH")} ไฟล์ · {formatDocumentSize(selectedBytes)}</span>
          <button type="button" className="ai2-primary" onClick={()=>void downloadSelected()} disabled={dlBusy||!selectedDocs.length}>{dlBusy ? dlProgress : "ดาวน์โหลด ZIP"}</button>
        </div>
      </section>}

      {tab==="assistant" && <section className="ai2-stack">
        <div className="ai2-card">
          <h2>ถามอะไรก็ได้เกี่ยวกับเอกสาร</h2>
          <p className="ai2-muted">ระบบจะอ่านไฟล์ให้อัตโนมัติเมื่อค้นครั้งแรก แล้วพาไปยังตำแหน่งที่พบ</p>
          <form className="ai2-form" onSubmit={e=>{e.preventDefault();void ask();}}>
            <textarea value={query} onChange={e=>setQuery(e.target.value)} rows={3} placeholder="เช่น หาบริษัท ABC ที่มียอด 125,000 บาท" />
            <div className="ai2-row">
              <button className="ai2-primary" disabled={busy||!query.trim()}>{busy?"กำลังค้นหา…":"ค้นหาด้วย AI"}</button>
              <button type="button" className="ai2-btn" disabled={indexBusy||busy} onClick={()=>void indexAll()}>{indexBusy?"กำลังจัดทำดัชนี…":"จัดทำดัชนีเอกสาร"}</button>
            </div>
          </form>
          {indexStatus && <p role="status" className="ai2-muted">{indexStatus}</p>}
        </div>
        {answer && <div className="ai2-card">
          <h2>คำตอบ</h2>
          <p className="ai2-answer">{answer.answer}</p>
          <p className="ai2-muted">ตรวจสอบ {answer.scanned.length} ไฟล์ · จัดทำดัชนีแล้ว {answer.indexedDocuments}/{answer.totalDocuments} ไฟล์</p>
          {answer.matches.length ? <ul className="ai2-list">{answer.matches.map((match,index)=>{const doc=docs.find(item=>item.id===match.documentId);return <li key={match.documentId+index} className="ai2-item">
            <div className="ai2-item-head"><strong>{doc?.name || match.documentId}</strong><span className="ai2-chip">{Math.round(match.confidence*100)}%</span></div>
            <span className="ai2-muted">{match.page?"หน้า "+match.page:match.location||"ตำแหน่งไม่ระบุ"} · {match.verified?"ตรวจข้อความอ้างอิงแล้ว":"อ่านจากไฟล์ต้นฉบับ"}</span>
            {match.quote && <blockquote className="ai2-quote">{match.quote}</blockquote>}
            {match.reason && <span className="ai2-muted">{match.reason}</span>}
            {doc && <button type="button" className="ai2-btn ai2-start" onClick={()=>void openFile(doc.id,match.page,match.location)}>เปิดไฟล์{match.page?" หน้า "+match.page:""}</button>}
          </li>})}</ul> : <p className="ai2-muted">ยังไม่พบตำแหน่งที่ยืนยันได้</p>}
        </div>}
      </section>}

      {tab==="extract" && <section className="ai2-stack">
        <div className="ai2-card">
          <h2>สกัดข้อมูลสำคัญ</h2>
          <p className="ai2-muted">ดึงชื่อบริษัท เลขที่เอกสาร วันที่ ยอดก่อนภาษี ภาษี และยอดรวม พร้อมข้อความอ้างอิง</p>
          <div className="ai2-row">{selectDoc(selectedExtract,setSelectedExtract,"เลือกเอกสาร")}<button className="ai2-primary" disabled={busy||!selectedExtract} onClick={()=>void extract()}>{busy?"กำลังสกัด…":"สกัดข้อมูล"}</button></div>
        </div>
        {extraction && <div className="ai2-card"><h3>{extraction.documentName}</h3><pre className="ai2-pre">{JSON.stringify(extraction.extraction,null,2)}</pre></div>}
        {extractions.length>0 && <div className="ai2-card"><h3>ข้อมูลที่เคยสกัดไว้</h3><ul className="ai2-list">{extractions.map(item=><li key={item.documentId} className="ai2-item"><strong>{item.documentName}</strong><span className="ai2-muted">อัปเดต {new Date(item.updatedAt).toLocaleString("th-TH")}</span><button type="button" className="ai2-btn ai2-start" onClick={()=>{setSelectedExtract(item.documentId);setExtraction(item);}}>ดูข้อมูล</button></li>)}</ul></div>}
      </section>}

      {tab==="compare" && <section className="ai2-stack">
        <div className="ai2-card">
          <h2>เปรียบเทียบเอกสาร 2 ฉบับ</h2>
          <p className="ai2-muted">ระบบจะหาข้อความที่เพิ่ม ลบ และเปลี่ยนแปลง</p>
          <div className="ai2-grid2">{selectDoc(compareA,setCompareA,"เอกสารฉบับ A")}{selectDoc(compareB,setCompareB,"เอกสารฉบับ B")}</div>
          <div className="ai2-row"><button className="ai2-primary" disabled={busy||!compareA||!compareB||compareA===compareB} onClick={()=>void compare()}>{busy?"กำลังเปรียบเทียบ…":"เปรียบเทียบ"}</button></div>
        </div>
        {comparison && <div className="ai2-card">
          <h3>ผลการเปรียบเทียบ{pickedName(compareA) && pickedName(compareB) ? " · " + pickedName(compareA) + " / " + pickedName(compareB) : ""}</h3>
          {typeof comparison.summary === "string" && <p className="ai2-answer">{comparison.summary}</p>}
          {Array.isArray(comparison.changes) ? <ul className="ai2-list">{comparison.changes.map((raw,index) => {
            const change = raw as {section?:string;changeType?:string;before?:string|null;after?:string|null;importance?:string};
            const label = change.changeType === "added" ? "เพิ่มเข้ามา" : change.changeType === "removed" ? "ถูกลบ" : change.changeType === "changed" ? "เปลี่ยนแปลง" : "เหมือนเดิม";
            return <li key={index} className={"ai2-item ai2-change-"+(change.changeType||"same")}>
              <div className="ai2-item-head"><strong>{change.section || "ส่วนที่เปรียบเทียบ"}</strong><span className="ai2-chip">{label}</span></div>
              {change.importance && <span className="ai2-muted">ความสำคัญ: {change.importance}</span>}
              {change.before && <div className="ai2-diff ai2-diff-before"><small>เดิม</small><div>{String(change.before)}</div></div>}
              {change.after && <div className="ai2-diff ai2-diff-after"><small>ใหม่</small><div>{String(change.after)}</div></div>}
            </li>;
          })}</ul> : <pre className="ai2-pre">{JSON.stringify(comparison,null,2)}</pre>}
          {Array.isArray(comparison.warnings) && comparison.warnings.length > 0 && <div className="ai2-warn"><strong>ควรตรวจสอบ</strong><ul>{comparison.warnings.map((warning,index)=><li key={index}>{String(warning)}</li>)}</ul></div>}
        </div>}
      </section>}

      {tab==="map" && <section className="ai2-stack">
        <div className="ai2-card">
          <h2>เชื่อมโยงเอกสาร</h2>
          <p className="ai2-muted">เช่น ใบเสนอราคา → ใบแจ้งหนี้ → ใบเสร็จ โดยไม่ย้ายหรือรวมไฟล์ต้นฉบับ</p>
          <div className="ai2-grid2">{selectDoc(sourceId,setSourceId,"เอกสารต้นทาง")}{selectDoc(targetId,setTargetId,"เอกสารปลายทาง")}</div>
          <div className="ai2-grid2">
            <select value={relationType} onChange={e=>setRelationType(e.target.value)}><option>เกี่ยวข้องกับ</option><option>ใบเสนอราคา → ใบแจ้งหนี้</option><option>ใบแจ้งหนี้ → ใบเสร็จ</option><option>สัญญา → เอกสารแนบ</option><option>ฉบับแก้ไขของ</option><option>หลักฐานการชำระเงินของ</option></select>
            <input value={relationNotes} onChange={e=>setRelationNotes(e.target.value)} placeholder="หมายเหตุ (ไม่บังคับ)" />
          </div>
          <div className="ai2-row"><button className="ai2-primary" disabled={busy||!sourceId||!targetId||sourceId===targetId} onClick={()=>void addRelationship()}>บันทึกความสัมพันธ์</button></div>
        </div>
        <div className="ai2-card">
          <h3>ความสัมพันธ์ที่บันทึกไว้ ({relationships.length})</h3>
          {relationships.length===0 ? <p className="ai2-muted">ยังไม่มีการเชื่อมโยง</p> : <ul className="ai2-list">{relationships.map(rel=><li key={rel.id} className="ai2-item ai2-rel">
            <span>{rel.source_name}</span><span className="ai2-arrow">{rel.relationship_type} →</span><span>{rel.target_name}{rel.notes?" · "+rel.notes:""}</span>
            <button type="button" className="ai2-btn" onClick={()=>void removeRelationship(rel.id)} aria-label="ลบความสัมพันธ์">ลบ</button>
          </li>)}</ul>}
        </div>
      </section>}
    </div>
  );

  return <div className="ai2-page" data-theme={darkMode ? "dark" : "light"}>
    {body}
    {preview && <div role="dialog" aria-modal="true" className="ai2-modal-backdrop" onClick={closePreview}>
      <div className="ai2-modal" onClick={e=>e.stopPropagation()}>
        <header className="ai2-modal-head"><div style={{minWidth:0}}><strong style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{preview.doc.name}</strong><small style={{opacity:.65}}>{preview.page?"ตำแหน่งที่พบ: หน้า "+preview.page:preview.location||"ตัวอย่างเอกสาร"}</small></div><button type="button" className="ai2-btn" onClick={closePreview}>✕ ปิด</button></header>
        <div style={{flex:1,minHeight:0,padding:8}}>{preview.doc.mime_type==="application/pdf"?<iframe title={preview.doc.name} src={preview.url+(preview.page?"#page="+preview.page:"")} style={{width:"100%",height:"100%",border:0}}/>:preview.doc.mime_type?.startsWith("image/")?<img src={preview.url} alt={preview.doc.name} style={{maxWidth:"100%",maxHeight:"100%",display:"block",margin:"auto",objectFit:"contain"}}/>:preview.doc.kind==="Excel"||/\.xlsx$/i.test(preview.doc.name)?<ExcelPreview src={preview.url} file={preview.blob} initialSheetName={preview.location.match(/(?:sheet|แผ่นงาน)\s*[:=]?\s*([^,;|]+)/i)?.[1]?.trim()} initialRowNumber={Number(preview.location.match(/(?:row|แถว)\s*[:=]?\s*(\d+)/i)?.[1] || 0) || undefined}/>:previewText?<pre style={{whiteSpace:"pre-wrap",overflow:"auto",height:"100%",margin:0,padding:16}}>{previewText}</pre>:<div style={{padding:18}}><p>ยังไม่มีตัวแสดงตัวอย่างเฉพาะสำหรับไฟล์นี้</p><a href={preview.url} target="_blank" rel="noreferrer">เปิดไฟล์ในแท็บใหม่</a></div>}</div>
      </div>
    </div>}
  </div>;
}
