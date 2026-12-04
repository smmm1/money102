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

export default function DocumentViewer({ entry, onSave, onSaveAs }: { entry: Entry | null; onSave?: (entry: Entry, content: string) => void; onSaveAs?: (entry: Entry, content: string, name: string) => boolean }) {
  const [text, setText] = useState("")
  const [dirty, setDirty] = useState(false)
  const [textLoading, setTextLoading] = useState(false)
  const [error, setError] = useState("")
  const [officePreview, setOfficePreview] = useState<OfficePreview | null>(null)
  const [officeLoading, setOfficeLoading] = useState(false)
  const blob = useMemo(() => {
    if (!entry || entry.kind !== "file") return null
    if (entry.file) return entry.file
    if (entry.content?.startsWith("data:")) {
      try {
        const [header, payload] = entry.content.split(",", 2)
        const mime = header.match(/^data:([^;]+)/)?.[1] || "application/octet-stream"
        const binary = atob(payload)
        const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
        return new Blob([bytes], { type: mime })
      } catch { return null }
    }
    if (entry.content !== undefined) return new Blob([entry.content], { type: "text/plain;charset=utf-8" })
    return null
  }, [entry])
  const url = useMemo(() => blob ? URL.createObjectURL(blob) : "", [blob])
  const ext = entry?.name.split(".").pop()?.toLowerCase() || ""
  const image = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"].includes(ext)
  const pdf = ext === "pdf"
  const csv = ["csv", "tsv"].includes(ext)
  const office = ["docx", "xlsx", "pptx"].includes(ext)
  const textFile = ["txt", "md", "log", "json", "xml", "html", "htm", "css", "js", "ts"].includes(ext)
  const supported = image || pdf || csv || textFile || office

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    let cancelled = false
    setText(""); setDirty(false); setError(""); setOfficePreview(null)
    if (blob && (csv || textFile)) {
      setTextLoading(true)
      blob.text()
        .then(value => { if (!cancelled) setText(value) })
        .catch(() => { if (!cancelled) setError("Unable to read this file.") })
        .finally(() => { if (!cancelled) setTextLoading(false) })
    } else setTextLoading(false)
    if (office && entry?.file) {
      setOfficeLoading(true)
      parseOfficePreview(entry.file, ext)
        .then(value => { if (!cancelled) setOfficePreview(value) })
        .catch(reason => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Unable to read this Office document.") })
        .finally(() => { if (!cancelled) setOfficeLoading(false) })
    } else setOfficeLoading(false)
    return () => { cancelled = true }
  }, [blob, csv, textFile, office, entry, ext])

  function saveText() {
    if (!entry || !onSave) return
    onSave(entry, text)
    setDirty(false)
  }
  function saveAs() {
    if (!entry || !onSaveAs) return
    const suggested = entry.name.toLowerCase().endsWith(".txt") ? "Copy of " + entry.name : "Copy of " + entry.name
    const value = window.prompt("Save text document as", suggested)
    if (!value?.trim()) return
    if (onSaveAs(entry, text, value.trim())) setDirty(false)
  }
  function download() {
    if (!blob || !entry) return
    const anchor = document.createElement("a")
    anchor.href = url; anchor.download = entry.name; anchor.click()
  }

  if (!entry) return <div className="w2k-document-empty">This file is no longer available in the current session.</div>
  if (entry.kind !== "file") return <div className="w2k-document-empty">Select a file to open.</div>
  if (!blob) return <div className="w2k-document-empty"><span>📄</span><b>Preview unavailable</b><p>This sample entry has no file content. Upload a real file to preview it.</p></div>

  return <div className="w2k-document-viewer">
    <div className="w2k-document-toolbar"><span>{entry.name}</span><button onClick={download}>Download</button></div>
    {!supported ? <div className="w2k-document-empty"><span>📄</span><b>Preview not available for this format yet</b><p>{ext.toUpperCase() || "Unknown"} files remain unchanged. Download the original file to open it in another application.</p><button onClick={download}>Download original</button></div>
      : pdf ? <iframe className="w2k-document-pdf" src={url} title={entry.name} />
      : image ? <div className="w2k-document-image"><img src={url} alt={entry.name} /></div>
      : csv ? <div className="w2k-document-table-wrap">{error ? <p>{error}</p> : textLoading ? <p>Loading preview…</p> : !text.trim() ? <p>This file is empty.</p> : <table className="w2k-document-table"><tbody>{parseCsv(text.replace(/^\uFEFF/, ""), ext === "tsv" ? "\t" : ",").map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table>}</div>
      : office ? <div className="w2k-document-office">{officeLoading ? <p>Reading {ext.toUpperCase()} document…</p> : error ? <div className="w2k-document-empty"><b>Could not preview this document</b><p>{error}</p><button onClick={download}>Download original</button></div> : !officePreview ? <p>Preparing preview…</p> : officePreview.kind === "text" ? <pre className="w2k-document-text">{officePreview.text}</pre> : <div className="w2k-document-workbook">{officePreview.sheets.map((sheet, si) => <section key={sheet.name}><h3>{sheet.name}</h3>{sheet.rows.length ? <div className="w2k-document-table-wrap"><table className="w2k-document-table"><tbody>{sheet.rows.map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table></div> : <p>This worksheet is empty or has no readable cells.</p>}</section>)}</div>}</div>
      : <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "Ready"}</span><button disabled={!dirty || !onSave} onClick={saveText}>Save</button><button disabled={!onSaveAs} onClick={saveAs}>Save As…</button></div><textarea aria-label="Edit file contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} />{error && <p>{error}</p>}</div>}
  </div>
}
