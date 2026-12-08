import { useEffect, useMemo, useState } from "react"
import type { Entry } from "./WindowsExplorer"
import { DocViewer } from "@p10node/office-engine"
import OfficeSuite from "./OfficeSuite"
import SpreadsheetViewer from "./SpreadsheetViewer"
import "./office-suite.css"
import { prepareOfficePreview } from "./office-normalize.js"
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate"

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

function escapeXml(value: string) { return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;") }
function readTagText(xml: string, tag: string) { return [...xml.matchAll(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "g"))].map(match => match[1].replace(/<[^>]+>/g, "")).join("") }
async function readBasicOfficeText(blob: Blob, ext: string): Promise<string> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  const read = (path: string) => files[path] ? strFromU8(files[path]) : ""
  if (ext === "docx") { const xml = read("word/document.xml"); if (!xml) throw new Error("DOCX document body not found."); return [...xml.matchAll(/<w:p(?:\s[^>]*)?>([\s\S]*?)<\/w:p>/g)].map(match => [...match[1].matchAll(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g)].map(part => part[1].replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">")).join("")).join("\n") }
  if (ext === "xlsx") { const sharedXml = read("xl/sharedStrings.xml"); const shared = [...sharedXml.matchAll(/<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g)].map(match => readTagText(match[1], "t")); const sheet = read("xl/worksheets/sheet1.xml"); if (!sheet) throw new Error("First worksheet not found."); return [...sheet.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)].map(row => [...row[1].matchAll(/<c\b([^>]*)>([\s\S]*?)<\/c>/g)].map(cell => { const col = cell[1].match(/\br="([A-Z]+)\d+"/)?.[1] || "A"; const index = [...col].reduce((n,ch) => n*26+ch.charCodeAt(0)-64,0)-1; const type = cell[1].match(/\bt="([^"]+)"/)?.[1]; const raw = type === "s" ? shared[Number(cell[2].match(/<v>(.*?)<\/v>/)?.[1])] || "" : type === "inlineStr" ? readTagText(cell[2],"t") : cell[2].match(/<v>(.*?)<\/v>/)?.[1] || ""; return {index,raw}; }).reduce((arr,item) => { arr[item.index]=item.raw; return arr; }, [] as string[]).join("\t")).join("\n") }
  if (ext === "pptx") { const slide = read("ppt/slides/slide1.xml"); if (!slide) throw new Error("First slide not found."); return [...slide.matchAll(/<a:p(?:\s[^>]*)?>([\s\S]*?)<\/a:p>/g)].map(match => [...match[1].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)].map(part => part[1].replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">")).join("")).filter(Boolean).join("\n") }
  throw new Error("Basic editing is available for DOCX, XLSX and PPTX files only.")
}
function officeColumnName(index: number) { let name = ""; for (let n = index + 1; n; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + (n - 1) % 26) + name; return name }
async function writeBasicOfficeFile(blob: Blob, ext: string, content: string): Promise<Blob> {
  const files = unzipSync(new Uint8Array(await blob.arrayBuffer()))
  if (ext === "docx") { const body = content.split(/\r?\n/).map(line => "<w:p><w:r><w:t xml:space=\"preserve\">" + escapeXml(line) + "</w:t></w:r></w:p>").join(""); files["word/document.xml"] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>' + body + '<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>') }
  else if (ext === "xlsx") { const rows = content.split(/\r?\n/).map((line,ri) => "<row r=\"" + (ri+1) + "\">" + line.split("\t").map((value,ci) => '<c r="' + officeColumnName(ci) + (ri+1) + '" t="inlineStr"><is><t xml:space="preserve">' + escapeXml(value) + "</t></is></c>").join("") + "</row>").join(""); files["xl/worksheets/sheet1.xml"] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + rows + "</sheetData></worksheet>") }
  else if (ext === "pptx") { const paragraphs = content.split(/\r?\n/).map((line,i) => '<a:p><a:r><a:rPr lang="en-US" sz="' + (i===0?3000:1800) + '" /><a:t xml:space="preserve">' + escapeXml(line) + "</a:t></a:r></a:p>").join(""); files["ppt/slides/slide1.xml"] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><p:sld xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr><p:sp><p:nvSpPr><p:cNvPr id="2" name="Text"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="700000" y="500000"/><a:ext cx="8000000" cy="5000000"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr><p:txBody><a:bodyPr wrap="square"/><a:lstStyle/>' + paragraphs + '</p:txBody></p:sp></p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>') }
  else throw new Error("Unsupported Office format.")
  const bytes = zipSync(files, {level:6})
  return new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], {type:"application/vnd.openxmlformats-officedocument"})
}
function dataUrlBlob(value: string): Blob | null {
  try {
    const [header, payload] = value.split(",", 2)
    const mime = header.match(/^data:([^;]+)/)?.[1] || "application/octet-stream"
    if (/;base64/i.test(header)) {
      const binary = atob(payload)
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
      return new Blob([bytes], { type: mime })
    }
    const decoded = decodeURIComponent(payload)
    return new Blob([new TextEncoder().encode(decoded)], { type: mime })
  } catch { return null }
}

export default function DocumentViewer({ entry, readOnly = true, onSave, onSaveAs, onSaveOffice }: { entry: Entry | null; readOnly?: boolean; onSave?: (entry: Entry, content: string) => void; onSaveAs?: (entry: Entry, content: string, name: string) => boolean; onSaveOffice?: (entry: Entry, file: File) => Promise<void> }) {
  const [text, setText] = useState("")
  const [dirty, setDirty] = useState(false)
  const [editing, setEditing] = useState(false)
  const [textLoading, setTextLoading] = useState(false)
  const [error, setError] = useState("")
  const [imageFormat, setImageFormat] = useState("image/png")
  const [imageZoom, setImageZoom] = useState(100)
  const [imageRotation, setImageRotation] = useState(0)
  const [conversion, setConversion] = useState("")
  const [officeSource, setOfficeSource] = useState<{ blob: Blob; name: string; warning: string } | null>(null)
  const [officeLoading, setOfficeLoading] = useState(false)
  const [officeError, setOfficeError] = useState("")
  const [officeTab, setOfficeTab] = useState("Home")
  const [officeZoom, setOfficeZoom] = useState(100)
  const [officeText, setOfficeText] = useState("")
  const [officeEdit, setOfficeEdit] = useState(false)
  const [officeDirty, setOfficeDirty] = useState(false)
  const [officeSaveState, setOfficeSaveState] = useState("")

  const blob = useMemo(() => {
    if (!entry || entry.kind !== "file") return null
    if (entry.file) return entry.file
    if (entry.content?.startsWith("data:")) return dataUrlBlob(entry.content)
    if (entry.content !== undefined) return new Blob([entry.content], { type: "text/plain;charset=utf-8" })
    return null
  }, [entry])
  const ext = entry?.name.split(".").pop()?.toLowerCase() || ""
  const previewMime: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png", apng: "image/apng", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif",
    webp: "image/webp", bmp: "image/bmp", avif: "image/avif", svg: "image/svg+xml",
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", m4a: "audio/mp4", aac: "audio/aac",
    mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", m4v: "video/mp4", mpeg: "video/mpeg", mpg: "video/mpeg"
  }
  const previewBlob = useMemo(() => {
    if (!blob) return null
    const expected = previewMime[ext]
    if (!expected || (blob.type && blob.type !== "application/octet-stream")) return blob
    return new Blob([blob], { type: expected })
  }, [blob, ext])
  const url = useMemo(() => previewBlob ? URL.createObjectURL(previewBlob) : "", [previewBlob])
  const image = ["png", "apng", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"].includes(ext)
  const audio = ["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "wma"].includes(ext)
  const video = ["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"].includes(ext)
  const pdf = ext === "pdf"
  const csv = ["csv", "tsv"].includes(ext)
  const spreadsheet = csv || ["xlsx", "xls", "xlsm", "xlsb", "xltx", "xltm", "xlt", "ods", "ots", "fods", "dbf", "dif", "slk", "sylk", "prn", "wk1", "wks", "wq1"].includes(ext)
  const office = ["doc", "dot", "docx", "docm", "dotx", "dotm", "ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odt", "ott", "fodt", "odp", "otp", "fodp", "rtf"].includes(ext)
  const officeKind = ["xls", "xlt", "xlsx", "xlsm", "xltx", "xltm", "ods", "ots", "fods"].includes(ext) ? "excel" : ["ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odp", "otp", "fodp"].includes(ext) ? "powerpoint" : "word"
  const officeName = officeKind === "excel" ? "Excel" : officeKind === "powerpoint" ? "PowerPoint" : "Word"
  const officeMark = officeKind === "excel" ? "X" : officeKind === "powerpoint" ? "P" : "W"
  const basicOffice = ["docx", "xlsx", "pptx"].includes(ext)
  const textFile = ["txt", "md", "log", "json", "xml", "html", "htm", "css", "js", "ts"].includes(ext)
  const supported = image || audio || video || pdf || spreadsheet || textFile || office

  useEffect(() => () => { if (url) URL.revokeObjectURL(url) }, [url])
  useEffect(() => {
    let cancelled = false
    setText(""); setDirty(false); setEditing(!readOnly); setError("")
    if (blob && (csv || textFile)) {
      setTextLoading(true)
      blob.text()
        .then(value => { if (!cancelled) setText(value) })
        .catch(() => { if (!cancelled) setError("Unable to read this file.") })
        .finally(() => { if (!cancelled) setTextLoading(false) })
    } else setTextLoading(false)

    return () => { cancelled = true }
  }, [blob, csv, textFile, readOnly])

  useEffect(() => {
    let cancelled = false
    setOfficeText(""); setOfficeEdit(false); setOfficeDirty(false); setOfficeSaveState("")
    if (!blob || !basicOffice) return
    readBasicOfficeText(blob, ext).then(value => { if (!cancelled) setOfficeText(value) }).catch(reason => { if (!cancelled) setOfficeSaveState(reason instanceof Error ? reason.message : "Unable to open the basic editor.") })
    return () => { cancelled = true }
  }, [blob, ext, basicOffice])

  useEffect(() => {
    let cancelled = false
    setOfficeSource(null)
    setOfficeError("")
    setOfficeTab("Home")
    setOfficeZoom(100)
    setOfficeLoading(false)
    if (!blob || !office || spreadsheet || !entry) return
    setOfficeLoading(true)
    prepareOfficePreview(blob, entry.name)
      .then(source => { if (!cancelled) setOfficeSource(source) })
      .catch(reason => { if (!cancelled) setOfficeError(reason instanceof Error ? reason.message : "This Office file could not be prepared for preview.") })
      .finally(() => { if (!cancelled) setOfficeLoading(false) })
    return () => { cancelled = true }
  }, [blob, office, spreadsheet, entry?.name])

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
    <div className="w2k-document-toolbar"><span>{entry.name}</span>{image && <><button onClick={() => setImageZoom(value => Math.max(25, value - 25))} aria-label="Zoom out">−</button><span>{imageZoom}%</span><button onClick={() => setImageZoom(value => Math.min(300, value + 25))} aria-label="Zoom in">＋</button><button onClick={() => setImageZoom(100)}>Fit 100%</button><button onClick={() => setImageRotation(value => (value + 90) % 360)}>Rotate</button></>}<button onClick={download}>Download original</button></div>
    {!supported ? <div className="w2k-document-empty"><span>📄</span><b>Preview not available for this format yet</b><p>{ext.toUpperCase() || "Unknown"} files remain unchanged. Download the original file to open it in another application.</p><button onClick={download}>Download original</button></div>
      : pdf ? <iframe className="w2k-document-pdf" src={url} title={entry.name} />
      : image ? <div className="w2k-document-image"><img src={url} alt={entry.name} style={{ maxWidth: imageZoom + "%", transform: "rotate(" + imageRotation + "deg)", transition: "transform .15s ease, max-width .15s ease" }} /><div className="w2k-document-convert"><label>Convert image to <select value={imageFormat} onChange={event => setImageFormat(event.target.value)}><option value="image/png">PNG</option><option value="image/jpeg">JPEG</option><option value="image/webp">WebP</option></select></label><button onClick={convertImage}>Convert and download</button></div></div>
      : audio ? <div className="w2k-document-media"><div className="w2k-document-media-icon">♫</div><strong>{entry.name}</strong><audio controls preload="metadata" src={url}>Your browser does not support audio playback.</audio><small>Audio playback uses the formats and codecs supported by this browser.</small></div>
      : video ? <div className="w2k-document-media w2k-document-video"><video controls muted playsInline preload="metadata" src={url}>Your browser does not support video playback.</video><strong>{entry.name}</strong><small>Video playback depends on browser codec support. If it cannot play, download the original file.</small></div>
      : spreadsheet ? <SpreadsheetViewer entry={entry} blob={blob} onDownload={download} onExportJson={csv ? convertText : undefined} />
      : csv ? <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "CSV preview"}</span>{!readOnly && <><button onClick={() => setEditing(value => !value)}>{editing ? "Preview" : "Edit"}</button><button disabled={!dirty || !onSave} onClick={saveText}>Save</button></>}<button onClick={convertText}>Export JSON</button></div>{editing ? <textarea aria-label="Edit CSV contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} /> : <div className="w2k-document-table-wrap">{error ? <p>{error}</p> : textLoading ? <p>Loading preview…</p> : !text.trim() ? <p>This file is empty.</p> : <table className="w2k-document-table"><tbody>{parseCsv(text.replace(/^\uFEFF/, ""), ext === "tsv" ? "\t" : ",").map((row, ri) => <tr key={ri}>{row.map((cell, ci) => ri === 0 ? <th key={ci}>{cell}</th> : <td key={ci}>{cell}</td>)}</tr>)}</tbody></table>}</div>}</div>
      : office ? <OfficeSuite entry={entry} blob={blob} readOnly={readOnly} officeKind={officeKind} officeName={officeName} officeMark={officeMark} onSaveOffice={onSaveOffice} />
      : readOnly ? <div className="w2k-document-reader-page"><article>{textLoading ? "กำลังอ่านไฟล์…" : error || text || "ไฟล์นี้ไม่มีข้อความ"}</article></div> : <div className="w2k-document-editable"><div className="w2k-document-toolbar"><span>{dirty ? "Unsaved changes" : "Ready"}</span><button disabled={!dirty || !onSave} onClick={saveText}>Save</button><button disabled={!onSaveAs} onClick={saveAsText}>Save As TXT…</button>{ext === "json" && <button onClick={convertText}>Export CSV</button>}</div><textarea aria-label="Edit file contents" value={text} onChange={event => { setText(event.target.value); setDirty(true) }} disabled={textLoading || !!error} />{error && <p>{error}</p>}</div>}
    {conversion && <p className="w2k-document-convert-status" role="status">{conversion}</p>}
  </div>
}
