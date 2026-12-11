import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY, validateSession } from "./lib/auth-api";
import ArchiveIcon from "./ArchiveIcon";
import * as pdfjs from "pdfjs-dist";
import ExcelPreview from "./ExcelPreview";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import { useBackupmilkyTheme } from "./lib/useBackupmilkyTheme";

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

export default function ArchiveAI() {
  const base = getApiBaseUrl();
  const { darkMode, cycleTheme, themeLabel } = useBackupmilkyTheme();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [docs, setDocs] = useState<Doc[]>([]);
  const [indexedIds, setIndexedIds] = useState<string[]>([]);
  const [tab, setTab] = useState<"assistant" | "extract" | "compare" | "map">("assistant");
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

  const selectDoc = (value:string, onChange:(v:string)=>void, placeholder:string) => <select value={value} onChange={e=>onChange(e.target.value)} style={inputStyle}><option value="">{placeholder}</option>{activeDocs.map(doc=><option key={doc.id} value={doc.id}>{doc.name}</option>)}</select>;

  return <main className="papra-app archive-ai-page" data-theme={darkMode ? "dark" : "light"} style={{minHeight:"100vh",background:"var(--bg)",color:"var(--ink)",padding:"24px clamp(14px,4vw,52px) 64px"}}>
    <div style={{maxWidth:1120,margin:"0 auto"}}>
      <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:16,flexWrap:"wrap",marginBottom:22}}>
        <div><a href="/" style={{color:"inherit",textDecoration:"none",fontSize:13,display:"inline-flex",alignItems:"center",gap:6}}><ArchiveIcon name="arrow-left" size={15} /> กลับคลังเอกสาร</a><h1 style={{fontSize:30,margin:"10px 0 4px"}}>AI ผู้ช่วยเอกสาร</h1><p style={{margin:0,opacity:.68}}>ค้นหา อ่าน สกัด และเชื่อมโยงเอกสารจากคลังส่วนตัว</p></div>
        <div className="archive-ai-header-actions"><button className="papra-icon-button papra-theme-control" type="button" onClick={cycleTheme} aria-label={"ธีมเว็บไซต์: "+themeLabel+" (กดเพื่อเปลี่ยน)"} title={"ธีมเว็บไซต์: "+themeLabel+" · กดเพื่อเปลี่ยน"}>{darkMode ? "☀" : "☾"}</button><button className="papra-button" style={{display:"inline-flex",alignItems:"center",gap:7}} onClick={()=>void refresh()} disabled={busy||indexBusy}><ArchiveIcon name="refresh" size={15} /> รีเฟรช</button></div>
      </header>
      <nav style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:18}}>
        {([["assistant","ผู้ช่วย AI"],["extract","สกัดข้อมูล"],["compare","เปรียบเทียบ"],["map","ความสัมพันธ์"]] as const).map(([id,label])=><button key={id} style={tab===id?primaryStyle:buttonStyle} onClick={()=>setTab(id)}>{label}</button>)}
      </nav>
      {error && <div role="alert" style={{...panel,borderColor:"#e7b5ac",color:"#9b3528",marginBottom:14}}>{error}</div>}
      {tab==="assistant" && <section style={{display:"grid",gap:14}}>
        <article style={panel}>
          <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"center",flexWrap:"wrap"}}><div><h2 style={{margin:"0 0 5px"}}>ถามอะไรก็ได้เกี่ยวกับเอกสาร</h2><p style={{margin:0,opacity:.65,fontSize:13}}>AI จะอ่านเอกสารใหม่อัตโนมัติเมื่อค้นครั้งแรก แล้วค้น D1 พร้อมเปิดไฟล์ตรงตำแหน่งที่พบ</p></div><span style={{fontSize:12,opacity:.7}}>{docs.length} ไฟล์ในคลัง</span></div>
          <form onSubmit={e=>{e.preventDefault();void ask();}} style={{display:"grid",gap:10,marginTop:16}}>
            <textarea value={query} onChange={e=>setQuery(e.target.value)} rows={3} placeholder="เช่น หาบริษัท ABC ที่มียอด 125,000 บาท หรือสรุปยอดใบแจ้งหนี้ทั้งหมดของบริษัทนี้" style={{...inputStyle,resize:"vertical"}}/>
            <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button style={primaryStyle} disabled={busy||!query.trim()}>{busy?"กำลังค้นและอ่านเอกสาร…":"ค้นหาในคลังด้วย AI"}</button><button type="button" style={buttonStyle} disabled={indexBusy||busy} onClick={()=>void indexAll()}>{indexBusy?"กำลังจัดทำดัชนี…":"จัดทำดัชนีเอกสารเพื่อค้นหา"}</button></div>
          </form>
          {indexStatus && <p role="status" style={{fontSize:13,marginBottom:0,opacity:.75}}>{indexStatus}</p>}
        </article>
        {answer && <article style={panel}>
          <h2 style={{marginTop:0}}>คำตอบ</h2><p style={{whiteSpace:"pre-wrap",lineHeight:1.75}}>{answer.answer}</p>
          <div style={{fontSize:12,opacity:.65,marginBottom:12}}>ตรวจสอบ {answer.scanned.length} ไฟล์ · มีดัชนี {answer.indexedDocuments}/{answer.totalDocuments} ไฟล์</div>
          {answer.matches.map((match,index)=>{const doc=docs.find(item=>item.id===match.documentId);return <div key={match.documentId+index} style={{borderTop:"1px solid var(--papra-border,#e7e9e4)",padding:"13px 0",display:"grid",gap:6}}>
            <strong>{doc?.name || match.documentId}</strong>
            <span style={{fontSize:13,opacity:.7}}>{match.page?"หน้า "+match.page:match.location||"ตำแหน่งไม่ระบุ"} · ความมั่นใจ {Math.round(match.confidence*100)}% · {match.verified?"ตรวจข้อความอ้างอิงแล้ว":"AI อ่านจากไฟล์ต้นฉบับ"}</span>
            {match.quote && <blockquote style={{margin:0,padding:"8px 12px",borderLeft:"3px solid #78927B",background:"var(--papra-bg,#f6f6f3)",borderRadius:6,fontSize:13}}>{match.quote}</blockquote>}
            <span style={{fontSize:13}}>{match.reason}</span>
            {doc && <button type="button" style={{...buttonStyle,justifySelf:"start"}} onClick={()=>void openFile(doc.id,match.page,match.location)}><ArchiveIcon name="arrow-up-right" size={15} /> เปิดไฟล์{match.page?" หน้าที่ "+match.page:""}</button>}
          </div>})}
          {!answer.matches.length && <p style={{opacity:.65}}>AI ยังไม่พบตำแหน่งเอกสารที่ยืนยันได้</p>}
        </article>}
      </section>}
      {tab==="extract" && <section style={{display:"grid",gap:14}}>
        <article style={panel}><h2 style={{marginTop:0}}>สกัดข้อมูลสำคัญจากเอกสาร</h2><p style={{opacity:.68}}>ดึงชื่อบริษัท เลขที่เอกสาร วันที่ ยอดก่อนภาษี ภาษี และยอดรวม พร้อมข้อความอ้างอิงเพื่อให้ตรวจสอบได้</p><div style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto",gap:8}}>{selectDoc(selectedExtract,setSelectedExtract,"เลือกเอกสาร")}<button style={primaryStyle} disabled={busy||!selectedExtract} onClick={()=>void extract()}>สกัดข้อมูล</button></div></article>
        {extraction && <article style={panel}><h3 style={{marginTop:0}}>{extraction.documentName}</h3><pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:13,lineHeight:1.6,background:"var(--papra-bg,#f6f6f3)",padding:14,borderRadius:10}}>{JSON.stringify(extraction.extraction,null,2)}</pre></article>}
        {extractions.length>0 && <article style={panel}><h3 style={{marginTop:0}}>ข้อมูลที่เคยสกัดไว้</h3>{extractions.map(item=><div key={item.documentId} style={{padding:"10px 0",borderTop:"1px solid var(--papra-border,#e7e9e4)"}}><strong>{item.documentName}</strong><div style={{fontSize:12,opacity:.65}}>อัปเดต {new Date(item.updatedAt).toLocaleString("th-TH")}</div><button style={{...buttonStyle,marginTop:7}} onClick={()=>{setSelectedExtract(item.documentId);setExtraction(item);}}>ดูข้อมูล</button></div>)}</article>}
      </section>}
      {tab==="compare" && <section style={{display:"grid",gap:14}}>
        <article style={panel}><h2 style={{marginTop:0}}>เปรียบเทียบเอกสาร 2 ฉบับ</h2><p style={{opacity:.68}}>ต้องจัดทำดัชนีข้อความของทั้งสองไฟล์ก่อน ระบบจะหาข้อความที่เพิ่ม ลบ และเปลี่ยนแปลง</p><div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))",gap:10}}>{selectDoc(compareA,setCompareA,"เอกสารฉบับ A")}{selectDoc(compareB,setCompareB,"เอกสารฉบับ B")}</div><button style={{...primaryStyle,marginTop:12}} disabled={busy||!compareA||!compareB||compareA===compareB} onClick={()=>void compare()}>เปรียบเทียบเอกสาร</button></article>
        {comparison && <article style={panel}>
          <h3 style={{marginTop:0}}>ผลการเปรียบเทียบ</h3>
          {typeof comparison.summary === "string" && <p style={{lineHeight:1.7}}>{comparison.summary}</p>}
          {Array.isArray(comparison.changes) ? comparison.changes.map((raw,index) => {
            const change = raw as {section?:string;changeType?:string;before?:string|null;after?:string|null;importance?:string};
            const added = change.changeType === "added";
            const removed = change.changeType === "removed";
            const label = added ? "เพิ่มเข้ามา" : removed ? "ถูกลบ" : change.changeType === "changed" ? "มีการเปลี่ยนแปลง" : "เหมือนเดิม";
            const tone = added ? "#287447" : removed ? "#a33c32" : change.changeType === "changed" ? "#9a681c" : "#647067";
            return <div key={index} style={{borderTop:"1px solid var(--papra-border,#e7e9e4)",padding:"13px 0",display:"grid",gap:8}}>
              <div style={{display:"flex",gap:8,alignItems:"center",flexWrap:"wrap"}}><strong>{change.section || "ส่วนที่เปรียบเทียบ"}</strong><span style={{fontSize:12,fontWeight:700,color:tone,background:tone+"18",padding:"4px 8px",borderRadius:999}}>{label}</span>{change.importance && <small style={{opacity:.6}}>ความสำคัญ: {change.importance}</small>}</div>
              {change.before && <div style={{padding:10,borderRadius:8,background:"#a33c3210",borderLeft:"3px solid #a33c32",fontSize:13,whiteSpace:"pre-wrap"}}><small style={{color:"#a33c32",fontWeight:700}}>เดิม</small><div>{String(change.before)}</div></div>}
              {change.after && <div style={{padding:10,borderRadius:8,background:"#28744710",borderLeft:"3px solid #287447",fontSize:13,whiteSpace:"pre-wrap"}}><small style={{color:"#287447",fontWeight:700}}>ใหม่</small><div>{String(change.after)}</div></div>}
            </div>;
          }) : <pre style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere",fontSize:13}}>{JSON.stringify(comparison,null,2)}</pre>}
          {Array.isArray(comparison.warnings) && comparison.warnings.length > 0 && <div style={{marginTop:12,padding:12,borderRadius:10,background:"var(--papra-bg,#f6f6f3)"}}><strong>ข้อควรตรวจสอบ</strong><ul>{comparison.warnings.map((warning,index)=><li key={index}>{String(warning)}</li>)}</ul></div>}
        </article>}
      </section>}
      {tab==="map" && <section style={{display:"grid",gap:14}}>
        <article style={panel}><h2 style={{marginTop:0}}>เชื่อมโยงเอกสาร</h2><p style={{opacity:.68}}>สร้างความสัมพันธ์ระหว่างเอกสาร เช่น ใบเสนอราคา → ใบแจ้งหนี้ → ใบเสร็จ โดยไม่ย้ายหรือรวมไฟล์ต้นฉบับ</p><div style={{display:"grid",gap:9}}>{selectDoc(sourceId,setSourceId,"เอกสารต้นทาง")}{selectDoc(targetId,setTargetId,"เอกสารปลายทาง")}<select value={relationType} onChange={e=>setRelationType(e.target.value)} style={inputStyle}><option>เกี่ยวข้องกับ</option><option>ใบเสนอราคา → ใบแจ้งหนี้</option><option>ใบแจ้งหนี้ → ใบเสร็จ</option><option>สัญญา → เอกสารแนบ</option><option>ฉบับแก้ไขของ</option><option>หลักฐานการชำระเงินของ</option></select><input value={relationNotes} onChange={e=>setRelationNotes(e.target.value)} placeholder="หมายเหตุ (ไม่บังคับ)" style={inputStyle}/><button style={primaryStyle} disabled={busy||!sourceId||!targetId||sourceId===targetId} onClick={()=>void addRelationship()}>＋ บันทึกความสัมพันธ์</button></div></article>
        <article style={panel}><h3 style={{marginTop:0}}>แผนผังความสัมพันธ์ ({relationships.length})</h3>{relationships.length===0?<p style={{opacity:.65}}>ยังไม่มีการเชื่อมโยงเอกสาร</p>:relationships.map(rel=><div key={rel.id} style={{display:"grid",gridTemplateColumns:"minmax(0,1fr) auto minmax(0,1fr) auto",alignItems:"center",gap:8,padding:"12px 0",borderTop:"1px solid var(--papra-border,#e7e9e4)"}}><span style={{fontSize:13,overflowWrap:"anywhere"}}>{rel.source_name}</span><span style={{fontSize:12,color:"#5b805f"}}>{rel.relationship_type} →</span><span style={{fontSize:13,overflowWrap:"anywhere"}}>{rel.target_name}{rel.notes?" · "+rel.notes:""}</span><button style={buttonStyle} onClick={()=>void removeRelationship(rel.id)} aria-label="ลบความสัมพันธ์">ลบ</button></div>)}</article>
      </section>}
    </div>
    {preview && <div role="dialog" aria-modal="true" onClick={closePreview} style={{position:"fixed",inset:0,zIndex:300,background:"#101510b8",backdropFilter:"blur(7px)",display:"grid",placeItems:"center",padding:12}}>
      <div onClick={e=>e.stopPropagation()} style={{width:"min(1100px,100%)",height:"min(90vh,900px)",background:"var(--papra-card,#fff)",borderRadius:16,display:"flex",flexDirection:"column",overflow:"hidden"}}>
        <header style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,padding:"12px 16px",borderBottom:"1px solid var(--papra-border,#e7e9e4)"}}><div style={{minWidth:0}}><strong style={{display:"block",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{preview.doc.name}</strong><small style={{opacity:.65}}>{preview.page?"ตำแหน่งที่พบ: หน้า "+preview.page:preview.location||"ตัวอย่างเอกสาร"}</small></div><button type="button" style={buttonStyle} onClick={closePreview}>✕ ปิด</button></header>
        <div style={{flex:1,minHeight:0,padding:8}}>{preview.doc.mime_type==="application/pdf"?<iframe title={preview.doc.name} src={preview.url+(preview.page?"#page="+preview.page:"")} style={{width:"100%",height:"100%",border:0}}/>:preview.doc.mime_type?.startsWith("image/")?<img src={preview.url} alt={preview.doc.name} style={{maxWidth:"100%",maxHeight:"100%",display:"block",margin:"auto",objectFit:"contain"}}/>:preview.doc.kind==="Excel"||/\.xlsx$/i.test(preview.doc.name)?<ExcelPreview src={preview.url} file={preview.blob} initialSheetName={preview.location.match(/(?:sheet|แผ่นงาน)\s*[:=]?\s*([^,;|]+)/i)?.[1]?.trim()} initialRowNumber={Number(preview.location.match(/(?:row|แถว)\s*[:=]?\s*(\d+)/i)?.[1] || 0) || undefined}/>:previewText?<pre style={{whiteSpace:"pre-wrap",overflow:"auto",height:"100%",margin:0,padding:16}}>{previewText}</pre>:<div style={{padding:18}}><p>ยังไม่มีตัวแสดงตัวอย่างเฉพาะสำหรับไฟล์นี้</p><a href={preview.url} target="_blank" rel="noreferrer">เปิดไฟล์ในแท็บใหม่</a></div>}</div>
      </div>
    </div>}
  </main>;
}
