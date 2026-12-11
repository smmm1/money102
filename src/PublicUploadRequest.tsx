import { useEffect, useState } from "react";
import { getApiBaseUrl } from "./lib/auth-api";
import { useBackupmilkyTheme } from "./lib/useBackupmilkyTheme";

type RequestInfo={title:string;description:string;folderName:string;expiresAt:string;maxFileBytes:number};
const MAX_FILE_BYTES=20*1024*1024;
const sizeLabel=(n:number)=>n<1024?n+" B":n<1024*1024?(n/1024).toFixed(1)+" KB":(n/1024/1024).toFixed(1)+" MB";

export default function PublicUploadRequest(){
  const base=getApiBaseUrl();
  const { darkMode, cycleTheme, themeLabel } = useBackupmilkyTheme();
  const token=window.location.pathname.split("/").filter(Boolean).at(-1)||"";
  const [info,setInfo]=useState<RequestInfo|null>(null);
  const [file,setFile]=useState<File|null>(null);
  const [busy,setBusy]=useState(true);
  const [error,setError]=useState("");
  const [success,setSuccess]=useState("");
  useEffect(()=>{
    let alive=true;
    void (async()=>{
      try{
        const response=await fetch(base+"/api/public-upload-requests/"+encodeURIComponent(token),{cache:"no-store"});
        const payload=await response.json();
        if(!response.ok)throw new Error(payload.error||"เปิดลิงก์ไม่สำเร็จ");
        if(alive)setInfo(payload.request);
      }catch(e){if(alive)setError(e instanceof Error?e.message:"ไม่สามารถเปิดลิงก์ได้");}
      finally{if(alive)setBusy(false);}
    })();
    return ()=>{alive=false;};
  },[base,token]);
  const upload=async()=>{
    if(!file)return;
    if(file.size>MAX_FILE_BYTES){setError("ไฟล์มีขนาดเกิน 20 MB");return;}
    setBusy(true);setError("");setSuccess("");
    try{
      const form=new FormData();form.append("file",file,file.name);
      const response=await fetch(base+"/api/public-upload-requests/"+encodeURIComponent(token)+"/upload",{method:"POST",body:form,cache:"no-store"});
      const payload=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(payload.error||"ส่งไฟล์ไม่สำเร็จ");
      setSuccess("ส่งไฟล์ "+payload.name+" สำเร็จแล้ว");
      setFile(null);
      const input=document.getElementById("external-upload-file") as HTMLInputElement|null;
      if(input)input.value="";
    }catch(e){setError(e instanceof Error?e.message:"อัปโหลดไม่สำเร็จ");}
    finally{setBusy(false);}
  };
  return <main className="papra-app papra-public-page" data-theme={darkMode ? "dark" : "light"} style={{minHeight:"100vh",display:"grid",placeItems:"center",padding:20,background:"var(--bg)",color:"var(--ink)"}}>
    <section className="papra-public-card" style={{width:"min(620px,100%)",background:"var(--panel)",border:"1px solid var(--line)",borderRadius:18,padding:"clamp(20px,4vw,36px)",boxShadow:"0 12px 40px #1f2c2010"}}>
      <div className="papra-public-brand-row"><div className="papra-public-brand">BACKUPMILKY <span>FILE REQUEST</span></div><button className="papra-icon-button papra-theme-control" type="button" onClick={cycleTheme} aria-label={"ธีมเว็บไซต์: "+themeLabel+" (กดเพื่อเปลี่ยน)"} title={"ธีมเว็บไซต์: "+themeLabel+" · กดเพื่อเปลี่ยน"}>{darkMode ? "☀" : "☾"}</button></div>
      {busy&&!info?<p>กำลังตรวจสอบลิงก์…</p>:error&&!info?<><h1>ไม่สามารถเปิดคำขอได้</h1><p role="alert" style={{color:"var(--danger)"}}>{error}</p></>:info&&<>
        <h1 style={{fontSize:26,margin:"14px 0 8px"}}>{info.title}</h1>
        {info.description&&<p style={{lineHeight:1.7,color:"var(--mute)"}}>{info.description}</p>}
        <div style={{padding:14,borderRadius:10,background:"var(--hover)",margin:"18px 0",lineHeight:1.8}}>
          <div>โฟลเดอร์ปลายทาง: <strong>{info.folderName}</strong></div>
          <div>ขนาดสูงสุด: <strong>20 MB ต่อไฟล์</strong></div>
          <div>ลิงก์หมดอายุ: {new Date(info.expiresAt).toLocaleString("th-TH")}</div>
        </div>
        <label htmlFor="external-upload-file" style={{display:"block",fontWeight:600,marginBottom:8}}>เลือกไฟล์ที่ต้องการส่ง</label>
        <input id="external-upload-file" type="file" onChange={e=>{setFile(e.target.files?.[0]||null);setError("");setSuccess("");}} style={{display:"block",width:"100%",padding:12,border:"1px dashed var(--line)",background:"var(--panel)",color:"var(--ink)",borderRadius:10,boxSizing:"border-box"}}/>
        {file&&<p style={{fontSize:13,color:"var(--mute)"}}>{file.name} · {sizeLabel(file.size)}{file.size>MAX_FILE_BYTES?" · ไฟล์ใหญ่เกินกำหนด":""}</p>}
        <button className="papra-button papra-primary" type="button" onClick={()=>void upload()} disabled={busy||!file||file.size>MAX_FILE_BYTES} style={{marginTop:12}}>ส่งไฟล์</button>
        {success&&<p role="status" style={{padding:12,borderRadius:9,background:"var(--accent-soft)",color:"var(--accent-strong)"}}>{success}</p>}
        {error&&<p role="alert" style={{padding:12,borderRadius:9,background:"var(--danger-soft)",color:"var(--danger)"}}>{error}</p>}
        <p style={{fontSize:12,color:"var(--mute)",marginTop:24}}>ส่งได้เฉพาะไฟล์ที่ระบบรองรับและไม่เกิน 20 MB ระบบจะบันทึกไฟล์เข้าคลังของเจ้าของลิงก์โดยตรง</p>
      </>}
    </section>
  </main>;
}
