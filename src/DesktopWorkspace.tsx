import { useEffect, useMemo, useRef, useState } from "react"
import DocumentViewer from "./DocumentViewer"
import { getUploadedFile, storeUploadedFile, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import "./desktop-workspace.css"

type Area = "overview" | "all" | "recent" | "media" | "trash"
type Kind = "all" | "image" | "video" | "audio" | "document" | "other"

const extensions: Record<Exclude<Kind,"all">, string[]> = {
  image:["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg","tif","tiff"],
  video:["mp4","webm","mov","m4v","mpeg","mpg","avi","mkv"],
  audio:["mp3","wav","ogg","oga","m4a","aac","flac","wma"],
  document:["pdf","doc","docx","docm","odt","rtf","txt","md","csv","tsv","xls","xlsx","ppt","pptx"],
  other:[]
}
const extOf=(name:string)=>name.includes(".")?name.split(".").pop()!.toLowerCase():""
const kindOf=(name:string):Kind=>{
  const ext=extOf(name)
  for(const kind of ["image","video","audio","document"] as const) if(extensions[kind].includes(ext)) return kind
  return "other"
}
const formatBytes=(size:number)=>{
  if(size<1024)return size+" B"
  if(size<1048576)return (size/1024).toFixed(1)+" KB"
  if(size<1073741824)return (size/1048576).toFixed(1)+" MB"
  return (size/1073741824).toFixed(2)+" GB"
}
const iconText=(entry:Entry)=>{
  if(entry.kind==="folder")return "▰"
  const ext=extOf(entry.name)
  if(["png","jpg","jpeg","gif","webp","avif","svg"].includes(ext))return "▧"
  if(["mp4","webm","mov","mkv","avi"].includes(ext))return "▶"
  if(["mp3","wav","ogg","m4a","flac"].includes(ext))return "♫"
  if(ext==="pdf")return "PDF"
  if(["doc","docx","rtf","odt"].includes(ext))return "W"
  if(["xls","xlsx","csv"].includes(ext))return "X"
  if(["ppt","pptx"].includes(ext))return "P"
  return "TXT"
}
const dateText=(value:string)=>{const d=new Date(value);return Number.isNaN(d.getTime())?"—":d.toLocaleDateString("th-TH",{day:"numeric",month:"short",year:"2-digit"})}

export default function DesktopWorkspace(){
  const {entries,setEntries}=useWindowsExplorerStore()
  const [area,setArea]=useState<Area>("overview")
  const [folderId,setFolderId]=useState<string|null>(null)
  const [query,setQuery]=useState("")
  const [kind,setKind]=useState<Kind>("all")
  const [sort,setSort]=useState<"modified"|"name"|"size">("modified")
  const [selectedId,setSelectedId]=useState<string|null>(null)
  const [opened,setOpened]=useState<Entry|null>(null)
  const [viewMode,setViewMode]=useState<"reader"|"app">("reader")
  const [notice,setNotice]=useState("")
  const [busy,setBusy]=useState(false)
  const uploadRef=useRef<HTMLInputElement>(null)

  const active=useMemo(()=>entries.filter(e=>!e.deleted),[entries])
  const files=active.filter(e=>e.kind==="file")
  const currentFolder=folderId?active.find(e=>e.id===folderId&&e.kind==="folder")||null:null
  const crumbs=useMemo(()=>{
    const chain:Entry[]=[];let cursor=currentFolder
    while(cursor){chain.unshift(cursor);cursor=cursor.parentId?active.find(e=>e.id===cursor!.parentId&&e.kind==="folder")||null:null}
    return chain
  },[currentFolder,active])

  const visible=useMemo(()=>{
    let result=entries.filter(e=>{
      if(area==="trash")return e.deleted
      if(e.deleted)return false
      if(area==="overview")return e.kind==="file"
      if(area==="recent")return e.kind==="file"
      if(area==="media")return e.kind==="file"&&["image","video","audio"].includes(kindOf(e.name))
      if(folderId)return e.parentId===folderId
      return e.parentId===null
    })
    if(area==="recent")result=result.sort((a,b)=>Date.parse(b.modified)-Date.parse(a.modified)).slice(0,80)
    if(area==="overview")result=result.sort((a,b)=>Date.parse(b.modified)-Date.parse(a.modified)).slice(0,8)
    if(area==="media"&&kind!=="all")result=result.filter(e=>kindOf(e.name)===kind)
    if(query.trim())result=result.filter(e=>e.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    if(area!=="overview"&&area!=="recent")result.sort((a,b)=>{
      if(area==="all"&&a.kind!==b.kind)return a.kind==="folder"?-1:1
      if(sort==="name")return a.name.localeCompare(b.name,"th")
      if(sort==="size")return b.size-a.size
      return Date.parse(b.modified)-Date.parse(a.modified)
    })
    return result
  },[entries,area,folderId,kind,query,sort])

  useEffect(()=>{
    if(selectedId&&!entries.some(e=>e.id===selectedId&&!e.deleted))setSelectedId(null)
    if(opened&&!entries.some(e=>e.id===opened.id&&!e.deleted))setOpened(null)
  },[selectedId,opened,entries])

  async function selectEntry(entry:Entry){
    if(entry.kind==="folder"){setFolderId(entry.id);setArea("all");setKind("all");setQuery("");return}
    setSelectedId(entry.id)
    setOpened(entry)
    setViewMode("reader")
    if(!entry.file&&entry.storageId){
      try{const file=await getUploadedFile(entry.storageId);if(file){setEntries(current=>current.map(e=>e.id===entry.id?{...e,file}:e));setOpened(current=>current?.id===entry.id?{...current,file}:current)}}
      catch{setNotice("เปิดไฟล์จากพื้นที่จัดเก็บในอุปกรณ์ไม่สำเร็จ")}
    }
  }
  async function upload(filesToUpload:FileList|null){
    if(!filesToUpload?.length)return
    setBusy(true);let count=0
    try{
      for(const file of Array.from(filesToUpload)){
        const id=typeof crypto!=="undefined"&&"randomUUID"in crypto?crypto.randomUUID():"file-"+Date.now()+"-"+Math.random().toString(36).slice(2)
        await storeUploadedFile(id,file)
        const entry:Entry={id,name:file.name,kind:"file",parentId:area==="all"?folderId:null,size:file.size,modified:new Date().toISOString(),deleted:false,storageId:id,file}
        setEntries(current=>[entry,...current.filter(e=>e.id!==id)]);setSelectedId(id);count++
      }
      setArea("all");setNotice("เพิ่มไฟล์ "+count+" รายการแล้ว")
    }catch(error){setNotice(error instanceof Error?error.message:"เพิ่มไฟล์ไม่สำเร็จ")}
    finally{setBusy(false);if(uploadRef.current)uploadRef.current.value=""}
  }
  function createFolder(){
    const name=window.prompt("ตั้งชื่อโฟลเดอร์")
    if(!name?.trim())return
    if(active.some(e=>e.parentId===folderId&&e.name.toLowerCase()===name.trim().toLowerCase())){setNotice("มีชื่อรายการนี้อยู่แล้ว");return}
    const id=typeof crypto!=="undefined"&&"randomUUID"in crypto?crypto.randomUUID():"folder-"+Date.now()
    const folder:Entry={id,name:name.trim(),kind:"folder",parentId:area==="all"?folderId:null,size:0,modified:new Date().toISOString(),deleted:false}
    setEntries(current=>[folder,...current]);setArea("all");setNotice("สร้างโฟลเดอร์แล้ว")
  }
  function rename(entry:Entry){
    const name=window.prompt("เปลี่ยนชื่อ",entry.name)
    if(!name?.trim()||name.trim()===entry.name)return
    setEntries(current=>current.map(e=>e.id===entry.id?{...e,name:name.trim(),modified:new Date().toISOString()}:e))
    setNotice("เปลี่ยนชื่อแล้ว")
  }
  function trash(entry:Entry){
    const ids=new Set<string>([entry.id]);let changed=true
    while(changed){changed=false;for(const e of entries)if(e.parentId&&ids.has(e.parentId)&&!ids.has(e.id)){ids.add(e.id);changed=true}}
    setEntries(current=>current.map(e=>ids.has(e.id)?{...e,deleted:true,modified:new Date().toISOString()}:e))
    if(ids.has(selectedId||""))setSelectedId(null)
    setNotice("ย้ายไปถังขยะแล้ว")
  }
  function restore(entry:Entry){
    const ids=new Set<string>([entry.id]);let changed=true
    while(changed){changed=false;for(const e of entries)if(e.parentId&&ids.has(e.parentId)&&!ids.has(e.id)){ids.add(e.id);changed=true}}
    setEntries(current=>current.map(e=>ids.has(e.id)?{...e,deleted:false,modified:new Date().toISOString()}:e))
    setNotice("กู้คืนรายการแล้ว")
  }
  function saveText(entry:Entry,content:string){
    setEntries(current=>current.map(e=>e.id===entry.id?{...e,content,modified:new Date().toISOString()}:e))
    setOpened(current=>current?.id===entry.id?{...current,content}:current)
  }
  async function saveOffice(entry:Entry,file:File){
    await storeUploadedFile(entry.storageId||entry.id,file)
    setEntries(current=>current.map(e=>e.id===entry.id?{...e,file,size:file.size,modified:new Date().toISOString()}:e))
    setOpened(current=>current?.id===entry.id?{...current,file,size:file.size}:current)
  }
  const title=area==="overview"?"ภาพรวม":area==="all"?(currentFolder?.name||"ไฟล์ทั้งหมด"):area==="recent"?"เปิดล่าสุด":area==="media"?"รูปภาพและสื่อ":"ถังขยะ"
  const nav=(id:Area)=>{setArea(id);setFolderId(null);setKind("all");setQuery("")}

  return <div className="pc-workspace">
    <header className="pc-topbar">
      <div className="pc-product"><span className="pc-mark">M</span><span><b>Money102</b><small>FILE WORKSPACE</small></span></div>
      <label className="pc-global-search"><span>⌕</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="ค้นหาไฟล์และโฟลเดอร์"/><kbd>ค้นหา</kbd></label>
      <div className="pc-top-actions"><span className="pc-local-tag"><i/> จัดเก็บในอุปกรณ์นี้</span><button className="pc-upload" onClick={()=>uploadRef.current?.click()} disabled={busy}>{busy?"กำลังเพิ่ม…":"+ เพิ่มไฟล์"}</button></div>
    </header>

    <aside className="pc-sidebar">
      <div className="pc-side-label">WORKSPACE</div>
      <button className={area==="overview"?"active":""} onClick={()=>nav("overview")}><span>⌂</span> ภาพรวม</button>
      <button className={area==="all"?"active":""} onClick={()=>nav("all")}><span>▤</span> ไฟล์ทั้งหมด <small>{files.length}</small></button>
      <button className={area==="recent"?"active":""} onClick={()=>nav("recent")}><span>◷</span> เปิดล่าสุด</button>
      <button className={area==="media"?"active":""} onClick={()=>nav("media")}><span>▧</span> รูปภาพและสื่อ</button>
      <div className="pc-side-divider"/>
      <div className="pc-side-label">จัดการ</div>
      <button className={area==="trash"?"active":""} onClick={()=>nav("trash")}><span>♲</span> ถังขยะ <small>{entries.filter(e=>e.deleted).length}</small></button>
      <div className="pc-sidebar-bottom"><div className="pc-storage-icon">▣</div><b>พื้นที่จัดเก็บในเครื่อง</b><p>ไฟล์จะถูกเก็บไว้ในเบราว์เซอร์ของอุปกรณ์นี้</p><small>{files.length} ไฟล์ในคลัง</small></div>
    </aside>

    <main className="pc-main">
      <div className="pc-heading">
        <div><div className="pc-eyebrow">คลังไฟล์ / {area==="all"&&currentFolder?crumbs.map(c=>c.name).join(" / "):"WORKSPACE"}</div><h1>{title}</h1><p>{area==="overview"?"จัดการเอกสารและสื่อทั้งหมดจากพื้นที่ทำงานเดียว":area==="all"?"เรียกดู จัดหมวดหมู่ และจัดการไฟล์ของคุณ":area==="recent"?"ไฟล์ที่มีการแก้ไขล่าสุด":"เลือกไฟล์เพื่อดูตัวอย่างและจัดการ"}</p></div>
        <div className="pc-heading-actions"><button onClick={createFolder}>＋ โฟลเดอร์ใหม่</button><button className="pc-icon-button" onClick={()=>setSort("modified")} title="เรียงตามวันที่">↕</button></div>
      </div>

      {area==="overview"&&<div className="pc-overview-cards">
        <button onClick={()=>nav("all")}><span className="pc-card-icon">▤</span><small>ไฟล์ทั้งหมด</small><b>{files.length}</b><em>ดูคลังไฟล์ →</em></button>
        <button onClick={()=>nav("media")}><span className="pc-card-icon media">▧</span><small>รูปภาพและสื่อ</small><b>{files.filter(e=>["image","video","audio"].includes(kindOf(e.name))).length}</b><em>เรียกดูสื่อ →</em></button>
        <button onClick={()=>nav("trash")}><span className="pc-card-icon trash">♲</span><small>ในถังขยะ</small><b>{entries.filter(e=>e.deleted).length}</b><em>จัดการรายการ →</em></button>
      </div>}

      {area==="all"&&<div className="pc-breadcrumb"><button onClick={()=>{setFolderId(null);setSelectedId(null)}}>ไฟล์ทั้งหมด</button>{crumbs.map(c=><span key={c.id}>/ <button onClick={()=>setFolderId(c.id)}>{c.name}</button></span>)}</div>}
      {area==="media"&&<div className="pc-kind-filters">{(["all","image","video","audio"] as Kind[]).map(k=><button key={k} className={kind===k?"active":""} onClick={()=>setKind(k)}>{({all:"ทั้งหมด",image:"รูปภาพ",video:"วิดีโอ",audio:"เสียง",document:"เอกสาร",other:"ไฟล์อื่น"} as Record<Kind,string>)[k]}</button>)}</div>}

      <div className="pc-list-toolbar"><div><b>{area==="overview"?"เพิ่มล่าสุด":area==="trash"?"รายการที่ลบ":title}</b><span>{visible.length} รายการ</span></div><select value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="modified">แก้ไขล่าสุด</option><option value="name">ชื่อ A–Z</option><option value="size">ขนาดใหญ่สุด</option></select></div>
      <div className="pc-file-table">
        <div className="pc-table-head"><span>ชื่อ</span><span>ชนิด</span><span>ขนาด</span><span>แก้ไขล่าสุด</span><span/></div>
        {visible.map(entry=><div key={entry.id} className={"pc-file-row "+(selectedId===entry.id?"selected":"")} onClick={()=>void selectEntry(entry)} onDoubleClick={()=>entry.kind==="file"&&setSelectedId(entry.id)}>
          <span className="pc-name-cell"><i className={"pc-file-symbol "+(entry.kind==="folder"?"folder":kindOf(entry.name))}>{iconText(entry)}</i><span><b>{entry.name}</b><small>{entry.kind==="folder"?"โฟลเดอร์":extOf(entry.name).toUpperCase()+" FILE"}</small></span></span>
          <span className="pc-type-cell">{entry.kind==="folder"?"โฟลเดอร์":kindOf(entry.name)==="other"?(extOf(entry.name)||"ไฟล์").toUpperCase():({image:"รูปภาพ",video:"วิดีโอ",audio:"เสียง",document:"เอกสาร"} as Record<string,string>)[kindOf(entry.name)]}</span>
          <span className="pc-size-cell">{entry.kind==="folder"?"—":formatBytes(entry.size)}</span>
          <span className="pc-date-cell">{dateText(entry.modified)}</span>
          <span className="pc-row-menu"><button onClick={e=>{e.stopPropagation();area==="trash"?restore(entry):rename(entry)}} title={area==="trash"?"กู้คืน":"เปลี่ยนชื่อ"}>{area==="trash"?"↶":"⋯"}</button><button onClick={e=>{e.stopPropagation();area==="trash"?restore(entry):trash(entry)}} title={area==="trash"?"กู้คืน":"ย้ายไปถังขยะ"}>{area==="trash"?"↶":"⌫"}</button></span>
        </div>)}
        {!visible.length&&<div className="pc-empty"><span>▤</span><b>{query?"ไม่พบไฟล์ที่ค้นหา":area==="trash"?"ถังขยะว่าง":"ยังไม่มีไฟล์ในส่วนนี้"}</b><p>{query?"ลองเปลี่ยนคำค้นหา":"เพิ่มไฟล์หรือสร้างโฟลเดอร์เพื่อเริ่มต้น"}</p><button onClick={()=>uploadRef.current?.click()}>＋ เพิ่มไฟล์</button></div>}
      </div>
    </main>

    {opened&&<div className="mw-preview-backdrop pc-preview-backdrop" role="dialog" aria-modal="true" aria-label={"ตัวอย่าง "+opened.name} onClick={()=>setOpened(null)}>
      <section className="mw-preview-sheet pc-preview-sheet" onClick={event=>event.stopPropagation()}>
        <header className="pc-preview-header"><div className="pc-preview-file-title"><b>{opened.name}</b><small>{kindOf(opened.name)} · {formatBytes(opened.size)}</small></div><div className="pc-preview-controls"><nav className="pc-preview-modes" aria-label="รูปแบบการเปิดไฟล์"><button type="button" className={viewMode==="reader"?"active":""} onClick={()=>setViewMode("reader")} aria-pressed={viewMode==="reader"} aria-label="อ่านแบบเอกสาร" title="อ่านแบบเอกสาร"><span className="pc-mode-icon pc-mode-icon-reader" aria-hidden="true">▤</span></button><button type="button" className={viewMode==="app"?"active":""} onClick={()=>setViewMode("app")} aria-pressed={viewMode==="app"} aria-label="เปิดแบบโปรแกรม" title="เปิดแบบโปรแกรม"><span className="pc-mode-icon pc-mode-icon-app" aria-hidden="true">▦</span></button></nav><button className="mw-preview-close" onClick={()=>setOpened(null)} aria-label="ปิดตัวอย่าง">×</button></div></header>
        <div className="mw-preview-content"><DocumentViewer key={opened.id} entry={opened} readOnly={viewMode==="reader"} onSave={saveText} onSaveOffice={saveOffice}/></div>
        <button className="mw-preview-floating-back" onClick={()=>setOpened(null)} aria-label="กลับไปยังรายการไฟล์"><span aria-hidden="true">←</span> กลับไปยังไฟล์</button>
      </section>
    </div>}
    <input ref={uploadRef} type="file" multiple hidden onChange={e=>void upload(e.target.files)}/>
    {notice&&<div className="pc-notice" role="status">{notice}<button onClick={()=>setNotice("")}>×</button></div>}
  </div>
}
