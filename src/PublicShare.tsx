import { lazy, Suspense, useEffect, useState } from "react";
import { getApiBaseUrl } from "./lib/auth-api";
import { fileExtension, parseCsvRows, readTextBlob, TextPreview } from "./TextPreview";
import DOMPurify from "dompurify";
import { useBackupmilkyTheme } from "./lib/useBackupmilkyTheme";

const PdfPreview = lazy(() => import("./PdfPreview"));
const ExcelPreview = lazy(() => import("./ExcelPreview"));
const ImagePreview = lazy(() => import("./ImagePreview"));
const MediaPreview = lazy(() => import("./MediaPreview"));

type ShareInfo = { name:string; mimeType:string; size:number; expiresAt:string; passwordRequired:boolean; allowDownload:boolean };
type ShareBlockedReason = "share_revoked" | "share_expired" | "share_unavailable" | "share_not_found" | "";
const sizeLabel=(n:number)=>n<1024?n+" B":n<1024*1024?(n/1024).toFixed(1)+" KB":(n/1024/1024).toFixed(1)+" MB";
const textExtensions = new Set(["txt","md","csv","tsv","json","xml","html","htm","yaml","yml","log","ini","conf","sql","env"]);
const imageExtensions = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg|heic|heif|tif?f)$/i;
const mediaExtensions = /\.(?:mp4|webm|mov|m4v|ogv|mp3|wav|ogg|m4a|aac|flac)$/i;

export default function PublicShare() {
  const base=getApiBaseUrl();
  const { darkMode, cycleTheme, themeLabel } = useBackupmilkyTheme();
  const token=window.location.pathname.split("/").filter(Boolean).at(-1)||"";
  const [share,setShare]=useState<ShareInfo|null>(null);
  const [password,setPassword]=useState("");
  const [accessToken,setAccessToken]=useState("");
  const [error,setError]=useState("");
  const [blockedReason,setBlockedReason]=useState<ShareBlockedReason>("");
  const [busy,setBusy]=useState(true);
  const [fileUrl,setFileUrl]=useState("");
  const [fileBlob,setFileBlob]=useState<Blob|null>(null);
  const [textContent,setTextContent]=useState<string|null>(null);
  const [tableRows,setTableRows]=useState<string[][]>([]);
  const [wordHtml,setWordHtml]=useState("");
  const [downloading,setDownloading]=useState(false);

  const markBlocked=(payload: {code?:string})=>{
    if(["share_revoked","share_expired","share_unavailable","share_not_found"].includes(payload.code||"")) setBlockedReason(payload.code as ShareBlockedReason);
  };

  useEffect(()=>{
    let alive=true;
    void (async()=>{
      try {
        const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token),{cache:"no-store"});
        const payload=await response.json();
        if(!response.ok){markBlocked(payload);throw new Error(payload.error||"ลิงก์นี้ไม่สามารถใช้งานได้");}
        if(alive)setShare(payload.share);
      } catch(e){if(alive)setError(e instanceof Error?e.message:"เปิดลิงก์ไม่สำเร็จ");}
      finally{if(alive)setBusy(false);}
    })();
    return ()=>{alive=false;};
  },[base,token]);

  useEffect(()=>()=>{if(fileUrl)URL.revokeObjectURL(fileUrl);},[fileUrl]);

  const openFile=async (access=accessToken)=>{
    setBusy(true);setError("");
    try {
      const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token)+"/content",{headers:access?{Authorization:"Bearer "+access}:{},cache:"no-store"});
      if(!response.ok){const payload=await response.json().catch(()=>({}));markBlocked(payload);throw new Error(payload.error||"เปิดไฟล์ไม่สำเร็จ");}
      const blob=await response.blob();
      const next=URL.createObjectURL(blob);
      setFileBlob(blob);
      setFileUrl(old=>{if(old)URL.revokeObjectURL(old);return next;});
      const ext=fileExtension(share?.name||"");
      if(textExtensions.has(ext)){
        const text=await readTextBlob(blob);
        setTextContent(text);
        setTableRows(ext==="csv"||ext==="tsv"?parseCsvRows(text):[]);
        setWordHtml("");
      } else if(ext==="docx"){
        const mammoth=await import("mammoth");
        const result=await mammoth.convertToHtml({arrayBuffer:await blob.arrayBuffer()});
        setWordHtml(DOMPurify.sanitize(result.value));
        setTextContent(null);
        setTableRows([]);
      } else {
        setTextContent(null);
        setTableRows([]);
        setWordHtml("");
      }
    } catch(e){setError(e instanceof Error?e.message:"เปิดไฟล์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const unlock=async()=>{
    setBusy(true);setError("");
    try {
      const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token)+"/unlock",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password}),cache:"no-store"});
      const payload=await response.json();
      if(!response.ok){markBlocked(payload);throw new Error(payload.error||"รหัสผ่านไม่ถูกต้อง");}
      setAccessToken(payload.accessToken);
      await openFile(payload.accessToken);
    } catch(e){setError(e instanceof Error?e.message:"ปลดล็อกไม่สำเร็จ");setBusy(false);}
  };

  const downloadFile=async()=>{
    if(!share?.allowDownload)return;
    setDownloading(true);setError("");
    try{
      const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token)+"/content?download=1",{headers:accessToken?{Authorization:"Bearer "+accessToken}:{},cache:"no-store"});
      if(!response.ok){const payload=await response.json().catch(()=>({}));markBlocked(payload);throw new Error(payload.error||"ดาวน์โหลดไฟล์ไม่สำเร็จ");}
      const blob=await response.blob();
      const url=URL.createObjectURL(blob);
      const anchor=document.createElement("a");
      anchor.href=url;anchor.download=share.name;document.body.appendChild(anchor);anchor.click();anchor.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    }catch(e){setError(e instanceof Error?e.message:"ดาวน์โหลดไฟล์ไม่สำเร็จ");}
    finally{setDownloading(false);}
  };

  const ext=fileExtension(share?.name||"");
  const isImage=Boolean(share?.mimeType.startsWith("image/")||imageExtensions.test(share?.name||""));
  const isPdf=share?.mimeType==="application/pdf"||ext==="pdf";
  const isExcel=["xlsx","xlsm"].includes(ext);
  const isMedia=Boolean(share?.mimeType.startsWith("video/")||share?.mimeType.startsWith("audio/")||mediaExtensions.test(share?.name||""));
  const isText=textExtensions.has(ext);
  const isWord=ext==="docx";
  const previewSupported=isImage||isPdf||isExcel||isMedia||isText||isWord;
  const mimeType=share?.mimeType||fileBlob?.type||"application/octet-stream";

  return <main className="papra-app papra-public-page" data-theme={darkMode ? "dark" : "light"} style={{minHeight:"100vh",padding:"clamp(16px,3vw,32px)",background:"var(--bg)",color:"var(--ink)"}}>
    <section className="papra-public-card" style={{width:"min(1100px,100%)",margin:"0 auto",background:"var(--panel)",border:"1px solid var(--line)",borderRadius:18,padding:"clamp(18px,3vw,32px)",boxShadow:"0 12px 40px #1f2c2010"}}>
      <div className="papra-public-brand-row"><div className="papra-public-brand">BACKUPMILKY <span>SECURE SHARE</span></div><button className="papra-icon-button papra-theme-control" type="button" onClick={cycleTheme} aria-label={"ธีมเว็บไซต์: "+themeLabel+" (กดเพื่อเปลี่ยน)"} title={"ธีมเว็บไซต์: "+themeLabel+" · กดเพื่อเปลี่ยน"}>{darkMode ? "☀" : "☾"}</button></div>
      {blockedReason?<div role="alert" style={{minHeight:"min(62vh,560px)",display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",textAlign:"center",padding:"clamp(22px,6vw,64px) 16px"}}>
        <svg width="112" height="112" viewBox="0 0 112 112" fill="none" aria-hidden="true" style={{marginBottom:22}}>
          <path d="M31 10h34l20 20v68a5 5 0 0 1-5 5H31a5 5 0 0 1-5-5V15a5 5 0 0 1 5-5Z" fill="#FCEDEA" stroke="#C86B5D" strokeWidth="3.5" strokeLinejoin="round"/>
          <path d="M65 11v19h19" stroke="#C86B5D" strokeWidth="3.5" strokeLinejoin="round"/>
          <path d="m43 53 25 25m0-25L43 78" stroke="#B94D42" strokeWidth="6" strokeLinecap="round"/>
          <path d="M17 34 10 27m85 58 7 7M17 88l-7 7" stroke="#D99A91" strokeWidth="3" strokeLinecap="round"/>
        </svg>
        <h1 style={{fontSize:"clamp(28px,5vw,42px)",lineHeight:1.2,margin:"0 0 14px",color:"var(--danger)",fontWeight:850}}>
          {blockedReason==="share_revoked"?"เจ้าของไฟล์ปิดสิทธิ์การเข้าถึงแล้ว":blockedReason==="share_expired"?"ลิงก์นี้หมดอายุแล้ว":blockedReason==="share_unavailable"?"ไฟล์นี้ไม่พร้อมให้ใช้งาน":"ไม่พบลิงก์ไฟล์นี้"}
        </h1>
        <p style={{fontSize:"clamp(16px,2.5vw,20px)",lineHeight:1.65,color:"var(--mute)",maxWidth:560,margin:"0 auto 12px"}}>
          {blockedReason==="share_revoked"?"เจ้าของคลังได้ระงับลิงก์นี้ ทำให้ไม่สามารถเปิดดูตัวอย่างหรือดาวน์โหลดไฟล์ได้":blockedReason==="share_expired"?"ระยะเวลาแชร์สิ้นสุดลงแล้ว จึงไม่สามารถเปิดดูหรือดาวน์โหลดไฟล์นี้ได้":blockedReason==="share_unavailable"?"ไฟล์ต้นฉบับถูกนำออกจากคลังหรือไม่พร้อมให้บริการในขณะนี้":"ลิงก์อาจไม่ถูกต้อง ถูกลบ หรือไม่มีอยู่ในระบบแล้ว"}
        </p>
        <div style={{marginTop:10,padding:"11px 16px",borderRadius:10,background:"var(--danger-soft)",color:"var(--danger)",fontSize:14,fontWeight:700}}>ไม่สามารถดูตัวอย่างและดาวน์โหลดไฟล์ได้</div>
      </div>:busy&&!share?<p>กำลังตรวจสอบลิงก์…</p>:error&&!share?<><h1>เปิดลิงก์ไม่ได้</h1><p role="alert">{error}</p></>:share&&<>
        <h1 style={{fontSize:26,margin:"12px 0",overflowWrap:"anywhere"}}>{share.name}</h1>
        <p style={{color:"var(--mute)",marginTop:0}}>{sizeLabel(share.size)} · ลิงก์หมดอายุ {new Date(share.expiresAt).toLocaleString("th-TH")}</p>
        {share.passwordRequired&&!accessToken&&!fileUrl&&<div style={{display:"grid",gap:10,maxWidth:380}}><label htmlFor="share-password">ลิงก์นี้มีรหัสผ่าน</label><input id="share-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void unlock();}} placeholder="กรอกรหัสผ่าน" style={{padding:12,border:"1px solid var(--line)",background:"var(--panel)",color:"var(--ink)",borderRadius:9}}/><button className="papra-button papra-primary" onClick={()=>void unlock()} disabled={busy||!password}>ปลดล็อกและดูตัวอย่าง</button></div>}
        {!share.passwordRequired&&!fileUrl&&<button className="papra-button papra-primary" onClick={()=>void openFile()} disabled={busy}>ดูตัวอย่างไฟล์</button>}
        {busy&&share&&<p role="status">กำลังเตรียมตัวอย่างไฟล์…</p>}
        {error&&<p role="alert" style={{color:"var(--danger)"}}>{error}</p>}
        {fileUrl&&fileBlob&&<div style={{marginTop:20}}>
          {previewSupported?<Suspense fallback={<div className="preview-placeholder">กำลังโหลดตัวแสดงตัวอย่าง…</div>}>
            {isImage?<div style={{display:"grid",placeItems:"center",minHeight:160,background:"var(--hover)",borderRadius:12,padding:12}}><ImagePreview src={fileUrl} blob={fileBlob} name={share.name} cacheKey={"public-share:"+token}/></div>
              :isPdf?<PdfPreview src={fileUrl}/>
              :isExcel?<ExcelPreview src={fileUrl} file={fileBlob}/>
              :isMedia?<MediaPreview src={fileUrl} mimeType={mimeType} name={share.name}/>
              :isWord?<article className="docx-preview" dangerouslySetInnerHTML={{__html:wordHtml}}/>
              :textContent!==null?<TextPreview name={share.name} text={textContent} rows={tableRows}/>
              :null}
          </Suspense>:<div className="preview-placeholder"><strong>ไฟล์ชนิดนี้ยังไม่มีตัวแสดงตัวอย่าง</strong><p>สามารถดาวน์โหลดไฟล์ต้นฉบับได้ หากเจ้าของอนุญาต</p></div>}
          {share.allowDownload&&<div style={{display:"flex",gap:10,marginTop:16,flexWrap:"wrap"}}><button className="papra-button papra-primary" onClick={()=>void downloadFile()} disabled={downloading}>{downloading?"กำลังดาวน์โหลด…":"ดาวน์โหลดไฟล์ต้นฉบับ"}</button></div>}
        </div>}
      </>}
      <p style={{fontSize:12,color:"var(--mute)",marginTop:24}}>ลิงก์นี้ถูกจำกัดตามวันหมดอายุและสิทธิ์ที่เจ้าของเอกสารกำหนด</p>
    </section>
  </main>;
}
