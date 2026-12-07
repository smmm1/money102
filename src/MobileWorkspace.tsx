import { useEffect, useMemo, useRef, useState } from "react"
import { strFromU8, unzipSync } from "fflate"
import DocumentViewer from "./DocumentViewer"
import { getUploadedFile, storeUploadedFile, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import "./mobile-workspace.css"

type Section = "home" | "files" | "media" | "recent" | "trash" | "tools"
type ViewMode = "list" | "grid"
type MediaKind = "all" | "image" | "video" | "audio" | "document" | "other"

const groups: Record<Exclude<MediaKind, "all">, string[]> = {
  image: ["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg","tif","tiff"],
  video: ["mp4","webm","mov","m4v","mpeg","mpg","avi","mkv"],
  audio: ["mp3","wav","ogg","oga","m4a","aac","flac","wma"],
  document: ["pdf","doc","docx","docm","odt","rtf","txt","md","csv","tsv","xls","xlsx","ppt","pptx"],
  other: []
}
function extension(name: string) { return name.includes(".") ? name.split(".").pop()!.toLowerCase() : "" }
function kindOf(name: string): MediaKind {
  const ext = extension(name)
  for (const key of ["image","video","audio","document"] as const) if (groups[key].includes(ext)) return key
  return "other"
}
function labelOf(kind: MediaKind) {
  return ({all:"ทั้งหมด",image:"รูปภาพ",video:"วิดีโอ",audio:"เสียง",document:"เอกสาร",other:"ไฟล์อื่น"})[kind]
}
function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB"
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB"
}
function iconFor(name: string) {
  const kind = kindOf(name)
  if (kind === "image") return "IMG"
  if (kind === "video") return "▶"
  if (kind === "audio") return "♫"
  const ext = extension(name)
  if (ext === "pdf") return "PDF"
  if (["doc","docx","docm","odt","rtf"].includes(ext)) return "W"
  if (["xls","xlsx","csv","tsv"].includes(ext)) return "X"
  if (["ppt","pptx"].includes(ext)) return "P"
  if (["txt","md","log"].includes(ext)) return "TXT"
  return "FILE"
}
function fileLabel(name: string) {
  const kind = kindOf(name)
  if (kind !== "other") return labelOf(kind)
  return extension(name) ? extension(name).toUpperCase() : "ไฟล์"
}
function descendantsOf(entries: Entry[], rootId: string) {
  const found = new Set<string>([rootId])
  let changed = true
  while (changed) {
    changed = false
    for (const entry of entries) if (entry.parentId && found.has(entry.parentId) && !found.has(entry.id)) {
      found.add(entry.id); changed = true
    }
  }
  return found
}
function FileMark({name, folder=false}: {name:string; folder?:boolean}) {
  return <span className={"mw-file-icon " + (folder ? "mw-file-folder" : "mw-file-" + kindOf(name))}>{folder ? "▰" : iconFor(name)}</span>
}

export default function MobileWorkspace() {
  const { entries, setEntries } = useWindowsExplorerStore()
  const [section, setSection] = useState<Section>("home")
  const [folderId, setFolderId] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  // Replaces the legacy kindFilter category selector with exact extension filtering.
  const [extensionFilter, setExtensionFilter] = useState("")
  const [view, setView] = useState<ViewMode>("list")
  const [sort, setSort] = useState<"name"|"modified"|"size">("modified")
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [opened, setOpened] = useState<Entry | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const [folderName, setFolderName] = useState("")
  const [showFolderDialog, setShowFolderDialog] = useState(false)
  const uploadRef = useRef<HTMLInputElement>(null)

  const active = useMemo(() => entries.filter(entry => !entry.deleted), [entries])
  const allFiles = active.filter(entry => entry.kind === "file")
  const mediaFiles = allFiles.filter(entry => ["image","video","audio"].includes(kindOf(entry.name)))
  const pdfFiles = allFiles.filter(entry => extension(entry.name) === "pdf")
  const extensionCounts = useMemo(() => {
    const counts = new Map<string, number>()
    for (const file of allFiles) {
      const ext = extension(file.name) || "(ไม่มีนามสกุล)"
      counts.set(ext, (counts.get(ext) || 0) + 1)
    }
    return [...counts.entries()].sort((a,b) => a[0].localeCompare(b[0], "en"))
  }, [allFiles])
  const currentFolder = folderId ? entries.find(entry => entry.id === folderId && entry.kind === "folder" && !entry.deleted) || null : null
  const breadcrumbs = useMemo(() => {
    const chain: Entry[] = []
    let cursor = currentFolder
    while (cursor) {
      chain.unshift(cursor)
      cursor = cursor.parentId ? entries.find(entry => entry.id === cursor!.parentId && entry.kind === "folder" && !entry.deleted) || null : null
    }
    return chain
  }, [currentFolder, entries])

  const visible = useMemo(() => {
    let result = entries.filter(entry => {
      if (section === "trash") return entry.deleted
      if (entry.deleted) return false
      if (section === "recent") return entry.kind === "file"
      if (section === "media") return entry.kind === "file" && ["image","video","audio"].includes(kindOf(entry.name))
      if (section === "files") return folderId ? entry.parentId === folderId : entry.kind === "folder" ? entry.parentId === null : true
      return false
    })
    if (section === "recent") result.sort((a,b) => Date.parse(b.modified) - Date.parse(a.modified))
    else if (section !== "trash" && section !== "files") result.sort((a,b) => Date.parse(b.modified) - Date.parse(a.modified))
    if (section === "files" && extensionFilter) result = result.filter(entry => entry.kind === "file" && (extension(entry.name) || "(ไม่มีนามสกุล)") === extensionFilter)
    if (query.trim()) result = result.filter(entry => entry.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    result.sort((a,b) => {
      if (section === "trash") return a.name.localeCompare(b.name, "th")
      if (section === "files" && a.kind !== b.kind) return a.kind === "folder" ? -1 : 1
      if (sort === "name") return a.name.localeCompare(b.name, "th")
      if (sort === "size") return b.size - a.size
      return Date.parse(b.modified) - Date.parse(a.modified)
    })
    return result
  }, [entries, section, folderId, extensionFilter, query, sort])

  async function upload(filesToUpload: FileList | null) {
    if (!filesToUpload?.length) return
    setBusy(true); setNotice("")
    let added = 0
    try {
      for (const file of Array.from(filesToUpload)) {
        const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "file-" + Date.now() + "-" + Math.random().toString(36).slice(2)
        await storeUploadedFile(id, file)
        const entry: Entry = { id, name:file.name, kind:"file", parentId:section === "files" ? folderId : null, size:file.size, modified:new Date().toISOString(), deleted:false, storageId:id, file }
        setEntries(current => [entry, ...current.filter(item => item.id !== id)])
        added++
      }
      setSection("files"); setExtensionFilter("")
      setNotice("เพิ่มไฟล์ " + added + " รายการแล้ว")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "เพิ่มไฟล์ไม่สำเร็จ")
    } finally {
      setBusy(false)
      if (uploadRef.current) uploadRef.current.value = ""
    }
  }

  async function openEntry(entry: Entry) {
    if (entry.kind === "folder") { setFolderId(entry.id); setSection("files"); setSelectedIds([]); setQuery(""); return }
    setOpened(entry)
    if (!entry.file && entry.storageId) {
      try {
        const file = await getUploadedFile(entry.storageId)
        if (file) setOpened(current => current?.id === entry.id ? {...current,file} : current)
      } catch { setNotice("เปิดไฟล์จากพื้นที่จัดเก็บในอุปกรณ์ไม่สำเร็จ") }
    }
  }

  function toggleSelected(id: string) {
    setSelectedIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current,id])
  }
  function deleteIds(ids: string[]) {
    const expanded = new Set<string>()
    for (const id of ids) for (const child of descendantsOf(entries,id)) expanded.add(child)
    setEntries(current => current.map(item => expanded.has(item.id) ? {...item,deleted:true,modified:new Date().toISOString()} : item))
    setSelectedIds([])
    setNotice("ย้ายรายการที่เลือกไปถังขยะแล้ว")
  }
  function restoreIds(ids: string[]) {
    const expanded = new Set<string>()
    for (const id of ids) for (const child of descendantsOf(entries,id)) expanded.add(child)
    setEntries(current => current.map(item => expanded.has(item.id) ? {...item,deleted:false,modified:new Date().toISOString()} : item))
    setSelectedIds([])
    setNotice("กู้คืนรายการแล้ว")
  }
  function renameEntry(entry: Entry) {
    const next = window.prompt("เปลี่ยนชื่อ", entry.name)
    if (!next?.trim() || next.trim() === entry.name) return
    if (entries.some(item => item.id !== entry.id && item.parentId === entry.parentId && item.name.toLocaleLowerCase() === next.trim().toLocaleLowerCase() && !item.deleted)) {
      setNotice("มีรายการชื่อนี้อยู่แล้วในโฟลเดอร์")
      return
    }
    setEntries(current => current.map(item => item.id === entry.id ? {...item,name:next.trim(),modified:new Date().toISOString()} : item))
    setNotice("เปลี่ยนชื่อเรียบร้อย")
  }
  function createFolder() {
    const name = folderName.trim()
    if (!name) return
    if (entries.some(item => !item.deleted && item.parentId === folderId && item.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
      setNotice("มีรายการชื่อนี้อยู่แล้ว")
      return
    }
    const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "folder-" + Date.now()
    const folder: Entry = {id,name,kind:"folder",parentId:folderId,size:0,modified:new Date().toISOString(),deleted:false}
    setEntries(current => [folder,...current])
    setFolderName(""); setShowFolderDialog(false); setNotice("สร้างโฟลเดอร์แล้ว")
  }
  function saveText(entry: Entry, content: string) {
    setEntries(current => current.map(item => item.id === entry.id ? {...item,content,modified:new Date().toISOString()} : item))
    setOpened(current => current?.id === entry.id ? {...current,content} : current)
  }

  const title = section === "home" ? "ภาพรวม" : section === "files" ? (currentFolder?.name || "ไฟล์ทั้งหมด") : section === "media" ? "รูปภาพและสื่อ" : section === "recent" ? "เปิดล่าสุด" : section === "trash" ? "ถังขยะ" : "เครื่องมือ"
  const showListing = ["files","media","recent","trash"].includes(section)

  return <main className={"mobile-workspace " + (opened ? "has-preview" : "")}>
    <header className="mw-header">
      <button className="mw-brand" onClick={() => {setSection("home");setFolderId(null);setSelectedIds([])}} aria-label="หน้าแรก"><span className="mw-brand-mark">M</span><span><b>Money102</b><small>DOCUMENT WORKSPACE</small></span></button>
      <button className="mw-avatar" aria-label="เมนูบัญชี">M</button>
    </header>

    <section className="mw-page-heading">
      <div><p className="mw-eyebrow">พื้นที่จัดเก็บส่วนตัว</p><h1>{title}</h1><p>จัดเก็บ ค้นหา เปิดดู และจัดการไฟล์</p></div>
      {section === "files" && <button className="mw-icon-button" onClick={() => setShowFolderDialog(true)} aria-label="สร้างโฟลเดอร์">＋<small>โฟลเดอร์</small></button>}
    </section>

    {section === "home" && <section className="mw-home">
      <div className="mw-storage-card">
        <div className="mw-card-top"><span>LIBRARY OVERVIEW</span><span className="mw-card-symbol">▤</span></div>
        <strong>{allFiles.length}</strong><b>ไฟล์ในคลัง</b>
        <div className="mw-storage-meta"><span>{active.filter(item => item.kind === "folder").length} โฟลเดอร์</span><span>{formatSize(allFiles.reduce((sum,item)=>sum+item.size,0))} รวม</span></div>
      </div>
      <div className="mw-stat-grid">
        <button onClick={() => {setSection("files");setFolderId(null);setExtensionFilter("")}}><span className="mw-stat-icon">▤</span><strong>{allFiles.length}</strong><small>ไฟล์ทั้งหมด</small></button>
        <button onClick={() => setSection("media")}><span className="mw-stat-icon">▧</span><strong>{mediaFiles.length}</strong><small>รูปและสื่อ</small></button>
        <button onClick={() => setSection("files")}><span className="mw-stat-icon">PDF</span><strong>{pdfFiles.length}</strong><small>เอกสาร PDF</small></button>
      </div>
      <div className="mw-action-card">
        <div><b>เริ่มต้นใช้งาน</b><p>เพิ่มไฟล์จากอุปกรณ์ของคุณ</p></div>
        <button className="mw-primary-button" onClick={() => uploadRef.current?.click()} disabled={busy}>{busy ? "กำลังเพิ่ม…" : "＋ อัปโหลดไฟล์"}</button>
      </div>
      <div className="mw-home-section">
        <div className="mw-section-title"><b>เข้าถึงด่วน</b></div>
        <div className="mw-shortcuts">
          <button onClick={() => {setSection("files");setFolderId(null)}}><span>▤</span><b>ไฟล์ทั้งหมด</b><small>ค้นหาและจัดการ</small></button>
          <button onClick={() => setSection("media")}><span>▧</span><b>สื่อ</b><small>รูป วิดีโอ และเสียง</small></button>
          <button onClick={() => setSection("recent")}><span>◷</span><b>เปิดล่าสุด</b><small>ไฟล์ที่เพิ่งใช้งาน</small></button>
          <button onClick={() => setSection("trash")}><span>♲</span><b>ถังขยะ</b><small>กู้คืนรายการ</small></button>
        </div>
      </div>
      <div className="mw-home-section">
        <div className="mw-section-title"><b>เพิ่มล่าสุด</b><button onClick={() => setSection("recent")}>ดูทั้งหมด →</button></div>
        <div className="mw-file-list">
          {allFiles.slice().sort((a,b)=>Date.parse(b.modified)-Date.parse(a.modified)).slice(0,4).map(entry => <FileRow key={entry.id} entry={entry} onOpen={() => void openEntry(entry)} onMore={() => renameEntry(entry)} previewed={opened?.id===entry.id} />)}
          {!allFiles.length && <EmptyState title="ยังไม่มีไฟล์" detail="อัปโหลดไฟล์เพื่อเริ่มต้นสร้างคลังเอกสาร" action="เลือกไฟล์" onAction={() => uploadRef.current?.click()} />}
        </div>
      </div>
    </section>}

    {showListing && <section className="mw-library">
      {section === "files" && <div className="mw-breadcrumb">
        {currentFolder && <button className="mw-folder-back" onClick={() => {setFolderId(currentFolder.parentId || null);setSelectedIds([]);setQuery("")}} aria-label="กลับไปยังโฟลเดอร์ก่อนหน้า"><span aria-hidden="true">←</span> กลับ</button>}
        <button onClick={() => {setFolderId(null);setSelectedIds([]);setQuery("")}}>คลังไฟล์</button>
        {breadcrumbs.map(item => <span key={item.id}> / <button onClick={() => {setFolderId(item.id);setSelectedIds([]);setQuery("")}}>{item.name}</button></span>)}
      </div>}
      <label className="mw-search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="ค้นหาชื่อไฟล์หรือโฟลเดอร์…" /><kbd>ค้นหา</kbd></label>
      {section === "files" && <><div className="mw-library-summary"><b>{allFiles.length.toLocaleString("th-TH")} ไฟล์ในคลังทั้งหมด</b><span>รวมทุกโฟลเดอร์ · แยกตามนามสกุล</span></div><div className="mw-filter-strip">
        <button className={!extensionFilter?"active":""} onClick={() => {setFolderId(null);setExtensionFilter("")}}>ทุกไฟล์ <b>{allFiles.length}</b></button>
        {extensionCounts.map(([ext,count]) => <button key={ext} className={extensionFilter===ext?"active":""} onClick={() => {setFolderId(null);setExtensionFilter(ext)}}>{ext === "(ไม่มีนามสกุล)" ? "ไม่มีนามสกุล" : "."+ext} <b>{count}</b></button>)}
      </div></>}
      {section === "trash" && <p className="mw-helper">รายการที่ลบจะอยู่ในถังขยะจนกว่าจะถูกลบถาวรจากระบบเดิม</p>}
      <div className="mw-list-toolbar">
        <span>{visible.length} รายการ</span>
        <div>
          <select aria-label="เรียงตาม" value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="modified">แก้ไขล่าสุด</option><option value="name">ชื่อ</option><option value="size">ขนาด</option></select>
          <button className={view==="list"?"active":""} onClick={() => setView("list")} aria-label="มุมมองรายการ">☰</button>
          <button className={view==="grid"?"active":""} onClick={() => setView("grid")} aria-label="มุมมองตาราง">▦</button>
        </div>
      </div>
      {selectedIds.length > 0 && <div className="mw-bulk-bar"><b>เลือก {selectedIds.length} รายการ</b><button onClick={() => section === "trash" ? restoreIds(selectedIds) : deleteIds(selectedIds)}>{section === "trash" ? "กู้คืน" : "ย้ายไปถังขยะ"}</button><button onClick={() => setSelectedIds([])}>ยกเลิก</button></div>}
      {view === "list" ? <div className="mw-file-list">
        {visible.map(entry => <FileRow key={entry.id} entry={entry} selected={selectedIds.includes(entry.id)} onSelect={() => toggleSelected(entry.id)} onOpen={() => section === "trash" ? toggleSelected(entry.id) : void openEntry(entry)} onMore={() => section === "trash" ? restoreIds([entry.id]) : renameEntry(entry)} trash={section==="trash"} previewed={opened?.id===entry.id} />)}
      </div> : <div className="mw-file-grid">
        {visible.map(entry => <button key={entry.id} className={"mw-grid-item " + (selectedIds.includes(entry.id)?"selected ":"") + (opened?.id===entry.id?"previewed":"")} onClick={() => section === "trash" ? toggleSelected(entry.id) : void openEntry(entry)} onContextMenu={event => {event.preventDefault();toggleSelected(entry.id)}}>
          <span className="mw-grid-select" onClick={event => {event.stopPropagation();toggleSelected(entry.id)}}>{selectedIds.includes(entry.id)?"✓":"○"}</span>
          <Thumbnail entry={entry}/>
          <b>{entry.name}</b><small>{entry.kind==="folder"?"โฟลเดอร์":formatSize(entry.size)}</small>
        </button>)}
      </div>}
      {!visible.length && <EmptyState title={query?"ไม่พบรายการที่ค้นหา":section==="trash"?"ถังขยะว่าง":"ยังไม่มีไฟล์ในหมวดนี้"} detail={query?"ลองค้นหาด้วยคำอื่น":"เพิ่มไฟล์หรือเลือกหมวดหมู่อื่น"} action={section==="trash"?"กลับหน้าคลัง":"เพิ่มไฟล์"} onAction={() => section==="trash" ? setSection("files") : uploadRef.current?.click()} />}
    </section>}

    {section === "tools" && <section className="mw-tools">
      <div className="mw-tool-intro"><b>เครื่องมือจัดการไฟล์</b><p>เปิดไฟล์ที่รองรับเพื่อใช้เครื่องมือดู แก้ไข และแปลงไฟล์ในหน้าตัวอย่าง</p></div>
      {[{icon:"▤",name:"ดูเอกสาร",detail:"PDF, Word, Excel และ PowerPoint"},{icon:"✎",name:"แก้ไขไฟล์",detail:"แก้ไขเอกสารและบันทึกกลับในคลัง"},{icon:"⇄",name:"แปลงไฟล์",detail:"แปลงรูปภาพ CSV และ JSON ตามชนิดที่รองรับ"}].map(tool => <div className="mw-tool-row" key={tool.name}><span>{tool.icon}</span><div><b>{tool.name}</b><small>{tool.detail}</small></div></div>)}
      <button className="mw-primary-button" onClick={() => {setSection("files");setFolderId(null)}}>เลือกไฟล์เพื่อเริ่มใช้งาน</button>
    </section>}

    {notice && <div className="mw-toast" role="status">{notice}<button onClick={() => setNotice("")}>×</button></div>}
    <input ref={uploadRef} className="mw-hidden-input" type="file" multiple onChange={event => void upload(event.target.files)} />

    <nav className="mw-bottom-nav" aria-label="เมนูหลัก">
      <button className={section==="home"?"active":""} onClick={() => setSection("home")}><span>⌂</span>หน้าหลัก</button>
      <button className={section==="files"?"active":""} onClick={() => {setSection("files");setFolderId(null)}}><span>▤</span>ไฟล์</button>
      <button className={section==="media"?"active":""} onClick={() => setSection("media")}><span>▧</span>สื่อ</button>
      <button className={section==="tools"?"active":""} onClick={() => setSection("tools")}><span>⌘</span>เครื่องมือ</button>
    </nav>

    {showFolderDialog && <div className="mw-dialog-backdrop" role="presentation" onClick={() => setShowFolderDialog(false)}><form className="mw-dialog" onSubmit={event => {event.preventDefault();createFolder()}} onClick={event => event.stopPropagation()}><b>สร้างโฟลเดอร์ใหม่</b><input autoFocus value={folderName} onChange={event => setFolderName(event.target.value)} placeholder="ชื่อโฟลเดอร์" maxLength={80}/><div><button type="button" onClick={() => setShowFolderDialog(false)}>ยกเลิก</button><button className="mw-primary-button" type="submit" disabled={!folderName.trim()}>สร้างโฟลเดอร์</button></div></form></div>}

    {opened && <div className="mw-preview-backdrop" role="dialog" aria-modal="true" aria-label={"ตัวอย่าง " + opened.name}>
      <section className="mw-preview-sheet">
        <header><div><b>{opened.name}</b><small>{fileLabel(opened.name)} · {formatSize(opened.size)}</small></div><button className="mw-preview-close" onClick={() => setOpened(null)} aria-label="ปิดตัวอย่าง">×</button></header>
        <div className="mw-preview-content"><DocumentViewer key={opened.id} entry={opened} onSave={saveText} onSaveOffice={async (entry,file) => {await storeUploadedFile(entry.storageId||entry.id,file);setEntries(current=>current.map(item=>item.id===entry.id?{...item,file,size:file.size,modified:new Date().toISOString()}:item));setOpened(current=>current?.id===entry.id?{...current,file,size:file.size}:current)}} /></div>
        <button className="mw-preview-floating-back" onClick={() => setOpened(null)} aria-label="กลับไปยังรายการไฟล์"><span aria-hidden="true">←</span> กลับไปยังไฟล์</button>
      </section>
    </div>}
  </main>
}


function decodeXml(value: string) {
  return value.replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&apos;/g,"'")
}
function xmlText(xml: string) {
  return [...xml.matchAll(/<(?:t|a:t|v)(?:\s[^>]*)?>([\s\S]*?)<\/(?:t|a:t|v)>/g)].map(match => decodeXml(match[1])).join("")
}
function spreadsheetSvg(rows: string[][], name: string) {
  const shown = rows.slice(0,5).map(row => row.slice(0,4))
  const cols = Math.max(1, ...shown.map(row => row.length))
  const cellW = 220 / cols, cellH = 22, height = Math.max(78, shown.length * cellH + 12)
  const cells = shown.map((row,ri) => row.map((value,ci) => {
    const x=ci*cellW, y=ri*cellH+6
    const safe=String(value ?? "").slice(0,24).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;")
    return '<rect x="'+x+'" y="'+y+'" width="'+cellW+'" height="'+cellH+'" fill="'+(ri===0?"#fff1e5":"#ffffff")+'" stroke="#e5e9ed"/><text x="'+(x+5)+'" y="'+(y+14)+'" font-size="8" fill="'+(ri===0?"#a95b2b":"#52616c")+'" font-family="Arial,sans-serif">'+safe+'</text>'
  }).join("")).join("")
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="220" height="'+height+'" viewBox="0 0 220 '+height+'"><rect width="220" height="'+height+'" rx="8" fill="#f7f9fa"/>'+cells+'</svg>'
  return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg)
}
async function xlsxThumbnail(file: Blob, name: string) {
  const archive=unzipSync(new Uint8Array(await file.arrayBuffer()))
  const read=(path:string)=>archive[path]?strFromU8(archive[path]):""
  const sharedXml=read("xl/sharedStrings.xml")
  const shared=[...sharedXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(match=>xmlText(match[1]))
  const sheet=read("xl/worksheets/sheet1.xml")
  if(!sheet) return spreadsheetSvg([[name],["Excel workbook"],["Preview unavailable"]],name)
  const rows=[...sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].slice(0,5).map(row=>{
    const cells:[number,string][]=[...row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(cell=>{
      const attrs=cell[1], body=cell[2]||""
      const ref=attrs.match(/\br="([A-Z]+)\d+"/)?.[1]||"A"
      const col=[...ref].reduce((n,ch)=>n*26+ch.charCodeAt(0)-64,0)-1
      const type=attrs.match(/\bt="([^"]+)"/)?.[1]
      const raw=type==="s" ? shared[Number(body.match(/<v>([\s\S]*?)<\/v>/)?.[1])]||"" : type==="inlineStr" ? xmlText(body) : decodeXml(body.match(/<v>([\s\S]*?)<\/v>/)?.[1]||"")
      return [col,raw]
    })
    const result:string[]=[]
    for(const [col,value] of cells) if(col>=0&&col<4) result[col]=value
    return result
  })
  return spreadsheetSvg(rows,name)
}
function csvThumbnail(text: string, name: string) {
  const delimiter=name.toLowerCase().endsWith(".tsv")?"\t":","
  const rows:string[][]=[]
  for(const line of text.replace(/^\uFEFF/,"").split(/\r?\n/).slice(0,5)) rows.push(line.split(delimiter).slice(0,4).map(cell=>cell.replace(/^"|"$/g,"").replace(/""/g,'"')))
  return spreadsheetSvg(rows,name)
}
function Thumbnail({entry}: {entry:Entry}) {
  const [src,setSrc]=useState("")
  useEffect(()=>{
    let alive=true, objectUrl=""
    setSrc("")
    async function create() {
      if(entry.kind!=="file") return
      const ext=extension(entry.name)
      let file:File|null=entry.file||null
      if(!file&&entry.storageId) {
        try { file=await getUploadedFile(entry.storageId) } catch { file=null }
      }
      // Older library entries may store their payload in the legacy content field
      // rather than the newer IndexedDB storageId field.
      if(!file&&entry.content) {
        try {
          const blob=entry.content.startsWith("data:")
            ? await (await fetch(entry.content)).blob()
            : new Blob([entry.content],{type:"text/plain;charset=utf-8"})
          file=new File([blob],entry.name,{type:blob.type||"application/octet-stream"})
        } catch { file=null }
      }
      if(!alive||!file) return
      try {
        if(["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg"].includes(ext)) {
          objectUrl=URL.createObjectURL(file)
          if(alive) setSrc(objectUrl)
        } else if(["xlsx"].includes(ext)) {
          const preview=await xlsxThumbnail(file,entry.name)
          if(alive) setSrc(preview)
        } else if(["csv","tsv"].includes(ext)) {
          const preview=csvThumbnail(await file.text(),entry.name)
          if(alive) setSrc(preview)
        } else if(["mp4","webm","mov","m4v","mpeg","mpg"].includes(ext)) {
          const video=document.createElement("video")
          objectUrl=URL.createObjectURL(file)
          video.muted=true; video.preload="metadata"; video.src=objectUrl
          await new Promise<void>(resolve=>{
            const done=()=>resolve()
            video.addEventListener("loadeddata",done,{once:true})
            video.addEventListener("error",done,{once:true})
            window.setTimeout(done,1800)
          })
          if(video.videoWidth&&video.videoHeight) {
            const canvas=document.createElement("canvas")
            canvas.width=220; canvas.height=124
            const ctx=canvas.getContext("2d")
            if(ctx) { ctx.drawImage(video,0,0,canvas.width,canvas.height); if(alive) setSrc(canvas.toDataURL("image/jpeg",.72)) }
          }
        } else if(["pdf","doc","docx","docm","odt","rtf","ppt","pptx"].includes(ext)) {
          const label=ext.toUpperCase()
          const svg='<svg xmlns="http://www.w3.org/2000/svg" width="220" height="124" viewBox="0 0 220 124"><rect width="220" height="124" rx="8" fill="#f6f8fa"/><path d="M70 15h57l25 25v70H70z" fill="#fff" stroke="#dfe5e9"/><path d="M127 15v25h25" fill="#fff3e9" stroke="#dfe5e9"/><rect x="83" y="54" width="55" height="6" rx="3" fill="#e9edf0"/><rect x="83" y="68" width="42" height="5" rx="2" fill="#e9edf0"/><rect x="83" y="81" width="48" height="5" rx="2" fill="#e9edf0"/><text x="110" y="101" text-anchor="middle" font-size="9" font-family="Arial" fill="#d87536">'+label+'</text></svg>'
          if(alive) setSrc("data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg))
        }
      } catch { /* keep the file-type fallback */ }
    }
    void create()
    return ()=>{alive=false;if(objectUrl)URL.revokeObjectURL(objectUrl)}
  },[entry.id,entry.name,entry.storageId,entry.file,entry.content])
  return <span className="mw-thumbnail">{src?<img src={src} alt="" loading="lazy"/>:<FileMark name={entry.name} folder={entry.kind==="folder"}/>}</span>
}

function FileRow({entry,selected=false,previewed=false,onSelect,onOpen,onMore,trash=false}:{entry:Entry;selected?:boolean;previewed?:boolean;onSelect?:()=>void;onOpen:()=>void;onMore:()=>void;trash?:boolean}) {
  return <article className={"mw-file-row " + (selected?"selected ":"") + (previewed?"previewed":"")}>
    {onSelect && <button className="mw-row-check" onClick={onSelect} aria-label={selected?"ยกเลิกการเลือก":"เลือกไฟล์"}>{selected?"✓":"○"}</button>}
    <button className="mw-file-main" onClick={onOpen}>
      <Thumbnail entry={entry}/>
      <span className="mw-file-info"><b>{entry.name}</b><small>{entry.kind==="folder"?"โฟลเดอร์":fileLabel(entry.name)+" · "+formatSize(entry.size)} · {new Date(entry.modified).toLocaleDateString("th-TH")}</small></span>
      <span className="mw-file-chevron">›</span>
    </button>
    <button className="mw-file-more" onClick={onMore} aria-label={trash?"กู้คืน "+entry.name:"เปลี่ยนชื่อ "+entry.name}>{trash?"↶":"⋯"}</button>
  </article>
}
function EmptyState({title,detail,action,onAction}:{title:string;detail:string;action:string;onAction:()=>void}) {
  return <div className="mw-empty"><span>▤</span><b>{title}</b><p>{detail}</p><button onClick={onAction}>{action}</button></div>
}
