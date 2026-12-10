import { useCallback, useEffect, useState, type CSSProperties } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY } from "./lib/auth-api";

type AdminDocument = {
  id: string; owner_id: string; name: string; original_name?: string; kind: string;
  mime_type: string; size_bytes: number; storage_key: string; sha256: string;
  created_at: string; updated_at: string; deleted_at: string | null;
  purge_at: string | null; folder_name?: string | null;
};
type B2Object = {
  key: string; fileId: string; action: string; sizeBytes: number;
  contentType: string | null; uploadTimestamp: number | null; sha1: string | null;
  matchedDocument: AdminDocument | null;
};
type StorageOverview = {
  measuredAt: string;
  storage: {
    bucketName: string; usedBytes: number; fileVersions: number; versionRecords: number;
    uniqueFileNames: number; hiddenMarkers: number; actionCounts: Record<string, number>;
    freeLimitBytes: number; freeRemainingBytes: number; freeUsagePercent: number; overFreeBytes: number;
  } | null;
  storageError?: string | null;
  database: {
    totals: { total: number; active: number; trashed: number; active_bytes: number; trash_bytes: number; all_bytes: number; average_bytes: number; largest_bytes: number };
    kinds: Array<{ kind: string; files: number; bytes: number }>;
    extensions: Array<{ extension: string; files: number; bytes: number; trashed: number }>;
    folders: Array<{ id: string; name: string; files: number; bytes: number }>;
    largest: AdminDocument[];
    duplicates: Array<{ sha256: string; copies: number; bytes: number; names: string }>;
    deleteQueue: { pending: number; attempts: number; oldest_created_at?: string | null; last_error?: string | null } | null;
  } | null;
  databaseError?: string | null;
};
type Page<T> = { objects?: T[]; documents?: T[]; next?: { startFileName: string; startFileId: string } | null; nextOffset?: number | null };

const panel: CSSProperties = { background: "var(--panel)", border: "1px solid var(--line)", borderRadius: 14, padding: 18, minWidth: 0 };
const muted: CSSProperties = { color: "var(--mute)" };
const bytes = (value?: number | null) => {
  if (value === null || value === undefined || !Number.isFinite(Number(value)) || Number(value) < 0) return "—";
  const n0 = Number(value);
  if (n0 < 1024) return n0.toLocaleString("th-TH") + " B";
  const units = ["KB","MB","GB","TB"]; let n = n0 / 1024, unit = units[0];
  for (let i=1;i<units.length && n>=1024;i++){n/=1024;unit=units[i];}
  return n.toLocaleString("th-TH",{maximumFractionDigits:1})+" "+unit;
};
const date = (value?: string | number | null) => {
  if (!value) return "—";
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? "—" : parsed.toLocaleString("th-TH",{timeZone:"Asia/Bangkok"});
};
const number = (value?: number | null) => value === null || value === undefined ? "—" : Number(value).toLocaleString("th-TH");
const buttonStyle: CSSProperties = { border: "1px solid var(--line)", background: "var(--panel)", color: "var(--ink)", borderRadius: 9, padding: "9px 12px", cursor: "pointer", font: "inherit", fontSize: 12 };
const sectionTitle: CSSProperties = { margin: "0 0 12px", fontSize: 14, fontWeight: 650, color: "var(--ink)" };

function Metric({label,value,detail}:{label:string;value:string;detail?:string}) {
  return <article style={{...panel,padding:16}}>
    <div style={{...muted,fontSize:11}}>{label}</div>
    <div style={{fontSize:25,fontWeight:650,letterSpacing:"-.6px",margin:"7px 0 3px",color:"var(--ink)",fontVariantNumeric:"tabular-nums"}}>{value}</div>
    {detail && <div style={{...muted,fontSize:11}}>{detail}</div>}
  </article>;
}
function BarRow({label,count,bytesValue,total}:{label:string;count:number;bytesValue:number;total:number}) {
  const pct = total > 0 ? Math.min(100,Math.max(0,bytesValue/total*100)) : 0;
  return <div style={{padding:"9px 0",borderBottom:"1px solid var(--line)"}}>
    <div style={{display:"flex",justifyContent:"space-between",gap:12,fontSize:12}}>
      <span>{label} <small style={muted}>· {number(count)} ไฟล์</small></span><strong>{bytes(bytesValue)}</strong>
    </div>
    <div style={{height:5,background:"var(--line)",borderRadius:10,overflow:"hidden",marginTop:7}}>
      <div style={{height:"100%",width:pct+"%",background:"var(--accent)",borderRadius:10}}/>
    </div>
  </div>;
}

export default function BackofficeStorage() {
  const base = getApiBaseUrl();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [overview,setOverview] = useState<StorageOverview|null>(null);
  const [objects,setObjects] = useState<B2Object[]>([]);
  const [documents,setDocuments] = useState<AdminDocument[]>([]);
  const [loading,setLoading] = useState(true);
  const [refreshing,setRefreshing] = useState(false);
  const [storageListError,setStorageListError] = useState("");
  const [documentListError,setDocumentListError] = useState("");
  const [overviewError,setOverviewError] = useState("");

  const request = useCallback(async <T,>(path:string):Promise<T> => {
    if (!token) throw new Error("ไม่พบ Session ของเจ้าของระบบ กรุณากลับไปหน้าเว็บและเข้าสู่ระบบใหม่");
    if (!base) throw new Error("ไม่ได้ตั้งค่า URL ของ Documents API");
    const response = await fetch(base+path,{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    const payload = await response.json().catch(()=>({}));
    if (!response.ok) throw new Error([payload.error,payload.detail,"HTTP "+response.status].filter(Boolean).join(" · "));
    return payload as T;
  },[base,token]);

  const loadAll = useCallback(async (isRefresh=false) => {
    if (isRefresh) setRefreshing(true); else setLoading(true);
    setOverviewError(""); setStorageListError(""); setDocumentListError("");
    const [summaryResult,objectsResult,documentsResult] = await Promise.allSettled([
      request<StorageOverview>("/api/admin/storage"),
      request<Page<B2Object>>("/api/admin/storage/objects?limit=200"),
      request<Page<AdminDocument>>("/api/admin/storage/documents?limit=20&offset=0")
    ]);
    if(summaryResult.status==="fulfilled") setOverview(summaryResult.value);
    else setOverviewError(summaryResult.reason instanceof Error?summaryResult.reason.message:"โหลดภาพรวมไม่สำเร็จ");
    if(objectsResult.status==="fulfilled") setObjects(objectsResult.value.objects||[]);
    else {setObjects([]);setStorageListError(objectsResult.reason instanceof Error?objectsResult.reason.message:"อ่านรายการ B2 ไม่สำเร็จ");}
    if(documentsResult.status==="fulfilled") setDocuments(documentsResult.value.documents||[]);
    else {setDocuments([]);setDocumentListError(documentsResult.reason instanceof Error?documentsResult.reason.message:"อ่านทะเบียน D1 ไม่สำเร็จ");}
    setLoading(false); setRefreshing(false);
  },[request]);

  useEffect(()=>{void loadAll();},[loadAll]);
  const d=overview?.database, s=overview?.storage, t=d?.totals;
  const objectUploads=objects.filter(x=>x.action==="upload");
  const objectHides=objects.filter(x=>x.action==="hide");
  const formatError=(title:string,message:string)=><div role="alert" style={{...panel,borderColor:"#c77a62"}}><strong>{title}</strong><p style={{margin:"5px 0 0",fontSize:12,...muted}}>{message}</p></div>;

  return <section style={{display:"grid",gap:16}}>
    <header style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
      <div>
        <div style={{...muted,fontSize:10,letterSpacing:1,fontWeight:650}}>OWNER · SYSTEM HEALTH</div>
        <h2 style={{margin:"3px 0",fontSize:22,fontWeight:650}}>ภาพรวมระบบ</h2>
        <p style={{...muted,margin:0,fontSize:12}}>ข้อมูลจริงจาก Backblaze B2 และ Cloudflare D1 · อัปเดต {date(overview?.measuredAt)}</p>
      </div>
      <button style={buttonStyle} onClick={()=>void loadAll(true)} disabled={loading||refreshing}>{refreshing?"กำลังอัปเดต…":"↻ รีเฟรชข้อมูล"}</button>
    </header>

    {overviewError && formatError("โหลดภาพรวมไม่สำเร็จ",overviewError)}
    {overview?.storageError && formatError("Backblaze B2 อ่านข้อมูลพื้นที่ไม่ได้",overview.storageError)}
    {overview?.databaseError && formatError("Cloudflare D1 อ่านข้อมูลไม่ได้",overview.databaseError)}
    {loading && !overview && <div style={panel}>กำลังอ่านข้อมูลจริงจาก B2 และ D1…</div>}

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(165px,1fr))",gap:10}}>
      <Metric label="พื้นที่ใช้ใน B2" value={s?bytes(s.usedBytes):"—"} detail={s?s.bucketName:"B2 ยังไม่พร้อม"}/>
      <Metric label="B2 · Upload versions" value={s?number(s.fileVersions):"—"} detail={s?number(s.uniqueFileNames)+" ชื่อ Object ไม่ซ้ำ":"ไม่มีข้อมูลจาก B2"}/>
      <Metric label="ไฟล์ปัจจุบันใน D1" value={d?number(t?.active):"—"} detail={d?bytes(t?.active_bytes)+" รวมขนาดไฟล์":"ไม่มีข้อมูลจาก D1"}/>
      <Metric label="ไฟล์ในถังขยะ" value={d?number(t?.trashed):"—"} detail={d?bytes(t?.trash_bytes)+" รอการจัดการ":"ไม่มีข้อมูลจาก D1"}/>
      <Metric label="โฟลเดอร์" value={d?number(d.folders.length):"—"} detail={d?number(t?.total)+" ระเบียนทั้งหมด":"ไม่มีข้อมูลจาก D1"}/>
    </div>

    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:12,flexWrap:"wrap"}}>
        <div><h3 style={sectionTitle}>พื้นที่จัดเก็บ Backblaze B2</h3><div style={{...muted,fontSize:11}}>Bucket: {s?.bucketName||"—"} · นับรวม upload versions ที่ยังเก็บอยู่</div></div>
        <strong style={{fontSize:17}}>{s?number(s.freeUsagePercent)+"%":"—"}</strong>
      </div>
      <div style={{height:9,background:"var(--line)",borderRadius:20,overflow:"hidden",marginTop:13}}>
        {s&&<div style={{height:"100%",width:Math.min(100,Math.max(0,s.freeUsagePercent))+"%",background:"var(--accent)",borderRadius:20}}/>}
      </div>
      <div style={{display:"flex",justifyContent:"space-between",gap:10,flexWrap:"wrap",marginTop:8,fontSize:11,...muted}}>
        <span>ใช้ไป {s?bytes(s.usedBytes):"—"}</span><span>เพดานอ้างอิงในระบบ {s?bytes(s.freeLimitBytes):"—"}</span><span>เหลือ {s?bytes(s.freeRemainingBytes):"—"}</span>
      </div>
      <p style={{...muted,fontSize:10,margin:"10px 0 0"}}>เพดาน 10 GB เป็นค่าอ้างอิงที่ตั้งไว้ใน Dashboard ไม่ใช่การยืนยันโควตาของ Backblaze</p>
      {s&&<div style={{display:"flex",gap:16,flexWrap:"wrap",fontSize:11,marginTop:10}}><span>Version records: <strong>{number(s.versionRecords)}</strong></span><span>Hide markers: <strong>{number(s.hiddenMarkers)}</strong></span><span>ไฟล์ไม่ซ้ำ: <strong>{number(s.uniqueFileNames)}</strong></span></div>}
    </section>

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:12}}>
      <section style={panel}>
        <h3 style={sectionTitle}>สัดส่วนตามชนิดไฟล์</h3>
        {d?.kinds.length?d.kinds.map(row=><BarRow key={row.kind} label={row.kind} count={row.files} bytesValue={row.bytes} total={t?.active_bytes||0}/>):<p style={{...muted,fontSize:12}}>{d?"ยังไม่มีไฟล์ปัจจุบัน":"ข้อมูล D1 ยังไม่พร้อม"}</p>}
      </section>
      <section style={panel}>
        <h3 style={sectionTitle}>นามสกุลไฟล์</h3>
        {d?.extensions.length?d.extensions.slice(0,10).map(row=><BarRow key={row.extension} label={"."+row.extension} count={row.files} bytesValue={row.bytes} total={t?.all_bytes||0}/>):<p style={{...muted,fontSize:12}}>{d?"ยังไม่มีข้อมูลนามสกุล":"ข้อมูล D1 ยังไม่พร้อม"}</p>}
      </section>
      <section style={panel}>
        <h3 style={sectionTitle}>โฟลเดอร์</h3>
        {d?.folders.length?d.folders.map(row=><BarRow key={row.id} label={row.name} count={row.files} bytesValue={row.bytes} total={t?.active_bytes||0}/>):<p style={{...muted,fontSize:12}}>{d?"ยังไม่มีโฟลเดอร์":"ข้อมูล D1 ยังไม่พร้อม"}</p>}
      </section>
    </div>

    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",gap:12,flexWrap:"wrap"}}><h3 style={sectionTitle}>ไฟล์ที่ใช้พื้นที่มากที่สุด</h3><small style={muted}>จากทะเบียน D1 · แสดง 10 อันดับแรกจากผลค้น 50 ไฟล์</small></div>
      {d?.largest.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:520}}><thead><tr>{["ชื่อไฟล์","โฟลเดอร์","ขนาด"].map(x=><th key={x} style={{textAlign:"left",padding:"8px 6px",borderBottom:"1px solid var(--line)",...muted}}>{x}</th>)}</tr></thead><tbody>{d.largest.slice(0,10).map(row=><tr key={row.id}><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)"}}><strong>{row.name}</strong><small style={{display:"block",...muted}}>{row.kind}</small></td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)"}}>{row.folder_name||"ไม่อยู่ในโฟลเดอร์"}</td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)",whiteSpace:"nowrap"}}>{bytes(row.size_bytes)}</td></tr>)}</tbody></table></div>:<p style={{...muted,fontSize:12}}>{d?"ไม่มีไฟล์ในทะเบียน":"ข้อมูล D1 ยังไม่พร้อม"}</p>}
    </section>

    <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:12}}>
      <section style={panel}>
        <h3 style={sectionTitle}>ไฟล์ซ้ำจาก SHA-256</h3>
        <p style={{...muted,fontSize:11,marginTop:-5}}>ตรวจเฉพาะไฟล์ปัจจุบันใน D1 · ไม่ดำเนินการลบอัตโนมัติ</p>
        {d?.duplicates.length?d.duplicates.slice(0,8).map(row=><div key={row.sha256} style={{padding:"8px 0",borderBottom:"1px solid var(--line)"}}><strong>{number(row.copies)} สำเนา · {bytes(row.bytes)}</strong><div style={{fontSize:11,...muted,wordBreak:"break-word"}}>{row.names}</div></div>):<p style={{...muted,fontSize:12}}>{d?"ไม่พบไฟล์ซ้ำ":"ข้อมูล D1 ยังไม่พร้อม"}</p>}
      </section>
      <section style={panel}>
        <h3 style={sectionTitle}>สถานะงานลบถาวร</h3>
        {d?.deleteQueue?<><Metric label="รอประมวลผล" value={number(d.deleteQueue.pending)} detail={number(d.deleteQueue.attempts)+" ครั้งที่พยายาม"}/><p style={{fontSize:11,...muted}}>รายการเก่าสุด: {date(d.deleteQueue.oldest_created_at)}</p>{d.deleteQueue.last_error&&<p style={{fontSize:11,color:"#b45e4c",wordBreak:"break-word"}}>{d.deleteQueue.last_error}</p>}</>:<p style={{fontSize:12,...muted}}>{d?"ฐานข้อมูลชุดนี้ไม่มีตารางคิวลบถาวร จึงไม่มีตัวเลขให้รายงาน":"ข้อมูล D1 ยังไม่พร้อม"}</p>}
      </section>
    </div>

    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:12,flexWrap:"wrap"}}><h3 style={sectionTitle}>ไฟล์ล่าสุดในทะเบียน D1</h3><small style={muted}>20 รายการแรก เรียงตามเวลาแก้ไขล่าสุด</small></div>
      {documentListError?formatError("อ่านทะเบียนไฟล์ D1 ไม่สำเร็จ",documentListError):documents.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:540}}><thead><tr>{["ไฟล์","ชนิด","ขนาด","อัปเดต"].map(x=><th key={x} style={{textAlign:"left",padding:"8px 6px",borderBottom:"1px solid var(--line)",...muted}}>{x}</th>)}</tr></thead><tbody>{documents.map(row=><tr key={row.id}><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)"}}><strong>{row.name}</strong><small style={{display:"block",...muted}}>{row.deleted_at?"อยู่ในถังขยะ":row.folder_name||"ไม่มีโฟลเดอร์"}</small></td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)"}}>{row.kind}</td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)",whiteSpace:"nowrap"}}>{bytes(row.size_bytes)}</td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)",whiteSpace:"nowrap"}}>{date(row.updated_at)}</td></tr>)}</tbody></table></div>:<p style={{...muted,fontSize:12}}>ไม่พบระเบียนไฟล์ใน D1</p>}
    </section>

    <section style={panel}>
      <div style={{display:"flex",justifyContent:"space-between",alignItems:"baseline",gap:12,flexWrap:"wrap"}}><h3 style={sectionTitle}>รายการ Object จาก B2</h3><small style={muted}>อ่านจาก B2 จริง · 200 รายการแรก</small></div>
      {storageListError?formatError("อ่านรายการ Object จาก B2 ไม่สำเร็จ",storageListError):objects.length?<div style={{overflowX:"auto"}}><table style={{width:"100%",borderCollapse:"collapse",fontSize:12,minWidth:560}}><thead><tr>{["B2 Key","Action","ขนาด","D1 เชื่อมโยง"].map(x=><th key={x} style={{textAlign:"left",padding:"8px 6px",borderBottom:"1px solid var(--line)",...muted}}>{x}</th>)}</tr></thead><tbody>{objects.slice(0,20).map((row,i)=><tr key={row.fileId||row.key+":"+i}><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)",maxWidth:260,wordBreak:"break-all"}}><code>{row.key}</code></td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)"}}>{row.action}</td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)",whiteSpace:"nowrap"}}>{bytes(row.sizeBytes)}</td><td style={{padding:"9px 6px",borderBottom:"1px solid var(--line)"}}>{row.matchedDocument?row.matchedDocument.name:"ไม่พบ D1 reference"}</td></tr>)}</tbody></table><p style={{fontSize:10,...muted,marginBottom:0}}>แสดง 20 รายการแรกจาก {number(objects.length)} รายการที่ดึงมาในหน้าแรกของ B2 · ไม่ใช่จำนวน Object ทั้ง bucket</p></div>:<p style={{...muted,fontSize:12}}>ไม่พบ Object ในหน้ารายการนี้</p>}
      {s&&<div style={{display:"flex",gap:14,flexWrap:"wrap",fontSize:11,...muted,marginTop:12}}><span>Upload ในชุดนี้: {number(objectUploads.length)}</span><span>Hide markers ในชุดนี้: {number(objectHides.length)}</span><span>จำนวน version ทั้ง bucket: {number(s.versionRecords)}</span></div>}
    </section>

    <footer style={{fontSize:10,...muted,borderTop:"1px solid var(--line)",paddingTop:12}}>ข้อมูล B2 คือ object versions จริง · ข้อมูล D1 คือทะเบียน metadata จริง · Dashboard นี้เป็นแบบอ่านอย่างเดียว ไม่มีการลบ แก้ไข หรือย้ายไฟล์</footer>
  </section>;
}
