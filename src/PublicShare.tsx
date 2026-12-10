import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import DOMPurify from "dompurify";
import { getApiBaseUrl } from "./lib/auth-api";
import ImagePreview from "./ImagePreview";
import MediaPreview from "./MediaPreview";
import { fileExtension, parseCsvRows, readTextBlob, TextPreview } from "./TextPreview";

const PdfPreview = lazy(() => import("./PdfPreview"));
const ExcelPreview = lazy(() => import("./ExcelPreview"));

type ShareInfo = { name:string; mimeType:string; size:number; expiresAt:string; passwordRequired:boolean; allowDownload:boolean };
const sizeLabel=(n:number)=>n<1024?n+" B":n<1024*1024?(n/1024).toFixed(1)+" KB":(n/1024/1024).toFixed(1)+" MB";
const textExtensions = new Set(["txt","md","csv","tsv","json","log","yaml","yml","ini","conf","sql","env"]);
const imageExtensions = new Set(["png","jpg","jpeg","gif","webp","avif","bmp","svg","heic","heif","tif","tiff"]);

export default function PublicShare() {
  const base=getApiBaseUrl();
  const token=window.location.pathname.split("/").filter(Boolean).at(-1)||"";
  const [share,setShare]=useState<ShareInfo|null>(null);
  const [password,setPassword]=useState("");
  const [accessToken,setAccessToken]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(true);
  const [fileUrl,setFileUrl]=useState("");
  const [fileBlob,setFileBlob]=useState<Blob|null>(null);
  const [previewText,setPreviewText]=useState<string|null>(null);
  const [previewHtml,setPreviewHtml]=useState("");
  const [previewLoading,setPreviewLoading]=useState(false);
  const [docxPreviewDone,setDocxPreviewDone]=useState(false);
  const [previewError,setPreviewError]=useState("");

  useEffect(()=>{
    let alive=true;
    void (async()=>{
      try {
        const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token),{cache:"no-store"});
        const payload=await response.json();
        if(!response.ok) throw new Error(payload.error||"ลิงก์นี้ไม่สามารถใช้งานได้");
        if(alive)setShare(payload.share);
      } catch(e){if(alive)setError(e instanceof Error?e.message:"เปิดลิงก์ไม่สำเร็จ");}
      finally{if(alive)setBusy(false);}
    })();
    return ()=>{alive=false;};
  },[base,token]);

  useEffect(()=>()=>{if(fileUrl)URL.revokeObjectURL(fileUrl);},[fileUrl]);

  const extension=fileExtension(share?.name||"");
  const isImage=Boolean(share&&(share.mimeType.startsWith("image/")||imageExtensions.has(extension)));
  const isPdf=Boolean(share&&(share.mimeType==="application/pdf"||extension==="pdf"));
  const isExcel=extension==="xlsx"||extension==="xlsm";
  const isDocx=extension==="docx";
  const isText=textExtensions.has(extension);
  const isMedia=Boolean(share&&(share.mimeType.startsWith("audio/")||share.mimeType.startsWith("video/")||/^(mp3|wav|ogg|m4a|aac|flac|mp4|webm|mov|m4v)$/i.test(extension)));
  const csvRows=useMemo(()=>previewText!==null&&["csv","tsv"].includes(extension)?parseCsvRows(previewText):[],[previewText,extension]);

  const openFile=async (access=accessToken)=>{
    setBusy(true);setError("");setPreviewError("");setPreviewText(null);setPreviewHtml("");setPreviewLoading(false);setDocxPreviewDone(false);
    try {
      const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token)+"/content",{headers:access?{Authorization:"Bearer "+access}:{},cache:"no-store"});
      if(!response.ok){const payload=await response.json().catch(()=>({}));throw new Error(payload.error||"เปิดไฟล์ไม่สำเร็จ");}
      const blob=await response.blob();
      const next=URL.createObjectURL(blob);
      setFileBlob(blob);
      setFileUrl(old=>{if(old)URL.revokeObjectURL(old);return next;});
      if(isText){
        const text=await readTextBlob(blob);
        setPreviewText(extension==="json"?(()=>{try{return JSON.stringify(JSON.parse(text),null,2);}catch{return text;}})():text);
      } else if(isDocx){
        setPreviewLoading(true);
        try{
          const {default:mammoth}=await import("mammoth");
          const result=await mammoth.convertToHtml({arrayBuffer:await blob.arrayBuffer()});
          setPreviewHtml(DOMPurify.sanitize(result.value));setDocxPreviewDone(true);
        }catch(e){setPreviewError(e instanceof Error?e.message:"อ่านเอกสาร Word ไม่สำเร็จ");}
        finally{setPreviewLoading(false);}
      }
    } catch(e){setError(e instanceof Error?e.message:"เปิดไฟล์ไม่สำเร็จ");}
    finally{setBusy(false);}
  };

  const unlock=async()=>{
    setBusy(true);setError("");
    try {
      const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token)+"/unlock",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({password}),cache:"no-store"});
      const payload=await response.json();
      if(!response.ok)throw new Error(payload.error||"รหัสผ่านไม่ถูกต้อง");
      setAccessToken(payload.accessToken);
      await openFile(payload.accessToken);
    } catch(e){setError(e instanceof Error?e.message:"ปลดล็อกไม่สำเร็จ");setBusy(false);}
  };

  return <main style={{minHeight:"100vh",padding:"clamp(16px,3vw,32px)",background:"#f5f6f3",color:"#29312b"}}>
    <section style={{width:"min(1040px,100%)",margin:"0 auto",background:"#fff",border:"1px solid #e6e9e4",borderRadius:18,padding:"clamp(20px,4vw,36px)",boxShadow:"0 12px 40px #1f2c2010"}}>
      <div style={{fontSize:12,letterSpacing:1.5,color:"#718174",fontWeight:700}}>BACKUPMILKY · SECURE SHARE</div>
      {busy&&!share?<p>กำลังตรวจสอบลิงก์…</p>:error&&!share?<><h1>เปิดลิงก์ไม่ได้</h1><p role="alert">{error}</p></>:share&&<>
        <h1 style={{fontSize:26,margin:"12px 0",overflowWrap:"anywhere"}}>{share.name}</h1>
        <p style={{color:"#758077",marginTop:0}}>{sizeLabel(share.size)} · ลิงก์หมดอายุ {new Date(share.expiresAt).toLocaleString("th-TH")}</p>
        {share.passwordRequired&&!accessToken&&!fileUrl&&<div style={{display:"grid",gap:10,maxWidth:380}}><label htmlFor="share-password">ลิงก์นี้มีรหัสผ่าน</label><input id="share-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void unlock();}} placeholder="กรอกรหัสผ่าน" style={{padding:12,border:"1px solid #d8ded8",borderRadius:9}}/><button className="papra-button papra-primary" onClick={()=>void unlock()} disabled={busy||!password}>ปลดล็อกและเปิดไฟล์</button></div>}
        {!share.passwordRequired&&!fileUrl&&<button className="papra-button papra-primary" onClick={()=>void openFile()} disabled={busy}>{busy?"กำลังเปิดไฟล์…":"เปิดพรีวิวไฟล์"}</button>}
        {error&&<p role="alert" style={{color:"#a13d32"}}>{error}</p>}
        {fileUrl&&<div style={{marginTop:22}}>
          <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:12,flexWrap:"wrap",marginBottom:12}}><strong>ตัวอย่างเอกสาร</strong><span style={{fontSize:12,color:"#758077"}}>{extension.toUpperCase()||"FILE"}</span></div>
          <div style={{minHeight:180,maxHeight:"75vh",overflow:"auto",border:"1px solid #e5e8e3",borderRadius:12,padding:12,background:"#fff"}}>
            {previewLoading?<div style={{padding:24,textAlign:"center"}}>กำลังสร้างตัวอย่างเอกสาร…</div>
              :previewError?<div role="alert" style={{padding:20,color:"#a13d32"}}>แสดงตัวอย่างไม่สำเร็จ: {previewError}</div>
              :previewText!==null?<TextPreview name={share.name} text={previewText} rows={csvRows}/>
              :previewHtml?<article className="word-preview" dangerouslySetInnerHTML={{__html:previewHtml}}/>
              :isImage?<ImagePreview src={fileUrl} blob={fileBlob} name={share.name} cacheKey={"public-share:"+token}/>
              :isPdf?<Suspense fallback={<div style={{padding:24,textAlign:"center"}}>กำลังโหลด PDF…</div>}><PdfPreview src={fileUrl}/></Suspense>
              :isExcel?<Suspense fallback={<div style={{padding:24,textAlign:"center"}}>กำลังโหลด Excel…</div>}><ExcelPreview src={fileUrl} file={fileBlob||undefined}/></Suspense>
              :isMedia?<MediaPreview src={fileUrl} mimeType={share.mimeType} name={share.name}/>
              :isDocx?<div style={{padding:24,textAlign:"center",color:"#758077"}}>{docxPreviewDone?"เอกสารนี้ไม่มีเนื้อหาที่แสดงตัวอย่างได้":"กำลังเตรียมตัวอย่าง Word…"}</div>
              :<div style={{padding:24,textAlign:"center",color:"#758077"}}>ไฟล์ชนิดนี้ยังไม่มีตัวแสดงตัวอย่างในเบราว์เซอร์ สามารถดาวน์โหลดไฟล์ต้นฉบับได้หากเจ้าของอนุญาต</div>}
          </div>
          <div style={{display:"flex",gap:10,marginTop:14,flexWrap:"wrap"}}>
            <a className="papra-button" href={fileUrl} target="_blank" rel="noreferrer">เปิดในแท็บใหม่</a>
            {share.allowDownload&&<a className="papra-button papra-primary" href={fileUrl} download={share.name}>ดาวน์โหลดไฟล์</a>}
          </div>
        </div>}
      </>}
      <p style={{fontSize:12,color:"#929a92",marginTop:24}}>ลิงก์นี้ถูกจำกัดตามวันหมดอายุและสิทธิ์ที่เจ้าของเอกสารกำหนด</p>
    </section>
  </main>;
}
