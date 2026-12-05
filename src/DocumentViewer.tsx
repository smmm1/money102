import { useEffect, useMemo, useState } from "react"
import type { Entry } from "./WindowsExplorer"
import { parseOfficePreview, type OfficePreview } from "./OfficePreview"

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
  const [officePreview, setOfficePreview] = useState<OfficePreview | null>(null)
  const [officeLoading, setOfficeLoading] = useState(false)
  const [imageFormat, setImageFormat] = useState("image/png")
  const [conversion, setConversion] = useState("")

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
  const office = ["docx", "xlsx", "pptx", "odt", "ods"].includes(ext)
  const textFile = ["txt", "md", "log", "json", "xml", "html", "htm", "css", "js", "ts"].includes(ext)
  const supported = image || audio || video || pdf || csv || textFile || office

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    let cancelled = false
    setText(""); setDirty(false); setEditing(false); setError(""); setOfficePreview(null)
    if (blob && (csv || textFile)) {
      setTextLoading(true)
      blob.text()
        .then(value => { if (!cancelled) setText(value) })
        .catch(() => { if (!cancelled) setError("Unable to read this file.") })
        .finally(() => { if (!cancelled) setTextLoading(false) })
    } else setTextLoading(false)
    if (office && blob) {
      setOfficeLoading(true)
      const officeFile = new File([blob], entry?.name || "document." + ext, { type: blob.type || "application/octet-stream" })
      parseOfficePreview(officeFile, ext)
        .then(value => { if (!cancelled) { setOfficePreview(value); if (value.kind === "text") setText(value.text) } })
        .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to read this Office document.") })
        .finally(() => { if (!cancelled) setOfficeLoading(false) })
    } else setOfficeLoading(false)
    return () => { cancelled = true }
  }, [blob, csv, textFile, office, entry?.name, ext])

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
    if (officePreview?.kind === "sheets") {
      const sheet = officePreview.sheets[0]
      if (!sheet) { setConversion("No worksheet is available to convert."); return }
      const output = sheet.rows.map(row => row.map(csvCell).join(",")).join("\r\n")
      downloadBlob(new Blob(["\uFEFF", output], { type: "text/csv;charset=utf-8" }), entry.name.replace(/\.[^.]+$/, "") + "-" + sheet.name + ".csv")
      setConversion("Converted the first worksheet to CSV.")
      return
    }
    if (officePreview?.kind === "text" || textFile) {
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
      : video ? <div className="w2k-document-media w2k-document-video"><video controls preload="metadata" src={url}>Your browser does not support video playback.</video><strong>{entry.name}</strong><small>Video playback depends on browser codec support. If it cannot play, download the original file.</small></div>
      : csv ? <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "CSV preview"}</span><button onClick={() => setEditing(value => !value)}>{editing ? "Preview" : "Edit"}</button><button disabled={!dirty || !onSave} onClick={saveText}>Save</button><button onClick={convertText}>Export JSON</button></div>{editing ? <textarea aria-label="Edit CSV contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} /> : <div className="w2k-document-table-wrap">{error ? <p>{error}</p> : textLoading ? <p>Loading preview…</p> : !text.trim() ? <p>This file is empty.</p> : <table className="w2k-document-table"><tbody>{parseCsv(text.replace(/^\uFEFF/, ""), ext === "tsv" ? "\t" : ",").map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table>}</div>}</div>
      : office ? <div className="w2k-document-office">{officeLoading ? <p>Reading {ext.toUpperCase()} document…</p> : error ? <div className="w2k-document-empty"><b>Could not preview this document</b><p>{error}</p><button onClick={download}>Download original</button></div> : !officePreview ? <p>Preparing preview…</p> : officePreview.kind === "text" ? <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>Read-only Office preview · edits export as TXT</span><button onClick={() => setEditing(value => !value)}>{editing ? "Preview" : "Edit text"}</button><button disabled={!editing || !dirty} onClick={saveAsText}>Save as TXT</button><button onClick={convertText}>Export TXT</button></div>{editing ? <textarea aria-label="Edit extracted Office text" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} /> : <pre className="w2k-document-text">{text}</pre>}</div> : <div className="w2k-document-workbook"><div className="w2k-document-toolbar"><span>Workbook preview · original remains unchanged</span><button onClick={convertText}>Export first sheet as CSV</button></div>{officePreview.sheets.map(sheet => <section key={sheet.name}><h3>{sheet.name}</h3>{sheet.rows.length ? <div className="w2k-document-table-wrap"><table className="w2k-document-table"><tbody>{sheet.rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div> : <p>This worksheet is empty or has no readable cells.</p>}</section>)}</div>}</div>
      : <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "Ready"}</span><button disabled={!dirty || !onSave} onClick={saveText}>Save</button><button disabled={!onSaveAs} onClick={saveAsText}>Save As TXT…</button>{ext === "json" && <button onClick={convertText}>Export CSV</button>}</div><textarea aria-label="Edit file contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} />{error && <p>{error}</p>}</div>}
    {conversion && <p className="w2k-document-convert-status" role="status">{conversion}</p>}
  </div>
}
