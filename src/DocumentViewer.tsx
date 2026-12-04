import { useEffect, useMemo, useState } from "react"
import type { Entry } from "./WindowsExplorer"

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

export default function DocumentViewer({ entry }: { entry: Entry | null }) {
  const [text, setText] = useState("")
  const [error, setError] = useState("")
  const blob = useMemo(() => {
    if (!entry || entry.kind !== "file") return null
    if (entry.file) return entry.file
    if (entry.content !== undefined) return new Blob([entry.content], { type: "text/plain;charset=utf-8" })
    return null
  }, [entry])
  const url = useMemo(() => blob ? URL.createObjectURL(blob) : "", [blob])
  const ext = entry?.name.split(".").pop()?.toLowerCase() || ""
  const image = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "avif"].includes(ext)
  const pdf = ext === "pdf"
  const csv = ["csv", "tsv"].includes(ext)
  const textFile = ["txt", "md", "log", "json", "xml", "html", "htm", "css", "js", "ts"].includes(ext)
  const supported = image || pdf || csv || textFile

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    let cancelled = false
    setText(""); setError("")
    if (blob && (csv || textFile)) blob.text().then(value => { if (!cancelled) setText(value) }).catch(() => { if (!cancelled) setError("Unable to read this file.") })
    return () => { cancelled = true }
  }, [blob, csv, textFile])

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
      : csv ? <div className="w2k-document-table-wrap">{error ? <p>{error}</p> : !text ? <p>Loading preview…</p> : <table className="w2k-document-table"><tbody>{parseCsv(text.replace(/^\uFEFF/, ""), ext === "tsv" ? "\t" : ",").map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table>}</div>
      : <pre className="w2k-document-text">{error || text || "Loading preview…"}</pre>}
  </div>
}
