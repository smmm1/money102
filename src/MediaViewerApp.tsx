import { useMemo, useState } from "react"
import type { Entry } from "./WindowsExplorer"
import DocumentViewer from "./DocumentViewer"

const imageTypes = new Set(["png","apng","jpg","jpeg","gif","webp","bmp","avif","svg"])
const mediaTypes = new Set(["pdf", ...imageTypes, "mp3","wav","ogg","oga","m4a","aac","mp4","webm","mov","m4v","mpeg","mpg"])
function extension(name: string) { return name.split(".").pop()?.toLowerCase() || "" }

export default function MediaViewerApp({ entries, onOpen }: { entries: Entry[]; onOpen: (entry: Entry) => void }) {
  const files = useMemo(() => entries.filter(entry => !entry.deleted && entry.kind === "file" && mediaTypes.has(extension(entry.name))).sort((a,b) => a.name.localeCompare(b.name)), [entries])
  const [selectedId, setSelectedId] = useState("")
  const selected = files.find(entry => entry.id === selectedId) || files[0] || null
  const images = files.filter(entry => imageTypes.has(extension(entry.name))).length
  const pdfs = files.filter(entry => extension(entry.name) === "pdf").length
  return <div className="w7-media-app">
    <header className="w7-media-toolbar"><div><span className="w7-media-app-icon">▧</span><div><b>Windows Media & Photo Viewer</b><small>Browse and preview files without downloading</small></div></div><button disabled={!selected} onClick={() => selected && onOpen(selected)}>Open in its own window</button></header>
    <div className="w7-media-layout">
      <aside className="w7-media-sidebar"><div className="w7-media-sidebar-title">Media Library</div><div className="w7-media-counts"><span>Pictures <b>{images}</b></span><span>PDF files <b>{pdfs}</b></span></div>
        {files.length ? files.map(entry => { const ext = extension(entry.name); const icon = ext === "pdf" ? "PDF" : imageTypes.has(ext) ? "IMG" : "▶"; return <button key={entry.id} className={selected?.id === entry.id ? "selected" : ""} onClick={() => setSelectedId(entry.id)} onDoubleClick={() => onOpen(entry)}><i>{icon}</i><span><b>{entry.name}</b><small>{ext.toUpperCase()} · {Math.max(1, Math.round(entry.size / 1024))} KB</small></span></button> }) : <p className="w7-media-empty-list">Upload a PDF, picture, animation or video to see it here.</p>}
      </aside>
      <main className="w7-media-preview">{selected ? <DocumentViewer key={selected.id} entry={selected} /> : <div className="w7-media-welcome"><span>▧</span><h2>No media files yet</h2><p>Upload a PDF, image, GIF, animated SVG or video. It will appear here for in-window viewing.</p></div>}</main>
    </div>
    <footer className="w7-media-status">{selected ? selected.name : "Ready"}<span>{files.length} files in library</span></footer>
  </div>
}
