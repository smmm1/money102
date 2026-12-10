import { useEffect, useState } from "react";
import { getApiBaseUrl } from "./lib/auth-api";

type ShareInfo = { name:string; mimeType:string; size:number; expiresAt:string; passwordRequired:boolean; allowDownload:boolean };
const sizeLabel=(n:number)=>n<1024?n+" B":n<1024*1024?(n/1024).toFixed(1)+" KB":(n/1024/1024).toFixed(1)+" MB";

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

  const openFile=async (access=accessToken)=>{
    setBusy(true);setError("");
    try {
      const response=await fetch(base+"/api/public-shares/"+encodeURIComponent(token)+"/content",{headers:access?{Authorization:"Bearer "+access}:{},cache:"no-store"});
      if(!response.ok){const payload=await response.json().catch(()=>({}));throw new Error(payload.error||"เปิดไฟล์ไม่สำเร็จ");}
      const blob=await response.blob();
      const next=URL.createObjectURL(blob);
      setFileUrl(old=>{if(old)URL.revokeObjectURL(old);return next;});
      setFileBlob(blob);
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

  const image=Boolean(share?.mimeType.startsWith("image/"));
  const pdf=share?.mimeType==="application/pdf";
  return <main style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:20,background:"#f5f6f3",color:"#29312b"}}>
    <section style={{width:"min(760px,100%)",background:"#fff",border:"1px solid #e6e9e4",borderRadius:18,padding:"clamp(20px,4vw,36px)",boxShadow:"0 12px 40px #1f2c2010"}}>
      <div style={{fontSize:12,letterSpacing:1.5,color:"#718174",fontWeight:700}}>BACKUPMILKY · SECURE SHARE</div>
      {busy&&!share?<p>กำลังตรวจสอบลิงก์…</p>:error&&!share?<><h1>เปิดลิงก์ไม่ได้</h1><p role="alert">{error}</p></>:share&&<>
        <h1 style={{fontSize:26,margin:"12px 0"}}>{share.name}</h1>
        <p style={{color:"#758077",marginTop:0}}>{sizeLabel(share.size)} · ลิงก์หมดอายุ {new Date(share.expiresAt).toLocaleString("th-TH")}</p>
        {share.passwordRequired&&!accessToken&&!fileUrl&&<div style={{display:"grid",gap:10,maxWidth:380}}><label htmlFor="share-password">ลิงก์นี้มีรหัสผ่าน</label><input id="share-password" type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")void unlock();}} placeholder="กรอกรหัสผ่าน" style={{padding:12,border:"1px solid #d8ded8",borderRadius:9}}/><button className="papra-button papra-primary" onClick={()=>void unlock()} disabled={busy||!password}>ปลดล็อกและเปิดไฟล์</button></div>}
        {!share.passwordRequired&&!fileUrl&&<button className="papra-button papra-primary" onClick={()=>void openFile()} disabled={busy}>เปิดไฟล์</button>}
        {error&&<p role="alert" style={{color:"#a13d32"}}>{error}</p>}
        {fileUrl&&<div style={{marginTop:20}}>
          {image?<img src={fileUrl} alt={share.name} style={{display:"block",maxWidth:"100%",maxHeight:"70vh",margin:"0 auto",objectFit:"contain"}}/>:pdf?<iframe title={share.name} src={fileUrl} style={{width:"100%",height:"70vh",border:"1px solid #e5e8e3",borderRadius:10}}/>:<div style={{padding:18,background:"#f5f7f4",borderRadius:10}}>ไฟล์พร้อมเปิดดูแล้ว</div>}
          <div style={{display:"flex",gap:10,marginTop:14,flexWrap:"wrap"}}><a className="papra-button" href={fileUrl} target="_blank" rel="noreferrer">เปิดในแท็บใหม่</a>{share.allowDownload&&<a className="papra-button papra-primary" href={fileUrl} download={share.name}>ดาวน์โหลดไฟล์</a>}</div>
        </div>}
      </>}
      <p style={{fontSize:12,color:"#929a92",marginTop:24}}>ลิงก์นี้ถูกจำกัดตามวันหมดอายุและสิทธิ์ที่เจ้าของเอกสารกำหนด</p>
    </section>
  </main>;
}
