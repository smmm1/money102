import { useCallback, useEffect, useMemo, useState } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY, validateSession } from "./lib/auth-api";

type Tag = { id: string; name: string; color: string; file_count?: number };
type Doc = { id: string; name: string; kind: string; mime_type?: string; size_bytes: number; folder_id?: string | null; tags?: string };
type Activity = { id: string; document_id: string | null; document_name: string; action: string; created_at: string; details?: Record<string, unknown> };
type Share = { id: string; document_id: string; document_name: string; expires_at: string; allow_download: number; password_protected: number; revoked_at: string | null; access_count: number; url?: string };
type Folder = { id:string; name:string };
type UploadRequest = { id:string; folder_id:string|null; title:string; description:string; expires_at:string; created_at:string; closed_at:string|null; upload_count:number; last_uploaded_at:string|null; folder_name?:string };
type Storage = { bucketName?:string; usedBytes:number; fileVersions:number; freeLimitBytes:number; freeRemainingBytes:number; freeUsagePercent:number; measuredAt:string };
type Analytics = { summary: { files: number; bytes: number; average_bytes: number; largest_bytes: number }; kinds: Array<{ kind: string; files: number; bytes: number }>; largest: Array<{ id: string; name: string; size_bytes: number }>; duplicateGroups: Array<{ sha256: string; copies: number; bytes: number }>; potentialDuplicateBytes: number };

const tabs = ["ค้นหา", "ป้ายกำกับ", "กิจกรรม", "พื้นที่จัดเก็บ", "แชร์ไฟล์"] as const;
type Tab = typeof tabs[number];
const bytesLabel = (n: number) => {
  if (!Number.isFinite(n) || n < 0) return "—";
  if (n < 1024) return n + " B";
  const units = ["KB", "MB", "GB", "TB"];
  let value = n / 1024, unit = units[0];
  for (let i = 1; i < units.length && value >= 1024; i++) { value /= 1024; unit = units[i]; }
  return value.toFixed(value >= 10 ? 0 : 1) + " " + unit;
};
const signedBytesLabel = (n: number) => (n > 0 ? "+" : n < 0 ? "−" : "") + bytesLabel(Math.abs(n));
const actionLabel: Record<string,string> = {
  uploaded:"อัปโหลด", viewed:"เปิดดู", renamed:"เปลี่ยนชื่อ", pin_changed:"เปลี่ยนสถานะปักหมุด",
  moved:"ย้ายโฟลเดอร์", moved_to_trash:"ย้ายไปถังขยะ", restored:"กู้คืน", permanently_deleted:"ลบถาวร",
  share_created:"สร้างลิงก์แชร์", share_revoked:"เพิกถอนลิงก์แชร์",
};

export default function ArchiveIntelligence() {
  const base = getApiBaseUrl();
  const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
  const [tab,setTab] = useState<Tab>("ค้นหา");
  const [query,setQuery] = useState("");
  const [kindFilter,setKindFilter] = useState("");
  const [extensionFilter,setExtensionFilter] = useState("");
  const [dateFrom,setDateFrom] = useState("");
  const [dateTo,setDateTo] = useState("");
  const [minSizeMb,setMinSizeMb] = useState("");
  const [maxSizeMb,setMaxSizeMb] = useState("");
  const [results,setResults] = useState<Doc[]>([]);
  const [preview,setPreview] = useState<{doc:Doc;url:string}|null>(null);
  const [tags,setTags] = useState<Tag[]>([]);
  const [activity,setActivity] = useState<Activity[]>([]);
  const [analytics,setAnalytics] = useState<Analytics | null>(null);
  const [storage,setStorage] = useState<Storage | null>(null);
  const [storageError,setStorageError] = useState("");
  const [shares,setShares] = useState<Share[]>([]);
  const [uploadRequests,setUploadRequests] = useState<UploadRequest[]>([]);
  const [folders,setFolders] = useState<Folder[]>([]);
  const [requestTitle,setRequestTitle] = useState("");
  const [requestDescription,setRequestDescription] = useState("");
  const [requestFolder,setRequestFolder] = useState("");
  const [requestExpiry,setRequestExpiry] = useState("168");
  const [createdUploadRequest,setCreatedUploadRequest] = useState<{url:string;expiresAt:string}|null>(null);
  const [documents,setDocuments] = useState<Doc[]>([]);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState("");
  const [tagName,setTagName] = useState("");
  const [tagColor,setTagColor] = useState("#78927B");
  const [selectedDoc,setSelectedDoc] = useState("");
  const [selectedTagsByDoc,setSelectedTagsByDoc] = useState<Record<string,string[]>>({});
  const [expiry,setExpiry] = useState("24");
  const [sharePassword,setSharePassword] = useState("");
  const [allowDownload,setAllowDownload] = useState(false);
  const [createdShare,setCreatedShare] = useState<{url:string;expiresAt:string}|null>(null);

  const request = useCallback(async <T,>(path:string, init:RequestInit = {}):Promise<T> => {
    const response = await fetch(base + path,{...init,headers:{Authorization:"Bearer "+token,...(init.body?{"Content-Type":"application/json"}:{}),...(init.headers || {})},cache:"no-store"});
    const payload = await response.json().catch(()=>({}));
    if(!response.ok) throw new Error(payload.error || "คำขอไม่สำเร็จ ("+response.status+")");
    return payload as T;
  },[base,token]);

  const refresh = useCallback(async () => {
    if(!base || !token) throw new Error("ไม่พบการตั้งค่า API หรือเซสชันเข้าสู่ระบบ กรุณากลับไปคลังเอกสารและเข้าสู่ระบบใหม่");
    const [tagData,activityData,analyticsData,shareData,uploadRequestData,folderData,docData,storageResult] = await Promise.all([
      request<{tags:Tag[]}>("/api/archive/tags"),
      request<{activity:Activity[]}>("/api/archive/activity"),
      request<Analytics>("/api/archive/analytics"),
      request<{shares:Share[]}>("/api/archive/shares"),
      request<{requests:UploadRequest[]}>("/api/archive/upload-requests"),
      request<{folders:Array<{id:string;name:string}>}>("/api/folders"),
      request<{documents:Array<{id:string;name:string;kind:string;size:number;folderId:string|null}>}>("/api/documents?limit=500"),
      request<Storage>("/api/documents/storage")
        .then(data => ({ data, error: "" }))
        .catch(e => ({ data: null, error: e instanceof Error ? e.message : "อ่านข้อมูลพื้นที่จาก B2 ไม่สำเร็จ" })),
    ]);
    setTags(tagData.tags || []);
    setActivity(activityData.activity || []);
    setAnalytics(analyticsData);
    setStorage(storageResult.data);
    setStorageError(storageResult.error);
    setShares(shareData.shares || []);
    setUploadRequests(uploadRequestData.requests || []);
    setFolders(folderData.folders || []);
    setDocuments((docData.documents || []).map(d=>({id:d.id,name:d.name,kind:d.kind,size_bytes:d.size,folder_id:d.folderId})));
  },[base,token,request]);

  useEffect(()=>{ void validateSession().then(()=>refresh()).catch(e=>setError(e instanceof Error ? e.message : "ตรวจสอบเซสชันไม่สำเร็จ")); },[refresh]);

  const search = async () => {
    setBusy(true); setError("");
    try {
      const params = new URLSearchParams();
      if(query.trim()) params.set("q",query.trim());
      if(kindFilter) params.set("kind",kindFilter);
      if(extensionFilter.trim()) params.set("ext",extensionFilter.trim().replace(/^\./,""));
      if(dateFrom) params.set("from",dateFrom);
      if(dateTo) params.set("to",dateTo);
      if(minSizeMb) params.set("minBytes",String(Math.round(Number(minSizeMb)*1024*1024)));
      if(maxSizeMb) params.set("maxBytes",String(Math.round(Number(maxSizeMb)*1024*1024)));
      const data=await request<{results:Doc[]}>("/api/archive/search?"+params.toString());
      setResults(data.results || []);
    }
    catch(e){setError(e instanceof Error?e.message:"ค้นหาไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const openResult = async (doc:Doc) => {
    setBusy(true); setError("");
    try {
      const response = await fetch(base+"/api/documents/"+encodeURIComponent(doc.id)+"/content",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
      if(!response.ok) {
        const payload=await response.json().catch(()=>({}));
        throw new Error(payload.error || "เปิดไฟล์ไม่สำเร็จ");
      }
      const source=await response.blob();
      const blob=new Blob([source],{type:doc.mime_type || source.type || "application/octet-stream"});
      const url=URL.createObjectURL(blob);
      setPreview(old=>{if(old)URL.revokeObjectURL(old.url);return {doc,url};});
    } catch(e) { setError(e instanceof Error?e.message:"เปิดไฟล์ไม่สำเร็จ"); }
    finally { setBusy(false); }
  };

  const closePreview = () => setPreview(old=>{if(old)URL.revokeObjectURL(old.url);return null;});

  useEffect(()=>()=>{if(preview)URL.revokeObjectURL(preview.url);},[preview]);

  const createTag = async () => {
    if(!tagName.trim()) return;
    setBusy(true); setError("");
    try { await request("/api/archive/tags",{method:"POST",body:JSON.stringify({name:tagName,color:tagColor})}); setTagName(""); await refresh(); }
    catch(e){setError(e instanceof Error?e.message:"สร้างป้ายกำกับไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const applyTags = async (doc:Doc) => {
    setBusy(true); setError("");
    try {
      const current = await request<{tags:Tag[]}>("/api/archive/tags");
      const ids = current.tags.filter(t=>(doc.tags || "").split(", ").includes(t.name)).map(t=>t.id);
      const next = selectedTagsByDoc[doc.id] ?? ids;
      await request("/api/archive/documents/"+encodeURIComponent(doc.id)+"/tags",{method:"PUT",body:JSON.stringify({tagIds:next})});
      await refresh();
      setResults(old=>old.map(item=>item.id===doc.id?{...item,tags:tags.filter(t=>next.includes(t.id)).map(t=>t.name).join(", ")}:item));
    } catch(e){setError(e instanceof Error?e.message:"บันทึกป้ายกำกับไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const createShare = async () => {
    if(!selectedDoc) {setError("เลือกไฟล์ก่อนสร้างลิงก์");return;}
    setBusy(true); setError(""); setCreatedShare(null);
    try {
      const data=await request<{share:{url:string;expiresAt:string}}>("/api/archive/shares",{method:"POST",body:JSON.stringify({documentId:selectedDoc,expiresInHours:Number(expiry),password:sharePassword,allowDownload})});
      setCreatedShare(data.share); setSharePassword(""); await refresh();
    } catch(e){setError(e instanceof Error?e.message:"สร้างลิงก์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const revoke = async (id:string) => {
    if(!window.confirm("เพิกถอนลิงก์นี้หรือไม่ ผู้ที่มีลิงก์จะเปิดไฟล์ไม่ได้อีก")) return;
    setBusy(true); setError("");
    try { await request("/api/archive/shares/"+encodeURIComponent(id),{method:"DELETE"}); await refresh(); }
    catch(e){setError(e instanceof Error?e.message:"เพิกถอนลิงก์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };


  const createUploadRequest = async () => {
    if(!requestTitle.trim()) {setError("กรุณาตั้งชื่อคำขอรับไฟล์");return;}
    setBusy(true);setError("");setCreatedUploadRequest(null);
    try{
      const data=await request<{uploadRequest:{url:string;expiresAt:string}}>("/api/archive/upload-requests",{method:"POST",body:JSON.stringify({title:requestTitle,description:requestDescription,folderId:requestFolder||null,expiresInHours:Number(requestExpiry)})});
      setCreatedUploadRequest(data.uploadRequest);setRequestTitle("");setRequestDescription("");await refresh();
    }catch(e){setError(e instanceof Error?e.message:"สร้างลิงก์รับไฟล์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };
  const changeUploadRequest = async (id:string,action:"close"|"reopen") => {
    setBusy(true);setError("");
    try{await request("/api/archive/upload-requests/"+encodeURIComponent(id)+"/"+action,{method:"POST"});await refresh();}
    catch(e){setError(e instanceof Error?e.message:"เปลี่ยนสถานะคำขอไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const activeDocs = useMemo(()=>documents,[documents]);
  const storageDifference = storage && analytics ? storage.usedBytes - analytics.summary.bytes : null;
  return <main className="archive-intelligence">
    <header className="archive-tool-header">
      <div><a href="/" style={{color:"inherit",textDecoration:"none",fontSize:13}}>← กลับคลังเอกสาร</a><h1 style={{fontSize:28,margin:"10px 0 4px"}}>เครื่องมือจัดการคลัง</h1><p style={{margin:0,opacity:.68}}>ค้นหา จัดหมวดหมู่ ตรวจสอบกิจกรรม วิเคราะห์พื้นที่ และควบคุมลิงก์แชร์</p></div>
      <button className="papra-button" type="button" onClick={()=>void refresh()} disabled={busy}>↻ รีเฟรชข้อมูล</button>
    </header>
    <section className="archive-tool-content">
      <nav className="archive-tool-tabs" aria-label="เครื่องมือคลัง">
        {tabs.map(item=><button key={item} type="button" className={"archive-tool-tab "+(tab===item?"is-active":"")} onClick={()=>setTab(item)}>{item}</button>)}
      </nav>
      {error && <p role="alert" style={{padding:12,borderRadius:10,background:"#fff0ed",color:"#9b3528"}}>{error}</p>}
      {tab==="ค้นหา" && <section className="papra-card" style={{padding:20,borderRadius:16,background:"white"}}>
        <h2 style={{marginTop:0}}>ค้นหาเอกสาร</h2><p style={{opacity:.7}}>ค้นจากชื่อไฟล์ ประเภท MIME และป้ายกำกับ พร้อมรองรับข้อความที่มีการจัดทำดัชนีไว้</p>
        <form onSubmit={e=>{e.preventDefault();void search();}} style={{display:"grid",gap:10}}>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ค้นหาชื่อ เนื้อหา ป้ายกำกับ หรือโฟลเดอร์..." style={{flex:"1 1 260px",padding:12,border:"1px solid #ddd",borderRadius:9}}/><button className="papra-button papra-primary" disabled={busy}>ค้นหา</button></div>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:8}}>
            <select aria-label="ประเภทไฟล์" value={kindFilter} onChange={e=>setKindFilter(e.target.value)} style={{padding:9,border:"1px solid #ddd",borderRadius:8}}><option value="">ทุกประเภท</option><option value="PDF">PDF</option><option value="Excel">Excel</option><option value="Word">Word</option><option value="รูปภาพ">รูปภาพ</option><option value="อื่นๆ">อื่นๆ</option></select>
            <input aria-label="นามสกุลไฟล์" value={extensionFilter} onChange={e=>setExtensionFilter(e.target.value)} placeholder="นามสกุล เช่น pdf" style={{padding:9,border:"1px solid #ddd",borderRadius:8}}/>
            <input aria-label="ตั้งแต่วันที่" type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} style={{padding:9,border:"1px solid #ddd",borderRadius:8}}/>
            <input aria-label="ถึงวันที่" type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} style={{padding:9,border:"1px solid #ddd",borderRadius:8}}/>
            <input aria-label="ขนาดขั้นต่ำ MB" type="number" min="0" step="0.1" value={minSizeMb} onChange={e=>setMinSizeMb(e.target.value)} placeholder="ขนาดขั้นต่ำ MB" style={{padding:9,border:"1px solid #ddd",borderRadius:8}}/>
            <input aria-label="ขนาดสูงสุด MB" type="number" min="0" step="0.1" value={maxSizeMb} onChange={e=>setMaxSizeMb(e.target.value)} placeholder="ขนาดสูงสุด MB" style={{padding:9,border:"1px solid #ddd",borderRadius:8}}/>
          </div>
        </form>
        <div style={{marginTop:16,display:"grid",gap:8}}>{results.map(doc=><article key={doc.id} style={{padding:12,border:"1px solid #e7e7e2",borderRadius:10,display:"grid",gap:8}}>
          <strong>{doc.name}</strong><small style={{opacity:.65}}>{doc.kind} · {bytesLabel(doc.size_bytes)} · {doc.tags || "ไม่มีป้ายกำกับ"}</small>
          <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}><select aria-label={"ป้ายกำกับของ "+doc.name} multiple value={selectedTagsByDoc[doc.id] ?? tags.filter(t=>(doc.tags || "").split(", ").includes(t.name)).map(t=>t.id)} onChange={e=>setSelectedTagsByDoc(old=>({...old,[doc.id]:Array.from(e.target.selectedOptions,o=>o.value)}))} style={{minWidth:220,padding:8,border:"1px solid #ddd",borderRadius:8}}>{tags.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select><button className="papra-button" type="button" onClick={()=>void applyTags(doc)} disabled={busy}>บันทึกป้ายกำกับ</button><button className="papra-button" type="button" onClick={()=>void openResult(doc)} disabled={busy}>ดูตัวอย่าง</button></div>
        </article>)}</div>
      </section>}
      {tab==="ป้ายกำกับ" && <section style={{padding:20,borderRadius:16,background:"white"}}><h2 style={{marginTop:0}}>ป้ายกำกับอัจฉริยะ</h2><p style={{opacity:.7}}>ป้ายกำกับช่วยจัดกลุ่มเอกสารข้ามโฟลเดอร์ โดยไม่ต้องย้ายไฟล์ต้นฉบับ</p>
        <div style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:18}}><input value={tagName} onChange={e=>setTagName(e.target.value)} placeholder="ชื่อป้ายกำกับใหม่" style={{padding:10,border:"1px solid #ddd",borderRadius:8}}/><input aria-label="สีป้ายกำกับ" type="color" value={tagColor} onChange={e=>setTagColor(e.target.value)}/><button className="papra-button papra-primary" type="button" onClick={()=>void createTag()} disabled={busy||!tagName.trim()}>＋ สร้างป้ายกำกับ</button></div>
        <div style={{display:"grid",gap:8}}>{tags.map(t=><div key={t.id} style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:12,border:"1px solid #eee",borderRadius:9}}><span><i style={{display:"inline-block",width:10,height:10,borderRadius:99,background:t.color,marginRight:9}}/>{t.name}</span><small>{t.file_count||0} ไฟล์ <button className="papra-button" type="button" onClick={async()=>{if(window.confirm("ลบป้ายกำกับ "+t.name+"?")){await request("/api/archive/tags/"+t.id,{method:"DELETE"});await refresh();}}}>ลบ</button></small></div>)}</div>
      </section>}
      {tab==="กิจกรรม" && <section style={{padding:20,borderRadius:16,background:"white"}}><h2 style={{marginTop:0}}>ประวัติการใช้งาน</h2><div style={{display:"grid",gap:10}}>{activity.map(item=><article key={item.id} style={{display:"flex",justifyContent:"space-between",gap:12,borderBottom:"1px solid #eee",paddingBottom:10}}><div><strong>{item.document_name}</strong><div style={{opacity:.68,fontSize:13}}>{actionLabel[item.action]||item.action}</div></div><time style={{fontSize:12,opacity:.65}}>{new Date(item.created_at).toLocaleString("th-TH")}</time></article>)}{!activity.length&&<p>ยังไม่มีประวัติการใช้งาน</p>}</div></section>}
      {tab==="พื้นที่จัดเก็บ" && analytics && <section style={{display:"grid",gap:14}}>
        <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))",gap:12}}>
          {[
            {label:"ไฟล์ที่ยังอยู่ในคลัง (D1)",value:analytics.summary.files.toLocaleString("th-TH")},
            {label:"ขนาดไฟล์ปัจจุบัน (D1)",value:bytesLabel(analytics.summary.bytes)},
            {label:"พื้นที่ใน B2 รวมทุกเวอร์ชัน",value:storage?bytesLabel(storage.usedBytes):"อ่านไม่ได้"},
            {label:"เวอร์ชันที่เก็บใน B2",value:storage?storage.fileVersions.toLocaleString("th-TH"):"—"},
            {label:"ขนาดเฉลี่ยต่อไฟล์ (D1)",value:bytesLabel(analytics.summary.average_bytes)},
            {label:"ไฟล์ปัจจุบันที่ใหญ่ที่สุด (D1)",value:bytesLabel(analytics.summary.largest_bytes)},
            {label:"ส่วนต่าง B2 − D1",value:storageDifference===null?"—":signedBytesLabel(storageDifference)},
          ].map(x=><article key={x.label} style={{background:"white",padding:18,borderRadius:14}}><small style={{opacity:.65}}>{x.label}</small><h2 style={{margin:"8px 0 0",fontSize:22}}>{x.value}</h2></article>)}
        </div>
        <article style={{background:"white",padding:20,borderRadius:14}}>
          <h2 style={{marginTop:0}}>ข้อมูลพื้นที่จัดเก็บ</h2>
          <p style={{margin:"8px 0",lineHeight:1.7}}>D1 แสดงเฉพาะไฟล์ที่ยังอยู่ในคลังและใช้คำนวณประเภทไฟล์/ไฟล์ใหญ่ที่สุด ส่วน B2 แสดงขนาด Object ที่ยังเก็บอยู่ทั้งหมด รวมเวอร์ชันเก่าที่ยังไม่ถูกลบ จึงไม่จำเป็นต้องมีตัวเลขเท่ากัน</p>
          {storageError ? <div role="alert" style={{padding:12,borderRadius:10,background:"#fff0ed",color:"#9b3528"}}><strong>เชื่อมต่อ B2 เพื่ออ่านพื้นที่ไม่สำเร็จ</strong><p style={{margin:"6px 0 0"}}>{storageError}</p><small>ข้อมูล D1 ด้านล่างยังแสดงได้ แต่ตัวเลขพื้นที่ B2 จะไม่ถูกแทนด้วยค่าประมาณ</small></div>
          : storage ? <div style={{padding:12,borderRadius:10,background:"#edf4ee"}}><strong>อ่านข้อมูล B2 สำเร็จ</strong><p style={{margin:"6px 0"}}>Bucket: {storage.bucketName || "backupmilky-files"} · ใช้ {storage.freeUsagePercent}% ของโควตาฟรี · เหลือ {bytesLabel(storage.freeRemainingBytes)}</p><small>ตรวจวัดล่าสุด {new Date(storage.measuredAt).toLocaleString("th-TH")}</small></div>
          : <p role="status">กำลังรอข้อมูลพื้นที่จาก B2…</p>}
          {storageDifference!==null && <p style={{marginBottom:0,lineHeight:1.7}}>
            {storageDifference>0
              ? <>B2 มากกว่า D1 อยู่ <strong>{bytesLabel(storageDifference)}</strong> ส่วนต่างนี้อาจมาจากเวอร์ชันเก่าหรือ Object ที่ไม่อยู่ในรายการไฟล์ปัจจุบัน ไม่ได้แปลว่าเป็นไฟล์ขยะทั้งหมด และระบบจะไม่ลบให้อัตโนมัติ</>
              : storageDifference<0
                ? <>D1 มากกว่า B2 อยู่ <strong>{bytesLabel(Math.abs(storageDifference))}</strong> ควรตรวจสอบการอ้างอิงไฟล์กับ Object ใน B2 ก่อนดำเนินการลบหรือซ่อมข้อมูล</>
                : <>ยอดรวม B2 และ D1 ตรงกัน ณ เวลาที่วัด แต่ยังไม่ใช่หลักฐานยืนยันว่า Object ทุกชิ้นจับคู่กับรายการใน D1 ครบถ้วน</>}
          </p>}
        </article>
        <article style={{background:"white",padding:20,borderRadius:14}}>
          <h2 style={{marginTop:0}}>แยกตามประเภทไฟล์ปัจจุบัน (D1)</h2>
          {analytics.kinds.map(k=><div key={k.kind} style={{display:"grid",gridTemplateColumns:"90px 1fr auto",gap:10,alignItems:"center",margin:"12px 0"}}><strong>{k.kind}</strong><div style={{height:9,background:"#eee",borderRadius:10,overflow:"hidden"}}><div style={{height:"100%",width:(analytics.summary.bytes?Math.min(100,k.bytes/analytics.summary.bytes*100):0)+"%",background:"#78927B"}}/></div><small>{bytesLabel(k.bytes)} · {k.files} ไฟล์</small></div>)}
        </article>
        <article style={{background:"white",padding:20,borderRadius:14}}>
          <h2 style={{marginTop:0}}>ไฟล์ปัจจุบันที่ใช้พื้นที่มาก (D1)</h2>
          {analytics.largest.map(d=><div key={d.id} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"9px 0",borderBottom:"1px solid #eee"}}><span>{d.name}</span><strong>{bytesLabel(d.size_bytes)}</strong></div>)}
          <p style={{opacity:.65,fontSize:13}}>พื้นที่ส่วนนี้คำนวณจากรายการไฟล์ปัจจุบันใน D1 ไม่ใช่ยอดใช้พื้นที่รวมของ B2</p>
          <h3>ตรวจพบไฟล์ซ้ำในข้อมูลปัจจุบัน</h3>
          <p>พื้นที่ที่อาจประหยัดได้ประมาณ <strong>{bytesLabel(analytics.potentialDuplicateBytes)}</strong> โดยนับเฉพาะสำเนาส่วนเกินใน D1 เท่านั้น ไม่ได้ลบไฟล์หรือเปลี่ยนแปลงข้อมูล</p>
          {analytics.duplicateGroups.map(group=><div key={group.sha256} style={{display:"flex",justifyContent:"space-between",gap:12,padding:"8px 0",borderBottom:"1px solid #eee"}}><span>{group.copies} สำเนา</span><strong>{bytesLabel(group.bytes)} รวม</strong></div>)}
          {!analytics.duplicateGroups.length&&<small>ไม่พบไฟล์ซ้ำในคลังปัจจุบัน</small>}
        </article>
      </section>}
      {tab==="แชร์ไฟล์" && <div className="archive-tool-share">
        <div className="archive-tool-share-intro">
          <div><span className="archive-tool-eyebrow">SHARING CENTER</span><h2>แชร์และรับเอกสาร</h2><p>จัดการลิงก์ส่งต่อไฟล์ และเปิดช่องทางให้คนนอกส่งเอกสารเข้าคลังอย่างปลอดภัย</p></div>
          <div className="archive-tool-share-limit"><span>ขนาดรับไฟล์สูงสุด</span><strong>20 MB</strong><small>ต่อไฟล์ · ลิงก์รับไฟล์มีวันหมดอายุ</small></div>
        </div>
        <div className="archive-tool-share-forms">
          <article className="archive-tool-panel">
            <div className="archive-tool-panel-heading"><span className="archive-tool-panel-icon">↗</span><div><h3>สร้างลิงก์แชร์เอกสาร</h3><p>เลือกไฟล์ที่ต้องการให้ผู้อื่นเปิดดู</p></div></div>
            <div className="archive-tool-form-grid">
              <label className="archive-tool-field archive-tool-field-wide">เอกสารที่ต้องการแชร์
                <select value={selectedDoc} onChange={e=>setSelectedDoc(e.target.value)}><option value="">เลือกไฟล์จากคลัง</option>{activeDocs.map(d=><option key={d.id} value={d.id}>{d.name}</option>)}</select>
              </label>
              <label className="archive-tool-field">ลิงก์ใช้งานได้
                <select value={expiry} onChange={e=>setExpiry(e.target.value)}><option value="1">1 ชั่วโมง</option><option value="24">24 ชั่วโมง</option><option value="72">3 วัน</option><option value="168">7 วัน</option><option value="720">30 วัน</option></select>
              </label>
              <label className="archive-tool-field">รหัสผ่าน (ไม่บังคับ)
                <input type="password" autoComplete="new-password" value={sharePassword} onChange={e=>setSharePassword(e.target.value)} placeholder="ตั้งรหัสผ่านอย่างน้อย 8 ตัวอักษร"/>
              </label>
            </div>
            <label className="archive-tool-check"><input type="checkbox" checked={allowDownload} onChange={e=>setAllowDownload(e.target.checked)}/><span><strong>อนุญาตให้ดาวน์โหลด</strong><small>ปิดไว้เพื่อให้ผู้รับเปิดดูอย่างเดียว</small></span></label>
            <div className="archive-tool-form-actions"><button className="papra-button papra-primary" type="button" onClick={()=>void createShare()} disabled={busy||!selectedDoc}>สร้างลิงก์แชร์</button></div>
            {createdShare&&<div className="archive-tool-created" role="status"><div><strong>สร้างลิงก์แชร์เรียบร้อย</strong><small>หมดอายุ {new Date(createdShare.expiresAt).toLocaleString("th-TH")}</small></div><div className="archive-tool-copy-row"><input readOnly value={createdShare.url} aria-label="ลิงก์แชร์ที่สร้างแล้ว"/><button className="papra-button" type="button" onClick={()=>void navigator.clipboard.writeText(createdShare.url)}>คัดลอก</button></div></div>}
          </article>
          <article className="archive-tool-panel archive-tool-panel-receive">
            <div className="archive-tool-panel-heading"><span className="archive-tool-panel-icon is-green">↓</span><div><h3>สร้างลิงก์รับไฟล์จากคนนอก</h3><p>ผู้ส่งอัปโหลดเข้าโฟลเดอร์ที่กำหนดได้ โดยไม่เห็นไฟล์อื่นในคลัง</p></div></div>
            <div className="archive-tool-form-grid">
              <label className="archive-tool-field archive-tool-field-wide">ชื่อคำขอ
                <input value={requestTitle} onChange={e=>setRequestTitle(e.target.value)} maxLength={100} placeholder="เช่น ส่งเอกสารประกอบการสมัคร"/>
              </label>
              <label className="archive-tool-field archive-tool-field-wide">รายละเอียดสำหรับผู้ส่ง
                <textarea value={requestDescription} onChange={e=>setRequestDescription(e.target.value)} maxLength={500} rows={2} placeholder="ระบุเอกสารที่ต้องการ หรือคำแนะนำเพิ่มเติม"/>
              </label>
              <label className="archive-tool-field">จัดเก็บลงโฟลเดอร์
                <select value={requestFolder} onChange={e=>setRequestFolder(e.target.value)}><option value="">คลังหลัก</option>{folders.map(folder=><option key={folder.id} value={folder.id}>{folder.name}</option>)}</select>
              </label>
              <label className="archive-tool-field">ลิงก์หมดอายุ
                <select value={requestExpiry} onChange={e=>setRequestExpiry(e.target.value)}><option value="1">1 ชั่วโมง</option><option value="24">24 ชั่วโมง</option><option value="72">3 วัน</option><option value="168">7 วัน</option><option value="720">30 วัน</option></select>
              </label>
            </div>
            <div className="archive-tool-form-actions"><button className="papra-button papra-primary" type="button" onClick={()=>void createUploadRequest()} disabled={busy||!requestTitle.trim()}>＋ สร้างลิงก์รับไฟล์</button><span className="archive-tool-inline-note">จำกัดไม่เกิน 20 MB ต่อไฟล์</span></div>
            {createdUploadRequest&&<div className="archive-tool-created" role="status"><div><strong>สร้างลิงก์รับไฟล์แล้ว</strong><small>หมดอายุ {new Date(createdUploadRequest.expiresAt).toLocaleString("th-TH")}</small></div><div className="archive-tool-copy-row"><input readOnly value={createdUploadRequest.url} aria-label="ลิงก์รับไฟล์ที่สร้างแล้ว"/><button className="papra-button" type="button" onClick={()=>void navigator.clipboard.writeText(createdUploadRequest.url)}>คัดลอก</button></div></div>}
          </article>
        </div>
        <div className="archive-tool-lists">
          <article className="archive-tool-panel">
            <div className="archive-tool-panel-heading archive-tool-list-heading"><div><h3>ลิงก์แชร์เอกสาร</h3><p>{shares.length} รายการ · ผู้รับเปิดดูเอกสารที่เลือก</p></div><span className="archive-tool-count">{shares.length}</span></div>
            <div className="archive-tool-list">{shares.map(s=><div className="archive-tool-list-row" key={s.id}><span className="archive-tool-file-icon">↗</span><div className="archive-tool-list-copy"><strong title={s.document_name}>{s.document_name}</strong><small>หมดอายุ {new Date(s.expires_at).toLocaleString("th-TH")} · เปิด {s.access_count} ครั้ง · {s.password_protected?"มีรหัสผ่าน":"ไม่มีรหัสผ่าน"} · {s.allow_download?"ดาวน์โหลดได้":"ดูอย่างเดียว"}</small></div><span className={"archive-tool-status "+(s.revoked_at?"is-muted":new Date(s.expires_at).getTime()<=Date.now()?"is-expired":"is-active")}>{s.revoked_at?"เพิกถอนแล้ว":new Date(s.expires_at).getTime()<=Date.now()?"หมดอายุ":"ใช้งานอยู่"}</span>{!s.revoked_at&&new Date(s.expires_at).getTime()>Date.now()&&<button className="papra-button archive-tool-danger-button" type="button" onClick={()=>void revoke(s.id)} disabled={busy}>เพิกถอน</button>}</div>)}{!shares.length&&<div className="archive-tool-empty"><span>↗</span><strong>ยังไม่มีลิงก์แชร์</strong><small>สร้างลิงก์จากแบบฟอร์มด้านบน</small></div>}</div>
          </article>
          <article className="archive-tool-panel">
            <div className="archive-tool-panel-heading archive-tool-list-heading"><div><h3>ลิงก์รับไฟล์จากบุคคลภายนอก</h3><p>{uploadRequests.length} รายการ · ไฟล์ที่ส่งเข้าจะถูกบันทึกในคลังของคุณ</p></div><span className="archive-tool-count">{uploadRequests.length}</span></div>
            <div className="archive-tool-list">{uploadRequests.map(item=>{const expired=new Date(item.expires_at).getTime()<=Date.now();const closed=!!item.closed_at;return <div className="archive-tool-list-row" key={item.id}><span className="archive-tool-file-icon is-green">↓</span><div className="archive-tool-list-copy"><strong title={item.title}>{item.title}</strong><small>{item.folder_id?(folders.find(f=>f.id===item.folder_id)?.name||"โฟลเดอร์"):"คลังหลัก"} · รับแล้ว {item.upload_count} ไฟล์ · หมดอายุ {new Date(item.expires_at).toLocaleString("th-TH")}{item.description?" · "+item.description:""}</small></div><span className={"archive-tool-status "+(closed||expired?"is-muted":"is-active")}>{closed?"ปิดรับแล้ว":expired?"หมดอายุ":"เปิดรับอยู่"}</span>{!expired&&<button className="papra-button" type="button" onClick={()=>void changeUploadRequest(item.id,closed?"reopen":"close")} disabled={busy}>{closed?"เปิดรับอีกครั้ง":"ปิดรับไฟล์"}</button>}</div>})}{!uploadRequests.length&&<div className="archive-tool-empty"><span>↓</span><strong>ยังไม่มีลิงก์รับไฟล์</strong><small>สร้างลิงก์เพื่อให้ลูกค้าหรือบุคคลภายนอกส่งเอกสาร</small></div>}</div>
          </article>
        </div>
      </div>}
    </section>
      {preview && <div role="dialog" aria-modal="true" onClick={closePreview} style={{position:"fixed",inset:0,zIndex:200,background:"#111b",display:"grid",placeItems:"center",padding:16}}>
        <div onClick={e=>e.stopPropagation()} style={{width:"min(1000px,100%)",height:"85vh",background:"white",borderRadius:16,display:"flex",flexDirection:"column",overflow:"hidden"}}>
          <header style={{display:"flex",justifyContent:"space-between",padding:14,borderBottom:"1px solid #eee"}}><strong>{preview.doc.name}</strong><button type="button" onClick={closePreview}>ปิด</button></header>
          <div style={{flex:1,minHeight:0,padding:12}}>
            {preview.doc.mime_type?.startsWith("image/") ? <img src={preview.url} alt={preview.doc.name} style={{maxWidth:"100%",maxHeight:"100%",objectFit:"contain"}}/> : preview.doc.mime_type==="application/pdf" ? <iframe title={preview.doc.name} src={preview.url} style={{width:"100%",height:"100%",border:0}}/> : <a href={preview.url} target="_blank" rel="noreferrer">เปิดไฟล์ในแท็บใหม่</a>}
          </div>
        </div>
      </div>}
  </main>;
}
