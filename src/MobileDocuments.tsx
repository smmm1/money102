import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react"
import DocumentViewer from "./DocumentViewer"
import { listCloudFiles } from "./cloud-files"
import { getUploadedFile, storeUploadedFile, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import "./mobile-documents.css"

type MobileTab = "home" | "files" | "recent" | "settings"
type FileFilter = "all" | "pdf" | "images" | "videos" | "documents"

function extension(name: string) {
  return name.includes(".") ? name.split(".").pop()!.toLowerCase() : ""
}

function fileGroup(name: string): Exclude<FileFilter, "all"> {
  const ext = extension(name)
  if (ext === "pdf") return "pdf"
  if (["png", "apng", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"].includes(ext)) return "images"
  if (["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"].includes(ext)) return "videos"
  return "documents"
}

function fileMark(name: string) {
  const ext = extension(name)
  if (ext === "pdf") return { label: "PDF", tone: "pdf" }
  if (["png", "apng", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"].includes(ext)) return { label: "IMG", tone: "image" }
  if (["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"].includes(ext)) return { label: "VID", tone: "video" }
  if (["doc", "docx", "docm", "odt", "rtf"].includes(ext)) return { label: "W", tone: "word" }
  if (["xls", "xlsx", "xlsm", "ods", "csv", "tsv"].includes(ext)) return { label: "X", tone: "excel" }
  if (["ppt", "pptx", "pptm", "odp"].includes(ext)) return { label: "P", tone: "slides" }
  return { label: ext.slice(0, 3).toUpperCase() || "FILE", tone: "generic" }
}

function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(0) + " KB"
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB"
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB"
}

function modifiedTime(value: string) {
  if (!value) return 0
  const iso = Date.parse(value)
  if (!Number.isNaN(iso)) return iso
  const thaiDate = value.match(/^(\\d{1,2})\\/(\\d{1,2})\\/(\\d{4})$/)
  if (thaiDate) {
    const [, day, month, buddhistYear] = thaiDate
    return new Date(Number(buddhistYear) - 543, Number(month) - 1, Number(day)).getTime()
  }
  return 0
}
function formatDate(value: string) {
  if (!value) return "ไม่ระบุวันที่"
  if (/^\\d{4}-\\d{2}-\\d{2}T/.test(value)) {
    const date = new Date(value)
    if (!Number.isNaN(date.getTime())) return date.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "numeric" })
  }
  return value
}

function MobileGlyph({ name }: { name: "home" | "folder" | "clock" | "settings" | "search" | "upload" | "back" | "close" | "more" | "chevron" | "file" | "folder-open" }) {
  const paths: Record<typeof name, string> = {
    home: "M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z",
    folder: "M3 6.5h7l2 2h9v11H3z",
    clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm0 4v5l3.5 2",
    settings: "M12 3v2m0 14v2M3 12h2m14 0h2M5.6 5.6 7 7m10 10 1.4 1.4m0-12.8L17 7M7 17l-1.4 1.4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z",
    search: "m20 20-4.5-4.5M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
    upload: "M12 16V4m-5 5 5-5 5 5M4 16v4h16v-4",
    back: "m15 18-6-6 6-6M9 12h12",
    close: "m6 6 12 12M18 6 6 18",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    chevron: "m9 18 6-6-6-6",
    file: "M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h7",
    "folder-open": "M3 7h7l2 2h9l-2 11H2z"
  }
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]} /></svg>
}

export default function MobileDocuments() {
  const { entries, setEntries } = useWindowsExplorerStore()
  const [tab, setTab] = useState<MobileTab>("home")
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState<FileFilter>("all")
  const [folderId, setFolderId] = useState<string | null>(null)
  const [preview, setPreview] = useState<Entry | null>(null)
  const [notice, setNotice] = useState("")
  const [uploading, setUploading] = useState(false)
  const [showFilters, setShowFilters] = useState(false)
  const [cloudStatus, setCloudStatus] = useState<"checking" | "ready" | "offline">("checking")
  const uploadRef = useRef<HTMLInputElement>(null)

  const files = useMemo(
    () => entries.filter(entry => entry.kind === "file" && !entry.deleted),
    [entries]
  )
  const folders = useMemo(
    () => entries.filter(entry => entry.kind === "folder" && !entry.deleted),
    [entries]
  )
  const totalBytes = files.reduce((sum, entry) => sum + entry.size, 0)
  const today = new Date(); today.setHours(0, 0, 0, 0)\n  const monthCount = files.filter(entry => { const date = new Date(modifiedTime(entry.modified)); date.setHours(0, 0, 0, 0); return date.getTime() === today.getTime() }).length
  const recentFiles = [...files].sort((a, b) => modifiedTime(b.modified) - modifiedTime(a.modified)).slice(0, 6)
  const homeRecentFiles = query.trim() ? recentFiles.filter(entry => entry.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) : recentFiles

  const visibleFiles = useMemo(() => {
    let result = files
    if (tab === "files" && !query.trim()) {
      result = files.filter(entry => entry.parentId === folderId)
    }
    if (filter !== "all") result = result.filter(entry => fileGroup(entry.name) === filter)
    if (query.trim()) {
      const needle = query.trim().toLocaleLowerCase()
      result = result.filter(entry => entry.name.toLocaleLowerCase().includes(needle))
    }
    if (tab === "recent") result = [...result].sort((a, b) => modifiedTime(b.modified) - modifiedTime(a.modified))
    return result
  }, [files, tab, folderId, filter, query])

  const visibleFolders = useMemo(
    () => tab === "files" && !query.trim()
      ? folders.filter(entry => entry.parentId === folderId)
      : [],
    [folders, tab, folderId, query]
  )
  const currentFolder = folders.find(entry => entry.id === folderId) || null

  useEffect(() => {
    let active = true
    listCloudFiles().then(() => {
      if (active) setCloudStatus("ready")
    }).catch(() => {
      if (active) setCloudStatus("offline")
    })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (!preview?.storageId || preview.file) return
    let cancelled = false
    getUploadedFile(preview.storageId).then(file => {
      if (!file || cancelled) return
      const updated = { ...preview, file }
      setPreview(updated)
      setEntries(current => current.map(entry => entry.id === preview.id ? { ...entry, file } : entry))
    }).catch(() => {
      if (!cancelled) setNotice("ไม่สามารถเปิดไฟล์นี้ได้ในขณะนี้")
    })
    return () => { cancelled = true }
  }, [preview?.id, preview?.storageId, preview?.file, setEntries])

  async function handleUpload(event: ChangeEvent<HTMLInputElement>) {
    const selectedFiles = Array.from(event.target.files || [])
    if (!selectedFiles.length) return
    setUploading(true)
    setNotice("")
    const occupied = new Set(entries.filter(entry => !entry.deleted && entry.parentId === folderId).map(entry => entry.name.toLocaleLowerCase()))
    const added: Entry[] = []
    let skipped = 0
    let failed = 0
    for (const file of selectedFiles) {
      if (occupied.has(file.name.toLocaleLowerCase())) {
        skipped++
        continue
      }
      occupied.add(file.name.toLocaleLowerCase())
      const id = crypto.randomUUID()
      try {
        await storeUploadedFile(id, file)
        added.push({
          id,
          name: file.name,
          kind: "file",
          parentId: folderId,
          size: file.size,
          modified: new Date().toLocaleDateString("th-TH"),
          deleted: false,
          storageId: id,
          file
        })
      } catch {
        failed++
      }
    }
    if (added.length) {
      setEntries(current => [...current, ...added])
      setTab("files")
      setNotice("เพิ่มไฟล์ " + added.length + " รายการแล้ว" + (skipped ? " · ข้ามชื่อซ้ำ " + skipped + " รายการ" : "") + (failed ? " · ไม่สำเร็จ " + failed + " รายการ" : ""))
    } else {
      setNotice(failed ? "อัปโหลดไม่สำเร็จ กรุณาตรวจสอบพื้นที่จัดเก็บของเบราว์เซอร์" : "ไฟล์ที่เลือกมีชื่อซ้ำกับรายการเดิม")
    }
    setUploading(false)
    event.target.value = ""
  }

  function openFile(entry: Entry) {
    setPreview(entry)
  }

  function saveText(entry: Entry, content: string) {
    const size = new Blob([content]).size
    setEntries(current => current.map(item => item.id === entry.id ? { ...item, content, size, modified: new Date().toLocaleDateString("th-TH") } : item))
    setPreview(current => current ? { ...current, content, size } : current)
    setNotice("บันทึกการเปลี่ยนแปลงแล้ว")
  }

  async function saveOffice(entry: Entry, file: File) {
    const storageId = entry.storageId || entry.id
    await storeUploadedFile(storageId, file)
    const updated = { ...entry, file, storageId, size: file.size, modified: new Date().toLocaleDateString("th-TH") }
    setEntries(current => current.map(item => item.id === entry.id ? updated : item))
    setPreview(updated)
    setNotice("บันทึกเอกสารแล้ว")
  }

  function switchTab(next: MobileTab) {
    setTab(next)
    setQuery("")
    setFilter("all")
    setFolderId(null)
    setNotice("")
  }

  function renderFileRow(entry: Entry) {
    const mark = fileMark(entry.name)
    return <button className="m102-file-row" key={entry.id} type="button" onClick={() => openFile(entry)}>
      <span className={"m102-file-mark " + mark.tone}>{mark.label}</span>
      <span className="m102-file-copy">
        <strong>{entry.name}</strong>
        <small>{formatDate(entry.modified)} <i>·</i> {formatSize(entry.size)}</small>
      </span>
      <span className="m102-file-more" aria-hidden="true"><MobileGlyph name="more" /></span>
    </button>
  }

  return <div className="m102-mobile">
    <div className="m102-mobile-page">
      <header className="m102-mobile-header">
        <div>
          <h1>{tab === "home" ? "My Files" : tab === "files" ? (currentFolder?.name || "Documents") : tab === "recent" ? "Recent" : "Settings"}</h1>
          <p>{tab === "home" ? "พื้นที่จัดเก็บเอกสารของคุณ" : tab === "files" ? "เรียกดูและจัดการไฟล์" : tab === "recent" ? "ไฟล์ที่เพิ่มไว้ล่าสุด" : "การใช้งาน Money102"}</p>
        </div>
        {tab === "files" && folderId ? <button className="m102-icon-button" type="button" aria-label="ย้อนกลับ" onClick={() => setFolderId(currentFolder?.parentId || null)}><MobileGlyph name="back" /></button> : <span className="m102-avatar">M</span>}
      </header>

      {tab !== "settings" && <label className="m102-search">
        <MobileGlyph name="search" />
        <input value={query} onChange={event => setQuery(event.target.value)} placeholder="ค้นหาชื่อเอกสารหรือไฟล์" />
        {query && <button type="button" aria-label="ล้างการค้นหา" onClick={() => setQuery("")}><MobileGlyph name="close" /></button>}
      </label>}

      {tab === "home" && <>
        <section className="m102-summary" aria-label="สรุปพื้นที่จัดเก็บ">
          <div><strong>{files.length.toLocaleString("th-TH")}</strong><span>ไฟล์ทั้งหมด</span></div>
          <div><strong>{formatSize(totalBytes)}</strong><span>พื้นที่ไฟล์</span></div>
          <div><strong>{monthCount.toLocaleString("th-TH")}</strong><span>เพิ่มวันนี้</span></div>
        </section>
        <div className="m102-section-heading"><h2>รายการล่าสุด</h2><button type="button" onClick={() => switchTab("recent")}>ดูทั้งหมด</button></div>
        <section className="m102-file-list">
          {homeRecentFiles.length ? homeRecentFiles.map(renderFileRow) : <div className="m102-empty"><MobileGlyph name="file" /><strong>ยังไม่มีเอกสาร</strong><span>อัปโหลดไฟล์แรกของคุณเพื่อเริ่มต้น</span></div>}
        </section>
      </>}

      {tab === "files" && <>
        {!folderId && !query && <div className="m102-section-heading"><h2>โฟลเดอร์</h2><span>{folders.filter(entry => entry.parentId === null).length} โฟลเดอร์</span></div>}
        {visibleFolders.length > 0 && <section className="m102-folder-list">
          {visibleFolders.map(folder => <button key={folder.id} type="button" className="m102-folder-row" onClick={() => setFolderId(folder.id)}>
            <span className="m102-folder-symbol"><MobileGlyph name="folder" /></span>
            <span><strong>{folder.name}</strong><small>{entries.filter(entry => !entry.deleted && entry.parentId === folder.id).length} รายการ</small></span>
            <MobileGlyph name="chevron" />
          </button>)}
        </section>}
        <div className="m102-section-heading"><h2>{query ? "ผลการค้นหา" : folderId ? "ภายในโฟลเดอร์" : "ไฟล์"}</h2><button type="button" onClick={() => setShowFilters(value => !value)}>{showFilters ? "ซ่อนตัวกรอง" : "ตัวกรอง"}</button></div>
        {showFilters && <div className="m102-filter-list">
          {(["all", "pdf", "images", "videos", "documents"] as FileFilter[]).map(value => <button key={value} className={filter === value ? "active" : ""} type="button" onClick={() => setFilter(value)}>{value === "all" ? "ทั้งหมด" : value === "pdf" ? "PDF" : value === "images" ? "รูปภาพ" : value === "videos" ? "วิดีโอ" : "เอกสาร"}</button>)}
        </div>}
        <section className="m102-file-list">
          {visibleFiles.length ? visibleFiles.map(renderFileRow) : <div className="m102-empty"><MobileGlyph name="file" /><strong>ไม่พบเอกสาร</strong><span>ลองเปลี่ยนคำค้นหาหรือตัวกรอง</span></div>}
        </section>
      </>}

      {tab === "recent" && <>
        <div className="m102-section-heading"><h2>ไฟล์ล่าสุด</h2><span>{visibleFiles.length} รายการ</span></div>
        <section className="m102-file-list">
          {visibleFiles.length ? visibleFiles.map(renderFileRow) : <div className="m102-empty"><MobileGlyph name="clock" /><strong>ยังไม่มีไฟล์ล่าสุด</strong></div>}
        </section>
      </>}

      {tab === "settings" && <section className="m102-settings">
        <h2>Money102 Mobile</h2>
        <p>มือถือและ Windows 7 ใช้บัญชีเดียวกัน และซิงก์เอกสารผ่านคลังส่วนกลางเมื่อเชื่อมต่อสำเร็จ</p>
        <div><span>จำนวนเอกสาร</span><strong>{files.length.toLocaleString("th-TH")} ไฟล์</strong></div>
        <div><span>พื้นที่ไฟล์ในรายการนี้</span><strong>{formatSize(totalBytes)}</strong></div>\n        <div><span>คลังไฟล์ส่วนกลาง</span><strong>{cloudStatus === "ready" ? "เชื่อมต่อแล้ว" : cloudStatus === "checking" ? "กำลังตรวจสอบ" : "ยังไม่พร้อมใช้งาน"}</strong></div>
        <p className="m102-settings-note">{cloudStatus === "ready" ? "ไฟล์ที่เพิ่มหรือแก้ไขจะซิงก์ไปยังคลังส่วนกลาง ไฟล์เดิมในอุปกรณ์จะทยอยนำเข้าเมื่อเข้าสู่ระบบ" : "ขณะนี้คลังส่วนกลางยังไม่พร้อมใช้งาน ไฟล์ในเบราว์เซอร์นี้ยังคงอยู่ แต่ยังไม่สามารถซิงก์ไปยังอุปกรณ์อื่นได้"}</p><button className="m102-settings-logout" type="button" onClick={() => window.dispatchEvent(new Event("money102-signout"))}>ออกจากระบบ</button>
      </section>}

      {notice && <div className="m102-notice" role="status">{notice}</div>}
    </div>

    <input ref={uploadRef} className="m102-hidden-input" type="file" multiple onChange={handleUpload} />
    <button className="m102-upload-button" type="button" onClick={() => uploadRef.current?.click()} disabled={uploading}>
      <MobileGlyph name="upload" /> {uploading ? "กำลังอัปโหลด..." : "อัปโหลดเอกสาร"}
    </button>

    <nav className="m102-bottom-nav" aria-label="เมนูหลัก">
      {(["home", "files", "recent", "settings"] as MobileTab[]).map(value => <button key={value} type="button" className={tab === value ? "active" : ""} onClick={() => switchTab(value)}>
        <MobileGlyph name={value === "home" ? "home" : value === "files" ? "folder" : value === "recent" ? "clock" : "settings"} />
        <span>{value === "home" ? "หน้าหลัก" : value === "files" ? "เอกสาร" : value === "recent" ? "ล่าสุด" : "ตั้งค่า"}</span>
      </button>)}
    </nav>

    {preview && <div className="m102-preview-overlay" role="dialog" aria-modal="true" aria-label={"ดูตัวอย่าง " + preview.name}>
      <header className="m102-preview-header">
        <button type="button" className="m102-icon-button" aria-label="ปิดตัวอย่าง" onClick={() => setPreview(null)}><MobileGlyph name="back" /></button>
        <div><strong>{preview.name}</strong><small>{formatSize(preview.size)} · {formatDate(preview.modified)}</small></div>
        <button type="button" className="m102-icon-button" aria-label="ปิด" onClick={() => setPreview(null)}><MobileGlyph name="close" /></button>
      </header>
      <div className="m102-preview-body">
        <DocumentViewer key={preview.id} entry={preview} onSave={saveText} onSaveOffice={saveOffice} />
      </div>
    </div>}
  </div>
}
