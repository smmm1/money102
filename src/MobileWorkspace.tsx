import { useMemo, useRef, useState } from "react"
import DocumentViewer from "./DocumentViewer"
import { getUploadedFile, storeUploadedFile, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import "./mobile-workspace.css"

type Section = "all" | "media" | "recent"
const mediaExtensions = new Set(["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg","mp4","webm","mov","m4v","mpeg","mpg","mp3","wav","ogg","m4a","aac","flac"])
function extension(name: string) { return name.includes(".") ? name.split(".").pop()!.toLowerCase() : "" }
function fileKind(name: string) {
  const ext = extension(name)
  if (["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg"].includes(ext)) return "รูปภาพ"
  if (["mp4","webm","mov","m4v","mpeg","mpg"].includes(ext)) return "วิดีโอ"
  if (["mp3","wav","ogg","m4a","aac","flac"].includes(ext)) return "เสียง"
  if (ext === "pdf") return "PDF"
  if (["doc","docx","odt","rtf"].includes(ext)) return "เอกสาร"
  if (["xls","xlsx","csv","ods"].includes(ext)) return "ตาราง"
  if (["ppt","pptx","odp"].includes(ext)) return "งานนำเสนอ"
  return ext ? ext.toUpperCase() : "ไฟล์"
}
function formatSize(bytes: number) {
  if (bytes < 1024) return bytes + " B"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
  return (bytes / (1024 * 1024)).toFixed(1) + " MB"
}
function iconFor(name: string) {
  const ext = extension(name)
  if (ext === "pdf") return "PDF"
  if (["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg"].includes(ext)) return "IMG"
  if (["mp4","webm","mov","m4v","mpeg","mpg"].includes(ext)) return "▶"
  if (["mp3","wav","ogg","m4a","aac","flac"].includes(ext)) return "♫"
  if (["doc","docx","odt","rtf"].includes(ext)) return "W"
  if (["xls","xlsx","csv","ods"].includes(ext)) return "X"
  if (["ppt","pptx","odp"].includes(ext)) return "P"
  return "FILE"
}

export default function MobileWorkspace() {
  const { entries, setEntries } = useWindowsExplorerStore()
  const [section, setSection] = useState<Section>("all")
  const [query, setQuery] = useState("")
  const [selected, setSelected] = useState<Entry | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState("")
  const uploadRef = useRef<HTMLInputElement>(null)
  const files = useMemo(() => entries.filter(entry => entry.kind === "file" && !entry.deleted), [entries])
  const visible = useMemo(() => {
    let result = [...files]
    if (section === "media") result = result.filter(entry => mediaExtensions.has(extension(entry.name)))
    if (section === "recent") result.sort((a,b) => Date.parse(b.modified) - Date.parse(a.modified))
    else result.sort((a,b) => a.name.localeCompare(b.name, "th"))
    if (query.trim()) result = result.filter(entry => entry.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    return result
  }, [files, section, query])
  const mediaCount = files.filter(entry => mediaExtensions.has(extension(entry.name))).length

  async function upload(filesToUpload: FileList | null) {
    if (!filesToUpload?.length) return
    setBusy(true)
    setNotice("")
    let added = 0
    try {
      for (const file of Array.from(filesToUpload)) {
        const id = typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : "file-" + Date.now() + "-" + Math.random().toString(36).slice(2)
        await storeUploadedFile(id, file)
        const entry: Entry = { id, name: file.name, kind: "file", parentId: null, size: file.size, modified: new Date().toISOString(), deleted: false, storageId: id, file }
        setEntries(current => [entry, ...current.filter(item => item.id !== id)])
        added++
      }
      setSection("all")
      setNotice("เพิ่มไฟล์ " + added + " รายการแล้ว")
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "อัปโหลดไฟล์ไม่สำเร็จ")
    } finally {
      setBusy(false)
      if (uploadRef.current) uploadRef.current.value = ""
    }
  }

  async function openEntry(entry: Entry) {
    setSelected(entry)
    if (!entry.file && entry.storageId) {
      try {
        const file = await getUploadedFile(entry.storageId)
        if (file) setSelected(current => current?.id === entry.id ? { ...current, file } : current)
      } catch { setNotice("เปิดไฟล์จากพื้นที่จัดเก็บในอุปกรณ์ไม่สำเร็จ") }
    }
  }

  function saveText(entry: Entry, content: string) {
    setEntries(current => current.map(item => item.id === entry.id ? { ...item, content, modified: new Date().toISOString() } : item))
    setSelected(current => current?.id === entry.id ? { ...current, content } : current)
  }

  function removeEntry(entry: Entry) {
    if (!window.confirm("ย้าย “" + entry.name + "” ไปถังรีไซเคิลหรือไม่?")) return
    setEntries(current => current.map(item => item.id === entry.id ? { ...item, deleted: true, modified: new Date().toISOString() } : item))
    setSelected(null)
  }

  return <main className="mobile-workspace">
    <header className="mw-header">
      <div className="mw-brand"><span className="mw-brand-mark">M</span><div><b>Money102</b><small>คลังเอกสารส่วนตัว</small></div></div>
      <button className="mw-avatar" aria-label="บัญชีผู้ใช้">M</button>
    </header>
    <section className="mw-intro">
      <p className="mw-eyebrow">พื้นที่จัดเก็บไฟล์</p>
      <h1>เอกสารของคุณ</h1>
      <p>จัดเก็บ ค้นหา และเปิดดูไฟล์ได้จากที่เดียว</p>
      <div className="mw-stats">
        <div><strong>{files.length}</strong><span>ไฟล์ทั้งหมด</span></div>
        <div><strong>{mediaCount}</strong><span>รูปและสื่อ</span></div>
        <div><strong>{files.filter(item => extension(item.name) === "pdf").length}</strong><span>PDF</span></div>
      </div>
    </section>
    <section className="mw-library">
      <div className="mw-section-heading"><div><h2>คลังไฟล์</h2><p>เลือกไฟล์เพื่อเปิดดูตัวอย่าง</p></div><button className="mw-upload-button" onClick={() => uploadRef.current?.click()} disabled={busy}>{busy ? "กำลังเพิ่ม…" : "+ เพิ่มไฟล์"}</button></div>
      <input ref={uploadRef} className="mw-hidden-input" type="file" multiple onChange={event => void upload(event.target.files)} />
      <label className="mw-search"><span>⌕</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="ค้นหาชื่อไฟล์…" /><kbd>ค้นหา</kbd></label>
      <nav className="mw-tabs" aria-label="ประเภทไฟล์">
        <button className={section === "all" ? "active" : ""} onClick={() => setSection("all")}>ทั้งหมด</button>
        <button className={section === "media" ? "active" : ""} onClick={() => setSection("media")}>รูปและสื่อ</button>
        <button className={section === "recent" ? "active" : ""} onClick={() => setSection("recent")}>ล่าสุด</button>
      </nav>
      {notice && <div className="mw-notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="ปิด">×</button></div>}
      <div className="mw-file-list">
        {visible.length ? visible.map(entry => <article className="mw-file-row" key={entry.id}>
          <button className={"mw-file-main " + (selected?.id === entry.id ? "selected" : "")} onClick={() => void openEntry(entry)}>
            <span className={"mw-file-icon mw-file-" + extension(entry.name)}>{iconFor(entry.name)}</span>
            <span className="mw-file-info"><b>{entry.name}</b><small>{fileKind(entry.name)} · {formatSize(entry.size)}</small></span>
            <span className="mw-file-chevron">›</span>
          </button>
          <button className="mw-file-more" aria-label={"ลบ " + entry.name} onClick={() => removeEntry(entry)}>⋯</button>
        </article>) : <div className="mw-empty"><span>▤</span><b>{query ? "ไม่พบไฟล์ที่ค้นหา" : "ยังไม่มีไฟล์ในรายการนี้"}</b><p>{query ? "ลองค้นหาด้วยชื่ออื่น" : "กด “เพิ่มไฟล์” เพื่อเลือกเอกสาร รูปภาพ หรือวิดีโอจากเครื่อง"}</p><button onClick={() => uploadRef.current?.click()}>เลือกไฟล์จากอุปกรณ์</button></div>}
      </div>
    </section>
    <nav className="mw-bottom-nav" aria-label="เมนูหลัก">
      <button className={section === "all" ? "active" : ""} onClick={() => setSection("all")}><span>▤</span>ไฟล์</button>
      <button className={section === "media" ? "active" : ""} onClick={() => setSection("media")}><span>▧</span>รูปและสื่อ</button>
      <button className={section === "recent" ? "active" : ""} onClick={() => setSection("recent")}><span>◷</span>ล่าสุด</button>
      <button onClick={() => uploadRef.current?.click()}><span>＋</span>เพิ่มไฟล์</button>
    </nav>
    {selected && <div className="mw-preview-backdrop" role="dialog" aria-modal="true" aria-label={"ตัวอย่าง " + selected.name}>
      <section className="mw-preview-sheet">
        <header><div><b>{selected.name}</b><small>{fileKind(selected.name)} · {formatSize(selected.size)}</small></div><button onClick={() => setSelected(null)} aria-label="ปิดตัวอย่าง">×</button></header>
        <div className="mw-preview-content"><DocumentViewer key={selected.id} entry={selected} onSave={saveText} onSaveOffice={async (entry, file) => { await storeUploadedFile(entry.storageId || entry.id, file); setEntries(current => current.map(item => item.id === entry.id ? { ...item, file, size: file.size, modified: new Date().toISOString() } : item)); setSelected(current => current?.id === entry.id ? { ...current, file, size: file.size } : current) }} /></div>
      </section>
    </div>}
  </main>
}
