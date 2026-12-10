import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY } from "./lib/auth-api";

type StorageOverview = {
  measuredAt: string;
  storage: {
    bucketName: string; usedBytes: number; fileVersions: number; versionRecords: number;
    uniqueFileNames: number; hiddenMarkers: number; actionCounts: Record<string, number>;
    freeLimitBytes: number; freeRemainingBytes: number; freeUsagePercent: number;
    overFreeBytes: number;
  } | null;
  storageError?: string | null;
  database: {
    totals: { total: number; active: number; trashed: number; active_bytes: number; trash_bytes: number; all_bytes: number; average_bytes: number; largest_bytes: number };
    kinds: Array<{ kind: string; files: number; bytes: number }>;
    extensions: Array<{ extension: string; files: number; bytes: number; trashed: number }>;
    folders: Array<{ id: string; name: string; files: number; bytes: number }>;
    largest: Array<AdminDocument>;
    duplicates: Array<{ sha256: string; copies: number; bytes: number; names: string }>;
    deleteQueue: { pending: number; attempts: number; oldest_created_at?: string | null; last_error?: string | null };
  } | null;
  databaseError?: string | null;
};
type AdminDocument = {
  id: string; owner_id: string; name: string; original_name?: string; kind: string; mime_type: string;
  size_bytes: number; storage_key: string; sha256: string; created_at: string; updated_at: string;
  deleted_at: string | null; purge_at: string | null; folder_name?: string | null;
};
type B2Object = {
  key: string; fileId: string; action: string; sizeBytes: number; contentType: string | null;
  uploadTimestamp: number | null; sha1: string | null; matchedDocument: AdminDocument | null;
};
type Page<T> = { objects?: T[]; documents?: T[]; next?: { startFileName: string; startFileId: string } | null; nextOffset?: number | null };
type Tab = "summary" | "objects" | "documents";

const panel: CSSProperties = { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 12, padding: 18, minWidth: 0 };
const muted: React.CSSProperties = { color: "var(--mute)" };
const bytes = (value: number) => {
  if (!Number.isFinite(value) || value < 0) return "—";
  if (value < 1024) return value.toLocaleString("th-TH") + " B";
  const units = ["KB","MB","GB","TB"]; let n = value / 1024, unit = units[0];
  for (let i=1;i<units.length && n>=1024;i++){n/=1024;unit=units[i];}
  return n.toLocaleString("th-TH",{maximumFractionDigits:1})+" "+unit;
};
const date = (value?: string | number | null) => {
  if (!value) return "—";
  const parsed = typeof value === "number" ? new Date(value) : new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString("th-TH",{timeZone:"Asia/Bangkok"});
};
const number = (value?: number) => Number(value || 0).toLocaleString("th-TH");
const buttonStyle: React.CSSProperties = { border: "1px solid var(--line)", background: "var(--panel)", color: "var(--ink)", borderRadius: 9, padding: "9px 12px", cursor: "pointer", font: "inherit", fontSize: 12 };
const selectedStyle: React.CSSProperties = { ...buttonStyle, background: "var(--hover)", borderColor: "var(--ink)", fontWeight: 650 };

export default function BackofficeStorage() {
  const base = getApiBaseUrl();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [tab,setTab] = useState<Tab>("summary");
  const [overview,setOverview] = useState<StorageOverview | null>(null);
  const [objects,setObjects] = useState<B2Object[]>([]);
  const [documents,setDocuments] = useState<AdminDocument[]>([]);
  const [objectCursor,setObjectCursor] = useState<{startFileName:string;startFileId:string}|null>(null);
  const [documentOffset,setDocumentOffset] = useState<number|null>(0);
  const [objectsHasMore,setObjectsHasMore] = useState(false);
  const [objectsRequested,setObjectsRequested] = useState(false);
  const [documentsHasMore,setDocumentsHasMore] = useState(false);
  const [documentsRequested,setDocumentsRequested] = useState(false);
  const [loading,setLoading] = useState(true);
  const [pageLoading,setPageLoading] = useState(false);
  const [error,setError] = useState("");
  const [filter,setFilter] = useState("");
  const [actionFilter,setActionFilter] = useState("all");

  const request = useCallback(async <T,>(path:string):Promise<T> => {
    const response = await fetch(base+path,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    const payload = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error([payload.error, payload.detail, "HTTP "+response.status].filter(Boolean).join(" · "));
    return payload as T;
  },[base,token]);

  const loadOverview = useCallback(async () => {
    setLoading(true); setError("");
    try { setOverview(await request<StorageOverview>("/api/admin/storage")); }
    catch(e){setError(e instanceof Error?e.message:"อ่านข้อมูลพื้นที่จัดเก็บไม่สำเร็จ");}
    finally{setLoading(false);}
  },[request]);

  const loadObjects = useCallback(async (cursor:{startFileName:string;startFileId:string}|null,append:boolean) => {
    setPageLoading(true); setError("");
    try {
      const params = new URLSearchParams({limit:"200"});
      if(cursor){params.set("startFileName",cursor.startFileName);params.set("startFileId",cursor.startFileId);}
      const page = await request<Page<B2Object>>("/api/admin/storage/objects?"+params.toString());
      setObjects(old=>append?[...old,...(page.objects||[])]:page.objects||[]);
      setObjectCursor(page.next||null); setObjectsHasMore(Boolean(page.next));
    } catch(e){setError(e instanceof Error?e.message:"อ่านรายการ B2 ไม่สำเร็จ");}
    finally{setPageLoading(false);}
  },[request]);

  const loadDocuments = useCallback(async (offset:number,append:boolean) => {
    setPageLoading(true); setError("");
    try {
      const page = await request<Page<AdminDocument>>("/api/admin/storage/documents?limit=100&offset="+offset);
      setDocuments(old=>append?[...old,...(page.documents||[])]:page.documents||[]);
      setDocumentOffset(page.nextOffset ?? null); setDocumentsHasMore(page.nextOffset !== null && page.nextOffset !== undefined);
    } catch(e){setError(e instanceof Error?e.message:"อ่านรายการเอกสาร D1 ไม่สำเร็จ");}
    finally{setPageLoading(false);}
  },[request]);

  useEffect(()=>{void loadOverview();},[loadOverview]);
  useEffect(()=>{
    if(tab==="objects" && !objectsRequested && !pageLoading) { setObjectsRequested(true); void loadObjects(null,false); }
    if(tab==="documents" && !documentsRequested && !pageLoading) { setDocumentsRequested(true); void loadDocuments(0,false); }
  },[tab,objectsRequested,documentsRequested,pageLoading,loadObjects,loadDocuments]);

  const tabs:Array<{id:Tab;label:string}> = [{id:"summary",label:"ภาพรวมพื้นที่"},{id:"objects",label:"วัตถุใน B2"},{id:"documents",label:"ทะเบียนไฟล์ D1"}];
  const filteredObjects = objects.filter(item => {
    const q=filter.trim().toLowerCase();
    const matches=!q || [item.key,item.fileId,item.matchedDocument?.name,item.matchedDocument?.id,item.matchedDocument?.owner_id].some(v=>String(v||"").toLowerCase().includes(q));
    return matches && (actionFilter==="all" || item.action===actionFilter);
  });
  const filteredDocuments = documents.filter(item => {
    const q=filter.trim().toLowerCase();
    return !q || [item.name,item.original_name,item.storage_key,item.id,item.owner_id,item.folder_name,item.sha256].some(v=>String(v||"").toLowerCase().includes(q));
  });
  const d=overview?.database, s=overview?.storage, t=d?.totals;
  const refresh=async()=>{await loadOverview();if(tab==="objects")await loadObjects(null,false);if(tab==="documents")await loadDocuments(0,false);};

  return <section style={{display:"grid",gap:16}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div><h2 style={{margin:"0 0 4px",fontSize:22}}>Storage Intelligence</h2><p style={{...muted,margin:0,fontSize:13}}>ข้อมูลเชิงลึกจาก Backblaze B2 และฐานข้อมูล D1 · สำหรับเจ้าของระบบเท่านั้น</p></div>
      <button style={buttonStyle} onClick={()=>void refresh()} disabled={loading||pageLoading}>↻ รีเฟรชข้อมูล</button>
    </header>
    <nav aria-label="หมวดข้อมูลพื้นที่จัดเก็บ" style={{display:"flex",gap:8,flexWrap:"wrap"}}>
      {tabs.map(item=><button key={item.id} style={tab===item.id?selectedStyle:buttonStyle} onClick={()=>{setTab(item.id);setFilter("");}}>{item.label}</button>)}
    </nav>
    {error && <div role="alert" style={{...panel,borderColor:"#c77a62",color:"var(--papra-text,#252b25)"}}><strong>เกิดปัญหาในการอ่านข้อมูล</strong><p style={{margin:"6px 0 0"}}>{error}</p></div>}
    {loading ? <div style={panel}>กำลังอ่านข้อมูลพื้นที่จัดเก็บจาก B2 และ D1…</div> : !overview ? <div style={panel}>ไม่มีข้อมูลภาพรวมให้แสดง</div> : tab==="summary" ? <>
      {overview.storageError && <div role="alert" style={{...panel,borderColor:"#c65d4b"}}><strong>อ่านข้อมูล Backblaze B2 ไม่สำเร็จ</strong><p style={{margin:"6px 0 0",...muted}}>{overview.storageError}</p></div>}
      {overview.databaseError && <div role="alert" style={{...panel,borderColor:"#c65d4b"}}><strong>อ่านข้อมูลฐานข้อมูล D1 ไม่สำเร็จ</strong><p style={{margin:"6px 0 0",...muted}}>{overview.databaseError}</p></div>}
      <div style={{...panel,display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:18}}>
        <div><small style={muted}>B2 bucket</small><h3 style={{margin:"6px 0"}}>{s?.bucketName || (overview.storageError ? "ยังอ่านข้อมูลไม่ได้" : "—")}</h3><small style={muted}>{s ? "วัดเมื่อ "+date(overview.measuredAt) : "ตรวจสอบสถานะการเชื่อมต่อด้านล่าง"}</small></div>
        <div><small style={muted}>พื้นที่ที่ใช้ใน B2</small><h2 style={{margin:"6px 0",fontSize:27}}>{s ? bytes(s.usedBytes) : "—"}</h2><small style={muted}>{s ? number(s.fileVersions)+" upload versions" : "ไม่มีข้อมูลจาก B2"}</small></div>
        <div><small style={muted}>พื้นที่คงเหลือจากเพดาน 10 GB</small><h2 style={{margin:"6px 0",fontSize:27}}>{s ? bytes(s.freeRemainingBytes) : "—"}</h2><small style={muted}>{s ? number(s.freeUsagePercent)+"% ใช้ไป" : "รอข้อมูลจาก B2"}</small></div>
        <div><small style={muted}>จำนวนชื่อ Object ไม่ซ้ำ</small><h2 style={{margin:"6px 0",fontSize:27}}>{s ? number(s.uniqueFileNames) : "—"}</h2><small style={muted}>{s ? number(s.versionRecords)+" version/action records · "+number(s.hiddenMarkers)+" hide markers" : "รอข้อมูลจาก B2"}</small></div>
      </div>
      <section style={panel}>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><strong>การใช้พื้นที่ B2</strong><strong>{s ? number(s.freeUsagePercent)+"%" : "—"}</strong></div>
        <div style={{height:10,background:"var(--line)",borderRadius:20,overflow:"hidden",marginTop:12}}>{s && <div style={{height:"100%",width:Math.min(100,Math.max(0,s.freeUsagePercent))+"%",background:"var(--ink)",borderRadius:20}}/>}</div>
        <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginTop:8,fontSize:12,...muted}}><span>ใช้ {s ? bytes(s.usedBytes) : "—"}</span><span>เพดานอ้างอิง {s ? bytes(s.freeLimitBytes) : "—"}</span><span>เหลือ {s ? bytes(s.freeRemainingBytes) : "—"}</span></div>
        <p style={{fontSize:12,...muted,margin:"12px 0 0"}}>ยอด B2 รวมเฉพาะเวอร์ชันที่เป็น upload รวมเวอร์ชันเก่าที่ยังเก็บอยู่ด้วย ไม่ใช่ขนาดเฉพาะไฟล์ล่าสุดในคลัง</p>
      </section>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12}}>
        {[
          ["ไฟล์ปัจจุบันใน D1",d ? number(t?.active) : "—",d ? bytes(t?.active_bytes||0) : "—"],
          ["ไฟล์ในถังขยะ",d ? number(t?.trashed) : "—",d ? bytes(t?.trash_bytes||0) : "—"],
          ["ระเบียนทั้งหมด",d ? number(t?.total) : "—",d ? bytes(t?.all_bytes||0) : "—"],
          ["ขนาดเฉลี่ยต่อไฟล์",d ? bytes(t?.average_bytes||0) : "—", d ? "ไฟล์ใหญ่สุด "+bytes(t?.largest_bytes||0) : "—"],
          ["ส่วนต่าง B2 − D1",s && d ? bytes(s.usedBytes-(t?.active_bytes||0)) : "—", "รวม old versions / object ที่ไม่อยู่ใน active D1 ได้"],
          ["คิวลบถาวร",d ? number(d?.deleteQueue?.pending) : "—",d ? number(d?.deleteQueue?.attempts)+" attempts" : "—"],
        ].map(([label,value,sub])=><article key={label} style={panel}><small style={muted}>{label}</small><h2 style={{margin:"7px 0",fontSize:24}}>{value}</h2><small style={muted}>{sub}</small></article>)}
      </div>
      <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(280px,1fr))",gap:14}}>
        <article style={panel}><h3 style={{margin:"0 0 12px"}}>แยกตามชนิดไฟล์</h3>{(d?.kinds||[]).map(row=><div key={row.kind} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"8px 0",borderBottom:"1px solid var(--papra-border,#eee)"}}><span>{row.kind} <small style={muted}>({number(row.files)})</small></span><strong>{bytes(row.bytes)}</strong></div>)}</article>
        <article style={panel}><h3 style={{margin:"0 0 12px"}}>แยกตามนามสกุล (รวมถังขยะ)</h3>{(d?.extensions||[]).slice(0,20).map(row=><div key={row.extension} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"7px 0",borderBottom:"1px solid var(--papra-border,#eee)"}}><span>.{row.extension} <small style={muted}>({number(row.files)})</small></span><strong>{bytes(row.bytes)}</strong></div>)}</article>
        <article style={panel}><h3 style={{margin:"0 0 12px"}}>พื้นที่แยกตามโฟลเดอร์</h3>{(d?.folders||[]).map(row=><div key={row.id} style={{display:"flex",justifyContent:"space-between",gap:10,padding:"8px 0",borderBottom:"1px solid var(--papra-border,#eee)"}}><span>{row.name} <small style={muted}>({number(row.files)})</small></span><strong>{bytes(row.bytes)}</strong></div>)}{!d?.folders?.length&&<p style={muted}>ยังไม่มีโฟลเดอร์</p>}</article>
      </div>
      <article style={panel}><h3 style={{margin:"0 0 12px"}}>ไฟล์ที่ใช้พื้นที่มากที่สุด 50 อันดับ</h3><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:13,minWidth:600}}><thead><tr>{["ไฟล์","ประเภท","โฟลเดอร์","ขนาด","สถานะ"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--papra-border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{(d?.largest||[]).map(row=><tr key={row.id}><td style={{padding:9,borderBottom:"1px solid var(--papra-border,#eee)"}}><strong>{row.name}</strong><div style={{...muted,fontSize:11}}>{row.id}</div></td><td>{row.kind}</td><td>{row.folder_name||"ไม่จัดโฟลเดอร์"}</td><td><strong>{bytes(row.size_bytes)}</strong></td><td>{row.deleted_at?"ถังขยะ":"ปกติ"}</td></tr>)}</tbody></table></div></article>
      <article style={panel}><h3 style={{margin:"0 0 8px"}}>ไฟล์ที่มี SHA-256 ซ้ำ</h3><p style={{...muted,fontSize:12,marginTop:0}}>แสดงเป็นข้อสังเกตเท่านั้น ไม่ลบหรือรวมไฟล์ให้อัตโนมัติ</p>{(d?.duplicates||[]).map(row=><div key={row.sha256} style={{padding:"9px 0",borderBottom:"1px solid var(--papra-border,#eee)"}}><strong>{number(row.copies)} สำเนา · {bytes(row.bytes)}</strong><div style={{...muted,fontSize:12,wordBreak:"break-word"}}>{row.names}</div><code style={{fontSize:10,wordBreak:"break-all"}}>{row.sha256}</code></div>)}{!d?.duplicates?.length&&<p style={muted}>ไม่พบไฟล์ซ้ำในข้อมูลปัจจุบัน</p>}</article>
      <article style={panel}><h3 style={{margin:"0 0 8px"}}>สถานะคิวลบถาวร</h3><p>รายการรอประมวลผล: <strong>{number(d?.deleteQueue?.pending)}</strong></p><p>จำนวนครั้งที่พยายาม: <strong>{number(d?.deleteQueue?.attempts)}</strong></p><p style={muted}>รายการเก่าสุด: {date(d?.deleteQueue?.oldest_created_at)}</p>{d?.deleteQueue?.last_error&&<p style={{color:"#b45e4c",fontSize:12,wordBreak:"break-word"}}>ข้อผิดพลาดล่าสุด: {d.deleteQueue.last_error}</p>}</article>
    </> : tab==="objects" ? <>
      <div style={{...panel,display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}><div style={{flex:1,minWidth:200}}><strong>รายการ B2 Object Versions</strong><p style={{...muted,fontSize:12,margin:"4px 0 0"}}>หนึ่งแถวต่อหนึ่งเวอร์ชันหรือ hide marker · เรียงตามลำดับที่ B2 ส่งกลับ</p></div><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="ค้นหา key, ชื่อไฟล์, ID…" style={{minWidth:220,padding:10,borderRadius:8,border:"1px solid var(--papra-border,#ddd)",background:"var(--papra-surface,#fff)",color:"inherit"}}/><select value={actionFilter} onChange={e=>setActionFilter(e.target.value)} style={{padding:10,borderRadius:8,border:"1px solid var(--papra-border,#ddd)",background:"var(--papra-surface,#fff)",color:"inherit"}}><option value="all">ทุก Action</option><option value="upload">upload</option><option value="hide">hide</option></select></div>
      <article style={{...panel,overflow:"hidden"}}><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:850}}><thead><tr>{["B2 Key","D1 File","Action","ขนาด","เวลา","File ID","SHA-1"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--papra-border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{filteredObjects.map((row,i)=><tr key={row.fileId||row.key+":"+i}><td style={{padding:9,borderBottom:"1px solid var(--papra-border,#eee)",maxWidth:260,wordBreak:"break-all"}}><code>{row.key}</code></td><td style={{padding:9,borderBottom:"1px solid var(--papra-border,#eee)"}}>{row.matchedDocument?<><strong>{row.matchedDocument.name}</strong><small style={{display:"block",...muted}}>{row.matchedDocument.deleted_at?"ถังขยะ":"อยู่ใน D1"} · {row.matchedDocument.owner_id}</small></>:<span style={{color:"#b45e4c"}}>ไม่พบ D1 reference</span>}</td><td>{row.action}</td><td>{bytes(row.sizeBytes)}</td><td>{date(row.uploadTimestamp)}</td><td><code>{row.fileId}</code></td><td><code>{row.sha1||"—"}</code></td></tr>)}</tbody></table></div>{!filteredObjects.length&&<p style={{...muted,padding:12}}>ไม่พบรายการในหน้านี้ที่ตรงกับตัวกรอง</p>}<footer style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,paddingTop:12,flexWrap:"wrap"}}><small style={muted}>แสดง {number(objects.length)} รายการที่โหลดแล้ว · {objectsHasMore?"ยังมีหน้าถัดไป":"ถึงท้ายรายการแล้ว"}</small><button style={buttonStyle} disabled={!objectsHasMore||pageLoading} onClick={()=>objectCursor&&void loadObjects(objectCursor,true)}>{pageLoading?"กำลังโหลด…":"โหลด Object ถัดไป"}</button></footer></article>
    </> : <>
      <div style={{...panel,display:"flex",gap:10,flexWrap:"wrap",alignItems:"center"}}><div style={{flex:1,minWidth:200}}><strong>ทะเบียนไฟล์จาก D1</strong><p style={{...muted,fontSize:12,margin:"4px 0 0"}}>ข้อมูล metadata ทุกบัญชี รวมไฟล์ปัจจุบันและถังขยะ · แสดง storage key เพื่อเทียบกับ B2</p></div><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="ค้นหาชื่อ, key, owner, hash…" style={{minWidth:220,padding:10,borderRadius:8,border:"1px solid var(--papra-border,#ddd)",background:"var(--papra-surface,#fff)",color:"inherit"}}/></div>
      <article style={{...panel,overflow:"hidden"}}><div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:900}}><thead><tr>{["ชื่อไฟล์ / ID","Owner ID","ชนิด","ขนาด","โฟลเดอร์","Storage Key","SHA-256","สถานะ / วันที่"].map(x=><th key={x} style={{textAlign:"left",padding:9,borderBottom:"1px solid var(--papra-border,#ddd)"}}>{x}</th>)}</tr></thead><tbody>{filteredDocuments.map(row=><tr key={row.id}><td style={{padding:9,borderBottom:"1px solid var(--papra-border,#eee)"}}><strong>{row.name}</strong><small style={{display:"block",...muted}}>{row.id}</small></td><td><code>{row.owner_id}</code></td><td>{row.kind}<small style={{display:"block",...muted}}>{row.mime_type}</small></td><td>{bytes(row.size_bytes)}</td><td>{row.folder_name||"—"}</td><td style={{maxWidth:200,wordBreak:"break-all"}}><code>{row.storage_key}</code></td><td style={{maxWidth:180,wordBreak:"break-all"}}><code>{row.sha256}</code></td><td>{row.deleted_at?"ถังขยะ":"ปกติ"}<small style={{display:"block",...muted}}>เพิ่ม {date(row.created_at)}</small>{row.purge_at&&<small style={{display:"block",color:"#b45e4c"}}>กำหนดลบ {date(row.purge_at)}</small>}</td></tr>)}</tbody></table></div>{!filteredDocuments.length&&<p style={{...muted,padding:12}}>ไม่พบรายการในหน้านี้ที่ตรงกับตัวกรอง</p>}<footer style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,paddingTop:12,flexWrap:"wrap"}}><small style={muted}>โหลดแล้ว {number(documents.length)} รายการ</small><button style={buttonStyle} disabled={!documentsHasMore||pageLoading} onClick={()=>documentOffset!==null&&void loadDocuments(documentOffset,true)}>{pageLoading?"กำลังโหลด…":"โหลดรายการถัดไป"}</button></footer></article>
    </>}
    <p style={{...muted,fontSize:11,margin:0}}>ข้อมูล B2 คือรายการ object/version จริงจาก Backblaze · ข้อมูล D1 คือ metadata ของระบบ · ความต่างระหว่างสองฝั่งเป็นสัญญาณให้ตรวจสอบ ไม่ใช่คำสั่งให้ลบไฟล์ · หน้านี้ไม่มีปุ่มลบหรือแก้ object</p>
  </section>;
}
