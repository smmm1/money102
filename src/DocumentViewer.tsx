import { useEffect, useMemo, useState } from "react"
import type { Entry } from "./WindowsExplorer"
import { DocViewer } from "@p10node/office-engine"
import { prepareOfficePreview } from "./office-normalize.js"

function parseCsv(source: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = [], cell = "", quoted = false
  for (let i = 0; i < source.length; i++) {
    const char = source[i]
    if (char === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++ }
    else if (char === '"') quoted = !quoted
    else if (char === delimiter && !quoted) { row.push(cell); cell = "" }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i++
      row.push(cell); rows.push(row); row = []; cell = ""
    } else cell += char
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row) }
  return rows
}
function csvCell(value: unknown) {
  const text = String(value ?? "")
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
}
function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url; anchor.download = name; anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function dataUrlBlob(value: string): Blob | null {
  try {
    const [header, payload] = value.split(",", 2)
    const mime = header.match(/^data:([^;]+)/)?.[1] || "application/octet-stream"
    const binary = atob(payload)
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
    return new Blob([bytes], { type: mime })
  } catch { return null }
}

export default function DocumentViewer({ entry, onSave, onSaveAs }: { entry: Entry | null; onSave?: (entry: Entry, content: string) => void; onSaveAs?: (entry: Entry, content: string, name: string) => boolean }) {
  const [text, setText] = useState("")
  const [dirty, setDirty] = useState(false)
  const [editing, setEditing] = useState(false)
  const [textLoading, setTextLoading] = useState(false)
  const [error, setError] = useState("")
  const [imageFormat, setImageFormat] = useState("image/png")
  const [conversion, setConversion] = useState("")
  const [officeSource, setOfficeSource] = useState<{ blob: Blob; name: string; warning: string } | null>(null)
  const [officeLoading, setOfficeLoading] = useState(false)
  const [officeError, setOfficeError] = useState("")
  const [officeTab, setOfficeTab] = useState("Home")
  const [officeZoom, setOfficeZoom] = useState(100)

  const blob = useMemo(() => {
    if (!entry || entry.kind !== "file") return null
    if (entry.file) return entry.file
    if (entry.content?.startsWith("data:")) return dataUrlBlob(entry.content)
    if (entry.content !== undefined) return new Blob([entry.content], { type: "text/plain;charset=utf-8" })
    return null
  }, [entry])
  const url = useMemo(() => blob ? URL.createObjectURL(blob) : "", [blob])
  const ext = entry?.name.split(".").pop()?.toLowerCase() || ""
  const image = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"].includes(ext)
  const audio = ["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "wma"].includes(ext)
  const video = ["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"].includes(ext)
  const pdf = ext === "pdf"
  const csv = ["csv", "tsv"].includes(ext)
  const office = ["doc", "dot", "docx", "docm", "dotx", "dotm", "xls", "xlt", "xlsx", "xlsm", "xltx", "xltm", "ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odt", "ott", "fodt", "ods", "ots", "fods", "odp", "otp", "fodp", "rtf"].includes(ext)
  const officeKind = ["xls", "xlt", "xlsx", "xlsm", "xltx", "xltm", "ods", "ots", "fods"].includes(ext) ? "excel" : ["ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odp", "otp", "fodp"].includes(ext) ? "powerpoint" : "word"
  const officeName = officeKind === "excel" ? "Excel" : officeKind === "powerpoint" ? "PowerPoint" : "Word"
  const officeMark = officeKind === "excel" ? "X" : officeKind === "powerpoint" ? "P" : "W"
  const textFile = ["txt", "md", "log", "json", "xml", "html", "htm", "css", "js", "ts"].includes(ext)
  const supported = image || audio || video || pdf || csv || textFile || office

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    let cancelled = false
    setText(""); setDirty(false); setEditing(false); setError("")
    if (blob && (csv || textFile)) {
      setTextLoading(true)
      blob.text()
        .then(value => { if (!cancelled) setText(value) })
        .catch(() => { if (!cancelled) setError("Unable to read this file.") })
        .finally(() => { if (!cancelled) setTextLoading(false) })
    } else setTextLoading(false)

    return () => { cancelled = true }
  }, [blob, csv, textFile])

  useEffect(() => {
    let cancelled = false
    setOfficeSource(null)
    setOfficeError("")
    setOfficeTab("Home")
    setOfficeZoom(100)
    setOfficeLoading(false)
    if (!blob || !office || !entry) return
    setOfficeLoading(true)
    prepareOfficePreview(blob, entry.name)
      .then(source => { if (!cancelled) setOfficeSource(source) })
      .catch(reason => { if (!cancelled) setOfficeError(reason instanceof Error ? reason.message : "This Office file could not be prepared for preview.") })
      .finally(() => { if (!cancelled) setOfficeLoading(false) })
    return () => { cancelled = true }
  }, [blob, office, entry?.name])

  function saveText() {
    if (!entry || !onSave) return
    onSave(entry, text)
    setDirty(false); setEditing(false)
  }
  function saveAsText() {
    if (!entry || !onSaveAs || !text.trim()) return
    const base = entry.name.replace(/\.[^.]+$/, "")
    if (onSaveAs(entry, text, base + ".txt")) { setDirty(false); setEditing(false) }
  }
  function download() {
    if (blob && entry) downloadBlob(blob, entry.name)
  }
  async function convertImage() {
    if (!url || !entry) return
    setConversion("Converting image…")
    try {
      const source = new Image()
      source.src = url
      await new Promise<void>((resolve, reject) => { source.onload = () => resolve(); source.onerror = () => reject(new Error("The image could not be decoded.")) })
      const canvas = document.createElement("canvas")
      canvas.width = source.naturalWidth; canvas.height = source.naturalHeight
      const context = canvas.getContext("2d")
      if (!context) throw new Error("Canvas conversion is unavailable in this browser.")
      context.drawImage(source, 0, 0)
      const output = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("The selected image format is not supported.")), imageFormat, imageFormat === "image/jpeg" ? 0.92 : undefined))
      const extension = imageFormat === "image/jpeg" ? "jpg" : imageFormat === "image/webp" ? "webp" : "png"
      downloadBlob(output, entry.name.replace(/\.[^.]+$/, "") + "." + extension)
      setConversion("Converted image downloaded.")
    } catch (reason) { setConversion(reason instanceof Error ? reason.message : "Image conversion failed.") }
  }
  function convertText() {
    if (!entry) return
    if (csv) {
      const rows = parseCsv(text.replace(/^\uFEFF/, ""), ext === "tsv" ? "\t" : ",")
      const headers = rows[0] || []
      const records = rows.slice(1).map(row => Object.fromEntries(headers.map((header, index) => [header || "column_" + (index + 1), row[index] ?? ""])))
      downloadBlob(new Blob([JSON.stringify(records, null, 2)], { type: "application/json;charset=utf-8" }), entry.name.replace(/\.[^.]+$/, "") + ".json")
      setConversion("Converted CSV to JSON.")
      return
    }
    if (ext === "json") {
      try {
        const parsed = JSON.parse(text)
        if (!Array.isArray(parsed) || !parsed.length || typeof parsed[0] !== "object" || parsed[0] === null) throw new Error("JSON to CSV requires an array of objects.")
        const headers = [...new Set(parsed.flatMap(item => Object.keys(item)))]
        const output = [headers.map(csvCell).join(","), ...parsed.map(item => headers.map(header => csvCell(item[header])).join(","))].join("\r\n")
        downloadBlob(new Blob(["\uFEFF", output], { type: "text/csv;charset=utf-8" }), entry.name.replace(/\.[^.]+$/, "") + ".csv")
        setConversion("Converted JSON to CSV.")
      } catch (reason) { setConversion(reason instanceof Error ? reason.message : "Invalid JSON.") }
      return
    }
    if (textFile) {
      downloadBlob(new Blob([text], { type: "text/plain;charset=utf-8" }), entry.name.replace(/\.[^.]+$/, "") + ".txt")
      setConversion("Exported readable text as TXT.")
      return
    }
    setConversion("Conversion is not available for this file type.")
  }

  if (!entry) return <div className="w2k-document-empty">This file is no longer available in the current session.</div>
  if (entry.kind !== "file") return <div className="w2k-document-empty">Select a file to open.</div>
  if (!blob) return <div className="w2k-document-empty"><span>📄</span><b>Preview unavailable</b><p>This sample entry has no file content. Upload a real file to preview it.</p></div>

  return <div className="w2k-document-viewer">
    <div className="w2k-document-toolbar"><span>{entry.name}</span><button onClick={download}>Download original</button></div>
    {!supported ? <div className="w2k-document-empty"><span>📄</span><b>Preview not available for this format yet</b><p>{ext.toUpperCase() || "Unknown"} files remain unchanged. Download the original file to open it in another application.</p><button onClick={download}>Download original</button></div>
      : pdf ? <iframe className="w2k-document-pdf" src={url} title={entry.name} />
      : image ? <div className="w2k-document-image"><img src={url} alt={entry.name} /><div className="w2k-document-convert"><label>Convert image to <select value={imageFormat} onChange={event => setImageFormat(event.target.value)}><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label><button onClick={convertImage}>Convert and download</button></div></div>
      : audio ? <div className="w2k-document-media"><div className="w2k-document-media-icon">♫</div><strong>{entry.name}</strong><audio controls preload="metadata" src={url}>Your browser does not support audio playback.</audio><small>Audio playback uses the formats and codecs supported by this browser.</small></div>
      : video ? <div className="w2k-document-media w2k-document-video"><video controls muted playsInline preload="metadata" src={url}>Your browser does not support video playback.</video><strong>{entry.name}</strong><small>Video playback depends on browser codec support. If it cannot play, download the original file.</small></div>
      : csv ? <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "CSV preview"}</span><button onClick={() => setEditing(value => !value)}>{editing ? "Preview" : "Edit"}</button><button disabled={!dirty || !onSave} onClick={saveText}>Save</button><button onClick={convertText}>Export JSON</button></div>{editing ? <textarea aria-label="Edit CSV contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} /> : <div className="w2k-document-table-wrap">{error ? <p>{error}</p> : textLoading ? <p>Loading preview…</p> : !text.trim() ? <p>This file is empty.</p> : <table className="w2k-document-table"><tbody>{parseCsv(text.replace(/^\uFEFF/, ""), ext === "tsv" ? "\t" : ",").map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table>}</div>}</div>
      : office ? <div className={`w2k-document-office w2k-document-office-${officeKind}`}>
        <header className="w2k-office-titlebar"><span className={`w2k-office-app-mark w2k-office-app-mark-${officeKind}`}>{officeMark}</span><div><b>{officeName}</b><small>{entry.name}</small></div><span className="w2k-office-preview-badge">Preview mode</span></header>
        <nav className="w2k-office-tabs" aria-label={officeName + " ribbon tabs"}>{["File", "Home", "Insert", "Layout", "Review", "View"].map(tab => <button type="button" key={tab} className={officeTab === tab ? "active" : ""} onClick={() => setOfficeTab(tab)}>{tab}</button>)}</nav>
        <div className="w2k-office-ribbon">
          {officeTab === "Home" || officeTab === "File" ? <><div className="w2k-office-ribbon-group"><button type="button" onClick={download}>↓<span>Download original</span></button><button type="button" onClick={() => window.print()}>▣<span>Print</span></button></div><div className="w2k-office-ribbon-divider" /><div className="w2k-office-ribbon-group w2k-office-ribbon-note"><b>Read-only preview</b><small>Editing and saving Office formats are not available in this viewer.</small></div></>
          : officeTab === "View" ? <><div className="w2k-office-ribbon-group"><button type="button" onClick={() => setOfficeZoom(value => Math.max(50, value - 10))}>−<span>Zoom out</span></button><output>{officeZoom}%</output><button type="button" onClick={() => setOfficeZoom(value => Math.min(150, value + 10))}>＋<span>Zoom in</span></button><button type="button" onClick={() => setOfficeZoom(100)}>↺<span>Reset</span></button></div><div className="w2k-office-ribbon-divider" /><div className="w2k-office-ribbon-note"><b>Document view</b><small>Adjust the preview size without changing the original file.</small></div></>
          : <div className="w2k-office-ribbon-note"><b>{officeTab}</b><small>This command group is unavailable in read-only preview mode. Download the original to edit it in a compatible Office application.</small></div>}
        </div>
        {officeLoading ? <div className="w2k-office-canvas-message">Preparing {ext.toUpperCase()} preview…</div> : officeError ? <div className="w2k-office-canvas-message"><b>Could not preview this Office file</b><p>{officeError}</p><button onClick={download}>Download original</button></div> : officeSource ? <>{officeSource.warning && <p className="w2k-document-office-warning" role="status">{officeSource.warning}</p>}<div className="w2k-office-canvas-scroll"><div className="w2k-office-canvas" style={{ transform: `scale(${officeZoom / 100})`, transformOrigin: "top center", width: `${10000 / officeZoom}%` }}><DocViewer src={officeSource.blob} name={officeSource.name} style={{ height: "100%", minHeight: 0, width: "100%" }} allowSave={false} allowDownload={false} fileMenu={false} /></div></div></> : <div className="w2k-office-canvas-message">Preparing document preview…</div>}
        <footer className="w2k-office-status"><span>{officeName} · {ext.toUpperCase()} · Original file is unchanged</span><span>{officeZoom}%</span></footer>
      </div>
      : <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "Ready"}</span><button disabled={!dirty || !onSave} onClick={saveText}>Save</button><button disabled={!onSaveAs} onClick={saveAsText}>Save As TXT…</button>{ext === "json" && <button onClick={convertText}>Export CSV</button>}</div><textarea aria-label="Edit file contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} />{error && <p>{error}</p>}</div>}
    {conversion && <p className="w2k-document-convert-status" role="status">{conversion}</p>}
  </div>
}
