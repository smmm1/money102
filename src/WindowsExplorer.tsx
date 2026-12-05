import { createContext, useContext, useMemo, useRef, useState, useEffect, type Dispatch, type DragEvent, type FormEvent, type MouseEvent, type ReactNode, type SetStateAction } from "react"
import { createCloudFolder, deleteCloudFile, downloadCloudFile, getCloudSessionToken, listCloudFiles, replaceCloudFile, updateCloudFile, uploadCloudFile } from "./cloud-files"

type LibraryKind = "documents" | "pictures" | "music" | "videos"
const libraryExtensions: Record<LibraryKind, string[]> = {
  documents: ["txt", "md", "log", "pdf", "doc", "dot", "docx", "docm", "dotx", "dotm", "odt", "ott", "fodt", "rtf", "xls", "xlt", "xlsx", "xlsm", "xltx", "xltm", "ods", "ots", "fods", "ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odp", "otp", "fodp", "csv", "tsv", "json", "xml", "html", "htm"],
  pictures: ["png", "apng", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"],
  music: ["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "wma"],
  videos: ["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"]
}
const libraryLabels: Record<LibraryKind, string> = { documents: "Documents", pictures: "Pictures", music: "Music", videos: "Videos" }
export type Entry = { id: string; name: string; kind: "folder" | "file"; parentId: string | null; size: number; modified: string; deleted: boolean; content?: string; storageId?: string; file?: File; mimeType?: string }
type ExplorerContextValue = {
  entries: Entry[]; setEntries: Dispatch<SetStateAction<Entry[]>>
  desktopShortcuts: string[]; setDesktopShortcuts: Dispatch<SetStateAction<string[]>>
  openDocument: (entry: Entry) => void; setOpenDocument: Dispatch<SetStateAction<(entry: Entry) => void>>
}
const ExplorerStore = createContext<ExplorerContextValue | null>(null)
const now = () => new Date().toLocaleDateString("th-TH")
function samplePdfDataUrl() {
  const stream = "BT /F1 24 Tf 72 720 Td (Windows 7 PDF Viewer Sample) Tj /F1 13 Tf 0 -38 Td (This file opens inside the simulated desktop.) Tj 0 -24 Td (Use the browser PDF controls to zoom and navigate.) Tj ET"
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream"
  ]
  let pdf = "%PDF-1.4\n"
  const offsets = [0]
  for (let i = 0; i < objects.length; i++) { offsets.push(pdf.length); pdf += (i + 1) + " 0 obj\n" + objects[i] + "\nendobj\n" }
  const xref = pdf.length
  pdf += "xref\n0 " + (objects.length + 1) + "\n0000000000 65535 f \n"
  for (const offset of offsets.slice(1)) pdf += String(offset).padStart(10, "0") + " 00000 n \n"
  pdf += "trailer\n<< /Size " + (objects.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xref + "\n%%EOF"
  return "data:application/pdf;base64," + btoa(pdf)
}
function svgDataUrl(svg: string) { return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg) }
const sampleLandscape = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 960 600"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#8ec5ed"/><stop offset="1" stop-color="#e9f5fb"/></linearGradient></defs><rect width="960" height="600" fill="url(#sky)"/><circle cx="760" cy="130" r="58" fill="#ffd36d"/><path d="M0 430 220 190 420 430 590 250 960 500V600H0Z" fill="#789c91"/><path d="m220 190 78 94-75-24-54 30zM590 250l75 94-77-30-52 32z" fill="#f4f7f3"/><path d="M0 470q180-70 360 0t360 0 240 0v130H0Z" fill="#477f65"/><text x="48" y="540" font-family="Arial" font-size="26" fill="white">Sample landscape · Windows Photo Viewer</text></svg>')
const sampleAnimated = svgDataUrl('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420"><rect width="720" height="420" rx="24" fill="#eaf4fb"/><circle cx="360" cy="205" r="105" fill="#f8c85c"/><circle cx="320" cy="180" r="12" fill="#27364b"/><circle cx="400" cy="180" r="12" fill="#27364b"/><path d="M320 235q40 42 80 0" fill="none" stroke="#27364b" stroke-width="9" stroke-linecap="round"/><circle cx="360" cy="205" r="145" fill="none" stroke="#77a9d4" stroke-width="12" stroke-dasharray="36 24"><animateTransform attributeName="transform" type="rotate" from="0 360 205" to="360 360 205" dur="8s" repeatCount="indefinite"/></circle><text x="360" y="385" text-anchor="middle" font-family="Arial" font-size="24" fill="#35516b">Animated SVG sample</text></svg>')
const sampleAnimatedGif = "data:image/gif;base64,R0lGODlhtABuAIEAAOv1/PjDTTJQbgAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQIIwAAACwAAAAAtABuAAAI/wABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJsqXLlzBjypxJs6bNmzhz6tzJs6fPn0CDCh1KtKjRo0iTKl3KtKnTp1CjSp1K1amAq1izVo2atatXrFuVfh37NWzRsQHSql071ixQr2vjylXr1S3PrnPzzu1qFydevYDl8u0782/gw3S1EoaZFbHjuIoXs2z8uHLayJJRUrZsGXPmklg5iw4A9rPJ0KNFlzYtcnPqyp5Zd0T9mvNq2bOv1k59G7dG2rs7X/XNEXhw4QKI/9Z9XPVw5ReNN4f9HDpF6dMd97YOEXv2w9u5O//0/h1wePELyZc3Xx19Q/Xr8553fxB+fMHt6Su0f59tfv0I8dffZf8BaJCAA85noEAI9qfggg3e96CBEcY3IYAVrnchhswNyF5yC6bXoYfyFRgiQRlmtyGHApD44YkitugifiDCmFCKx60I4Ygz6rijjDMSWKON+/HooY8hupYgkkkaKaGJRAboZHlMwqgklVVaiSNisUX53pYfDulld1e+NtiYExlW25loXlfmY2y2WRFcyGUp54FfhdnlndGR5SeUfGL0Z1mBgkZWoYgmquiijDbq6KOQRirppJRWaumlmGYakpgFcZree3jWCGKc9AEqkacHdsrgqAwSmdyoq8Fs+mp1YJV2G2ZDsgoAqqW2uquuwPoa7K4D6UpssfX5eqJiogrrbLHAMovstLauaip0zTZ77LDDDYvitMpuGy6EyGrL7bPGpqvqr88m+a256FoLq7Uo9lZru5rmq+++/Pbr778AByzwwAQX7FtAACH5BAgjAAAALAAAAAC0AG4Agev1/PjDTTJQbgAAAAj/AAEIHEiwoMGDCBMqXMiwocOHECNKnEixosWLGDNq3Mixo8ePIEOKHEmypMmTKFOqXMmypcuXMGPKnEmzps2bOHPq3Mmzp8+fQIMKHUq0qNGjSJMqXcq0qdOnUKNKnUq16k8BWLNqtQpVq9evWbkmBUsWrFiiZAOoXcuW7NmrXtnKnbv269udcenqnev17s28ewPL7etXJmDBiNUSLuxSa+LHg8MyZukYsmXFkiejrHz58lbNJ7N2Hh0gM+iRokmPNn36I2fVlj+3do0VNmnWszWmtr0aa+6Ou3l79v1bd23ht4kXvxgceWzlyyk2d/5cQPSK06k/xn3dYXbtiLl3/2f4HXxg8eMTljd/Hnr6hevZ60X/vmB8+Xzd10d4H39b/fsZ1J9/mFkXoEIDEkjfgQn6t2CADeL34H4RyjdhfRWydyGGxxHYnoEHItihh/MBGCJBGWq3IYcCkPjhifCN6GJdJsI4UIrIrQihjC7quGOLM9IIoo0iAjmjjwzi2FuNRNrHo4RMNumkkQ5GKSWKSm6HpI2vgSfbld5ludeXYIYp5n9bgnkYbIuVOdGaw6Xp5o1whtfmnBalNaZZeHJU1p9y9lkkoGQKCtKfhiaq6KKMNuroo5BGKumklFZq6aWYZurXkAJGxCl/Aipn4J3vWQnRpwdxOuqoAqFKIQCrimzaqm+ZhSWZaV8OySqsXLY6q6+8BrvrsMAKeyOKqRYb4mcgEmssncAS1iyysBIXq6vdTTvts8Na5yy1wSr77bLHbuvsucXuGm6040KIrLnRsmttrFi6Z2u8muar77789uvvvwAHLPDABBdcXEAAOw=="
const sampleVideoMp4 = "data:video/mp4;base64,AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAOJbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAABdwAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAArR0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAABdwAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAKAAAABaAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAXcAAAQAAABAAAAAAIsbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAAAwAAAASABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAAB121pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAZdzdGJsAAAAw3N0c2QAAAAAAAAAAQAAALNhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAAKAAWgBIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAAOWF2Y2MBZAAM/+EAG2dkAAyscgRCjfkwEQAAAwABAAADAAwPFCmEYAEAB2joQ4MSyLD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAAEzAAAAAAAAAAGHN0dHMAAAAAAAAAAQAAAAkAAAgAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAAA4Y3R0cwAAAAAAAAAFAAAAAQAAEAAAAAABAABIAAAAAAEAACAAAAAAAwAAAAAAAAADAAAIAAAAABxzdHNjAAAAAAAAAAEAAAABAAAACQAAAAEAAAA4c3RzegAAAAAAAAAAAAAACQAAAw0AAAATAAAAEgAAABIAAAASAAAAEgAAAA8AAAARAAAAEQAAABRzdGNvAAAAAAAAAAEAAAO5AAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMwAAAAhmcmVlAAADoW1kYXQAAAKvBgX//6vcRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY0IHIzMTA4IDMxZTE5ZjkgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDIzIC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MTYgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MzoweDEzMyBtZT11bWggc3VibWU9MTAgcHN5PTEgcHN5X3JkPTEuMDA6MC4wMCBtaXhlZF9yZWY9MSBtZV9yYW5nZT0yNCBjaHJvbWFfbWU9MSB0cmVsbGlzPTIgOHg4ZGN0PTEgY3FtPTAgZGVhZHpvbmU9MjEsMTEgZmFzdF9wc2tpcD0xIGNocm9tYV9xcF9vZmZzZXQ9LTIgdGhyZWFkcz0zIGxvb2thaGVhZF90aHJlYWRzPTEgc2xpY2VkX3RocmVhZHM9MCBucj0wIGRlY2ltYXRlPTEgaW50ZXJsYWNlZD0wIGJsdXJheV9jb21wYXQ9MCBjb25zdHJhaW5lZF9pbnRyYT0wIGJmcmFtZXM9OCBiX3B5cmFtaWQ9MiBiX2FkYXB0PTIgYl9iaWFzPTAgZGlyZWN0PTMgd2VpZ2h0Yj0xIG9wZW5fZ29wPTAgd2VpZ2h0cD0yIGtleWludD0yNTAga2V5aW50X21pbj02IHNjZW5lY3V0PTQwIGludHJhX3JlZnJlc2g9MCByY19sb29rYWhlYWQ9NjAgcmM9Y3JmIG1idHJlZT0xIGNyZj0zOC4wIHFjb21wPTAuNjAgcXBtaW49MCBxcG1heD02OSBxcHN0ZXA9NCBpcF9yYXRpbz0xLjQwIGFxPTE6MS4wMACAAAAAVmWIgQACf/6eu+BTLgh7QhlRCjVISTxWwFjdESfU5uNe+91iLh6bQDKfIA6xr8KV/5fptcU3H/ZiQFrKMPZ4Og9nAAEMo0e9RANdQjUCFhYBE7hqqFKBAAAAD0GaCQ2If/8BAOsV1ZHujAAAAA5BnhCHEEf/MqM8TCQAUQAAAA4BnhgmiH//N3LLDeO3IAAAAA4BnhhGiH//N3LLDeO3IQAAAA4BnhhmiH//N3LLDeO3IQAAAAsBnhitSH//Hp453wAAAA0BnhjNSH//NxrG/jtzAAAADQGeGO1If/83Gsb+O3I="

const seed: Entry[] = [
  { id: "documents", name: "My Documents", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "pictures", name: "My Pictures", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "downloads", name: "Downloads", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "readme", name: "Welcome.txt", kind: "file", parentId: "documents", size: 126, modified: now(), deleted: false, content: "Welcome to Windows 7 Web Desktop.\n\nFiles and folders you create here are saved in this browser. They are stored locally on this device and do not automatically sync to other devices." },

  { id: "notes", name: "Notes", kind: "folder", parentId: "documents", size: 0, modified: now(), deleted: false },
  { id: "sample-image", name: "Sample landscape.svg", kind: "file", parentId: "pictures", size: 1800, modified: now(), deleted: false, content: sampleLandscape },
  { id: "sample-animation", name: "Animated sample.svg", kind: "file", parentId: "pictures", size: 1400, modified: now(), deleted: false, content: sampleAnimated },
  { id: "sample-pdf", name: "Sample PDF.pdf", kind: "file", parentId: "documents", size: 900, modified: now(), deleted: false, content: samplePdfDataUrl() },
  { id: "sample-gif", name: "Animated GIF sample.gif", kind: "file", parentId: "pictures", size: 1400, modified: now(), deleted: false, content: sampleAnimatedGif },
  { id: "sample-video", name: "Sample video.mp4", kind: "file", parentId: "videos", size: 4300, modified: now(), deleted: false, content: sampleVideoMp4 },
]
const STORAGE_KEY = "money102-win7-filesystem-v1"
const SHORTCUTS_KEY = "money102-win7-shortcuts-v1"
const FILE_DB_NAME = "money102-win7-files-v1"
const FILE_STORE_NAME = "uploaded-files"

const OFFICE_FIXTURES_KEY = "money102-win7-office-fixtures-v1"
const MEDIA_FIXTURES_KEY = "money102-win7-media-fixtures-v1"
const OFFICE_TEST_FOLDER_ID = "office-test-lab"
const OFFICE_FIXTURES = [
  { ext: "doc", title: "Word 97–2003", source: "base64/sample.doc.b64", base64: true },
  { ext: "docx", title: "Word Open XML", source: "base64/sample.docx.b64", base64: true },
  { ext: "xls", title: "Excel 97–2003", source: "base64/sample.xls.b64", base64: true },
  { ext: "xlsx", title: "Excel Open XML", source: "base64/sample.xlsx.b64", base64: true },
  { ext: "ppt", title: "PowerPoint 97–2003", source: "base64/sample.ppt.b64", base64: true },
  { ext: "pptx", title: "PowerPoint Open XML", source: "base64/sample.pptx.b64", base64: true },
  { ext: "rtf", title: "Rich Text Format", source: "base64/sample.rtf.b64", base64: true },
  { ext: "odt", title: "OpenDocument Text", source: "base64/sample.odt.b64", base64: true },
  { ext: "ods", title: "OpenDocument Spreadsheet", source: "base64/sample.ods.b64", base64: true },
  { ext: "odp", title: "OpenDocument Presentation", source: "base64/sample.odp.b64", base64: true },
  { ext: "ott", title: "OpenDocument Text Template", source: "base64/sample.ott.b64", base64: true },
  { ext: "ots", title: "OpenDocument Spreadsheet Template", source: "base64/sample.ots.b64", base64: true },
  { ext: "otp", title: "OpenDocument Presentation Template", source: "base64/sample.otp.b64", base64: true },
  { ext: "fodt", title: "Flat OpenDocument Text", source: "sample.fodt" },
  { ext: "fods", title: "Flat OpenDocument Spreadsheet", source: "sample.fods" },
  { ext: "fodp", title: "Flat OpenDocument Presentation", source: "sample.fodp" },
  { ext: "docm", title: "Word Macro-enabled (safe sample)", source: "generated/sample.docm", generated: true },
  { ext: "dotm", title: "Word Macro Template (safe sample)", source: "generated/sample.dotm", generated: true },
  { ext: "dotx", title: "Word Template", source: "generated/sample.dotx", generated: true },
  { ext: "xlsm", title: "Excel Macro-enabled (safe sample)", source: "generated/sample.xlsm", generated: true },
  { ext: "xltm", title: "Excel Macro Template (safe sample)", source: "generated/sample.xltm", generated: true },
  { ext: "xltx", title: "Excel Template", source: "generated/sample.xltx", generated: true },
  { ext: "pptm", title: "PowerPoint Macro-enabled (safe sample)", source: "generated/sample.pptm", generated: true },
  { ext: "potm", title: "PowerPoint Macro Template (safe sample)", source: "generated/sample.potm", generated: true },
  { ext: "ppsm", title: "PowerPoint Macro Show (safe sample)", source: "generated/sample.ppsm", generated: true },
  { ext: "potx", title: "PowerPoint Template", source: "generated/sample.potx", generated: true },
  { ext: "ppsx", title: "PowerPoint Slide Show", source: "generated/sample.ppsx", generated: true },
  { ext: "dot", title: "Word 97–2003 Template extension test", source: "generated/sample.dot", generated: true },
  { ext: "xlt", title: "Excel 97–2003 Template extension test", source: "generated/sample.xlt", generated: true },
  { ext: "pot", title: "PowerPoint 97–2003 Template extension test", source: "generated/sample.pot", generated: true },
  { ext: "pps", title: "PowerPoint 97–2003 Slide Show extension test", source: "generated/sample.pps", generated: true },
] as const

async function loadBundledOfficeFixtures(): Promise<Entry[]> {
  const folder: Entry = { id: OFFICE_TEST_FOLDER_ID, name: "Office Test Lab", kind: "folder", parentId: "documents", size: 0, modified: now(), deleted: false }
  const files = await Promise.all(OFFICE_FIXTURES.map(async (fixture): Promise<Entry> => {
    const response = await fetch("/file-test-fixtures/" + fixture.source)
    if (!response.ok) throw new Error("Could not load bundled Office fixture: " + fixture.ext.toUpperCase())
    let blob: Blob
    if ("base64" in fixture && fixture.base64) {
      const encoded = (await response.text()).trim()
      const binary = atob(encoded)
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0))
      blob = new Blob([bytes], { type: "application/octet-stream" })
    } else {
      blob = await response.blob()
    }
    const name = "Sample " + fixture.ext.toUpperCase() + " — " + fixture.title + "." + fixture.ext
    const storageId = "office-fixture-" + fixture.ext
    const file = new File([blob], name, { type: blob.type || "application/octet-stream" })
    await storeUploadedFile(storageId, file)
    return { id: "office-fixture-entry-" + fixture.ext, name, kind: "file", parentId: OFFICE_TEST_FOLDER_ID, size: file.size, modified: now(), deleted: false, storageId }
  }))
  return [folder, ...files]
}
function openUploadedFileDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") { reject(new Error("This browser does not support IndexedDB storage.")); return }
    const request = indexedDB.open(FILE_DB_NAME, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(FILE_STORE_NAME)) request.result.createObjectStore(FILE_STORE_NAME)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error || new Error("Could not open local file storage."))
  })
}
export async function storeUploadedFile(id: string, file: File): Promise<void> {
  const db = await openUploadedFileDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(FILE_STORE_NAME, "readwrite")
      transaction.objectStore(FILE_STORE_NAME).put(file, id)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error || new Error("Could not save the uploaded file."))
      transaction.onabort = () => reject(transaction.error || new Error("File storage was interrupted."))
    })
  } finally { db.close() }
}
export async function removeUploadedFile(id: string): Promise<void> {
  const db = await openUploadedFileDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(FILE_STORE_NAME, "readwrite")
      transaction.objectStore(FILE_STORE_NAME).delete(id)
      transaction.oncomplete = () => resolve()
      transaction.onerror = () => reject(transaction.error || new Error("Could not remove the stored file."))
      transaction.onabort = () => reject(transaction.error || new Error("File removal was interrupted."))
    })
  } finally { db.close() }
}
async function readUploadedFile(id: string): Promise<File | null> {
  const db = await openUploadedFileDb()
  try {
    return await new Promise<File | null>((resolve, reject) => {
      const request = db.transaction(FILE_STORE_NAME, "readonly").objectStore(FILE_STORE_NAME).get(id)
      request.onsuccess = () => {
        const value = request.result
        if (value instanceof File) resolve(value)
        else if (value instanceof Blob) resolve(new File([value], id, { type: value.type }))
        else resolve(null)
      }
      request.onerror = () => reject(request.error || new Error("Could not restore the uploaded file."))
    })
  } finally { db.close() }
}
export const getUploadedFile = readUploadedFile
const cloudDemoIds = new Set(["readme", "sample-image", "sample-animation", "sample-pdf", "sample-gif", "sample-video", "office-test-lab"])
function isCloudSyncEntry(entry: Entry) {
  return !cloudDemoIds.has(entry.id) && !entry.id.startsWith("office-fixture-")
}
function cloudEntrySignature(entry: Entry) {
  return JSON.stringify([entry.name, entry.kind, entry.parentId, entry.size, entry.modified, entry.deleted, entry.content || ""])
}
function folderDepth(entry: Entry, entries: Entry[]) {
  let depth = 0
  let parentId = entry.parentId
  const seen = new Set<string>()
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId)
    const parent = entries.find(item => item.id === parentId && item.kind === "folder")
    if (!parent) break
    depth++
    parentId = parent.parentId
  }
  return depth
}
async function fileDataForCloud(entry: Entry): Promise<File | null> {
  if (entry.content !== undefined) {
    if (entry.content.startsWith("data:")) {
      const blob = await fetch(entry.content).then(response => response.blob())
      return new File([blob], entry.name, { type: blob.type || entry.mimeType || "application/octet-stream" })
    }
    return new File([entry.content], entry.name, { type: entry.mimeType || "text/plain" })
  }
  if (entry.file) return new File([entry.file], entry.name, { type: entry.file.type, lastModified: entry.file.lastModified })
  if (entry.storageId) {
    const local = await readUploadedFile(entry.storageId)
    if (local) return new File([local], entry.name, { type: local.type, lastModified: local.lastModified })
  }
  return null
}
function loadSavedEntries(): Entry[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return seed
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return seed
    const valid = parsed.filter((entry): entry is Entry => entry && typeof entry.id === "string" && typeof entry.name === "string" && (entry.kind === "folder" || entry.kind === "file") && (entry.parentId === null || typeof entry.parentId === "string") && typeof entry.deleted === "boolean")
    return valid.length ? valid : seed
  } catch { return seed }
}
function loadSavedShortcuts(): string[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(SHORTCUTS_KEY) || "[]")
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : []
  } catch { return [] }
}
export function WindowsExplorerProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>(loadSavedEntries)
  const [desktopShortcuts, setDesktopShortcuts] = useState<string[]>(loadSavedShortcuts)
  const [openDocument, setOpenDocument] = useState<(entry: Entry) => void>(() => () => {})
  const [cloudReady, setCloudReady] = useState(false)
  const entriesRef = useRef(entries)
  const cloudReadyRef = useRef(false)
  const cloudBaselineRef = useRef<Map<string, Entry>>(new Map())
  entriesRef.current = entries

  useEffect(() => {
    if (localStorage.getItem(MEDIA_FIXTURES_KEY) === "ready") return
    const bundled = seed.filter(entry => ["sample-image", "sample-animation", "sample-pdf", "sample-gif", "sample-video"].includes(entry.id))
    setEntries(current => {
      const bundledById = new Map(bundled.map(entry => [entry.id, entry]))
      const merged = current.map(entry => {
        const sample = bundledById.get(entry.id)
        if (!sample) return entry
        bundledById.delete(entry.id)
        return entry.content || entry.file ? entry : sample
      })
      return [...merged, ...bundledById.values()]
    })
    localStorage.setItem(MEDIA_FIXTURES_KEY, "ready")
  }, [])

  useEffect(() => {
    let cancelled = false
    const installOfficeTestFiles = async () => {
      try {
        if (localStorage.getItem(OFFICE_FIXTURES_KEY) === "ready") return
        const bundled = await loadBundledOfficeFixtures()
        if (cancelled) return
        setEntries(current => {
          const existing = new Set(current.map(entry => entry.id))
          return [...current, ...bundled.filter(entry => !existing.has(entry.id))]
        })
        localStorage.setItem(OFFICE_FIXTURES_KEY, "ready")
      } catch (error) {
        console.warn("Windows 7 Office test files could not be installed yet; will retry on next load.", error)
      }
    }
    void installOfficeTestFiles()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries.map(({ file, ...entry }) => entry))) } catch {}
  }, [entries])

  useEffect(() => {
    if (!getCloudSessionToken()) return
    let cancelled = false
    const bootstrapCloudFiles = async () => {
      try {
        let remote = await listCloudFiles()
        if (cancelled) return
        const remoteIds = new Set(remote.map(entry => entry.id))
        const local = entriesRef.current.filter(isCloudSyncEntry)
        const folders = local.filter(entry => entry.kind === "folder" && !remoteIds.has(entry.id))
          .sort((a, b) => folderDepth(a, local) - folderDepth(b, local))
        for (const folder of folders) {
          if (cancelled) return
          try {
            await createCloudFolder(folder)
            remoteIds.add(folder.id)
          } catch (error) {
            console.warn("Could not sync folder to Money102 cloud:", folder.name, error)
          }
        }
        const files = local.filter(entry => entry.kind === "file" && !remoteIds.has(entry.id))
        for (const item of files) {
          if (cancelled) return
          try {
            const file = await fileDataForCloud(item)
            if (!file) continue
            await uploadCloudFile(item, file)
            remoteIds.add(item.id)
            if (item.deleted) await updateCloudFile(item)
          } catch (error) {
            console.warn("Could not sync file to Money102 cloud:", item.name, error)
          }
        }
        remote = await listCloudFiles()
        if (cancelled) return
        const current = entriesRef.current
        const demo = current.filter(entry => !isCloudSyncEntry(entry))
        const localOnly = current.filter(entry => isCloudSyncEntry(entry) && !remote.some(item => item.id === entry.id))
        const remoteEntries = await Promise.all(remote.map(async item => {
          const cached = current.find(entry => entry.id === item.id)
          if (cached?.file && cached.size === item.size && cached.modified === item.modified) return { ...item, file: cached.file }
          if (cached?.file && cached.storageId) await removeUploadedFile(cached.storageId).catch(() => undefined)
          return item
        }))
        cloudBaselineRef.current = new Map(remoteEntries.map(item => [item.id, item]))
        cloudReadyRef.current = true
        setCloudReady(true)
        setEntries([...demo, ...remoteEntries, ...localOnly])
      } catch (error) {
        console.warn("Money102 cloud file sync is not available yet:", error)
      }
    }
    void bootstrapCloudFiles()
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!cloudReadyRef.current || !getCloudSessionToken()) return
    const snapshot = entries
    const timer = window.setTimeout(() => {
      void (async () => {
        const baseline = cloudBaselineRef.current
        const current = snapshot.filter(isCloudSyncEntry)
        const currentIds = new Set(current.map(entry => entry.id))
        const removed = [...baseline.values()].filter(item => !currentIds.has(item.id))
          .sort((a, b) => (a.kind === "folder" ? 1 : 0) - (b.kind === "folder" ? 1 : 0) || folderDepth(b, [...baseline.values()]) - folderDepth(a, [...baseline.values()]))
        for (const item of removed) {
          try { await deleteCloudFile(item.id); baseline.delete(item.id) }
          catch (error) { console.warn("Could not remove cloud file:", item.id, error) }
        }
        const folders = current.filter(entry => entry.kind === "folder")
          .sort((a, b) => folderDepth(a, current) - folderDepth(b, current))
        const files = current.filter(entry => entry.kind === "file")
        for (const item of [...folders, ...files]) {
          const previous = baseline.get(item.id)
          try {
            if (!previous) {
              if (item.kind === "folder") await createCloudFolder(item)
              else {
                const file = await fileDataForCloud(item)
                if (!file) continue
                await uploadCloudFile(item, file)
              }
              baseline.set(item.id, { ...item })
              if (item.deleted) await updateCloudFile(item)
              continue
            }
            const metadataChanged = item.name !== previous.name || item.parentId !== previous.parentId || item.deleted !== previous.deleted
            const contentChanged = item.kind === "file" && (item.size !== previous.size || item.content !== previous.content || Boolean(item.file && previous.file && item.file !== previous.file))
            if (contentChanged) {
              const file = await fileDataForCloud(item)
              if (file) await replaceCloudFile(item, file)
            }
            if (metadataChanged) await updateCloudFile(item)
            if (metadataChanged || contentChanged) baseline.set(item.id, { ...item })
          } catch (error) {
            console.warn("Could not sync Money102 file change:", item.name, error)
          }
        }
      })()
    }, 350)
    return () => window.clearTimeout(timer)
  }, [entries, cloudReady])

  useEffect(() => {
    if (!cloudReady || !getCloudSessionToken()) return
    let active = true
    const refreshFromCloud = async () => {
      if (document.visibilityState !== "visible") return
      try {
        const remote = await listCloudFiles()
        if (!active) return
        const current = entriesRef.current
        const baseline = cloudBaselineRef.current
        const remoteById = new Map(remote.map(item => [item.id, item]))
        const demo = current.filter(item => !isCloudSyncEntry(item))
        const merged: Entry[] = [...demo]
        for (const item of remote) {
          const local = current.find(candidate => candidate.id === item.id)
          const previous = baseline.get(item.id)
          const localHasPendingChanges = Boolean(local && previous && cloudEntrySignature(local) !== cloudEntrySignature(previous))
          if (localHasPendingChanges && local) merged.push(local)
          else if (local?.file && local.size === item.size && local.modified === item.modified) merged.push({ ...item, file: local.file })
          else {
            if (local?.storageId) await removeUploadedFile(local.storageId).catch(() => undefined)
            merged.push(item)
          }
        }
        for (const local of current.filter(item => isCloudSyncEntry(item) && !remoteById.has(item.id))) {
          const previous = baseline.get(local.id)
          if (!previous || cloudEntrySignature(local) !== cloudEntrySignature(previous)) merged.push(local)
          else if (local.storageId) await removeUploadedFile(local.storageId).catch(() => undefined)
        }
        const nextBaseline = new Map<string, Entry>()
        for (const item of remote) {
          const local = current.find(candidate => candidate.id === item.id)
          const previous = baseline.get(item.id)
          if (local && previous && cloudEntrySignature(local) !== cloudEntrySignature(previous)) nextBaseline.set(item.id, previous)
          else nextBaseline.set(item.id, item)
        }
        cloudBaselineRef.current = nextBaseline
        setEntries(merged)
      } catch (error) {
        console.warn("Could not refresh Money102 cloud file list:", error)
      }
    }
    const onFocus = () => { void refreshFromCloud() }
    window.addEventListener("focus", onFocus)
    const interval = window.setInterval(() => { void refreshFromCloud() }, 30_000)
    return () => {
      active = false
      window.removeEventListener("focus", onFocus)
      window.clearInterval(interval)
    }
  }, [cloudReady])

  useEffect(() => {
    let cancelled = false
    const restoreFiles = async () => {
      const missing = entries.filter(entry => entry.kind === "file" && entry.storageId && !entry.file)
      if (!missing.length) return
      const restored = await Promise.all(missing.map(async entry => {
        try {
          let file = await readUploadedFile(entry.storageId!)
          if (!file && getCloudSessionToken()) {
            file = await downloadCloudFile(entry.id, entry.name)
            await storeUploadedFile(entry.storageId!, file)
          }
          return [entry.id, file] as const
        } catch { return [entry.id, null] as const }
      }))
      if (cancelled) return
      const byId = new Map(restored.filter((item): item is readonly [string, File] => item[1] instanceof File))
      if (byId.size) {
        for (const [id, file] of byId) {
          const previous = cloudBaselineRef.current.get(id)
          if (previous) cloudBaselineRef.current.set(id, { ...previous, file })
        }
        setEntries(current => current.map(entry => byId.has(entry.id) ? { ...entry, file: byId.get(entry.id)! } : entry))
      }
    }
    void restoreFiles()
    return () => { cancelled = true }
  }, [entries])

  useEffect(() => {
    try { localStorage.setItem(SHORTCUTS_KEY, JSON.stringify(desktopShortcuts)) } catch {}
  }, [desktopShortcuts])

  return <ExplorerStore.Provider value={{ entries, setEntries, desktopShortcuts, setDesktopShortcuts, openDocument, setOpenDocument }}>{children}</ExplorerStore.Provider>
}
export function useWindowsExplorerStore() {
  const store = useContext(ExplorerStore)
  if (!store) throw new Error("useWindowsExplorerStore must be used inside WindowsExplorerProvider")
  return store
}
function fileExtension(name: string) { return name.includes(".") ? name.split(".").pop()?.toLowerCase() || "" : "" }
function fileTypeMeta(name: string) {
  const ext = fileExtension(name)
  if (["doc", "dot", "docx", "docm", "dotx", "dotm", "odt", "ott", "fodt", "rtf"].includes(ext)) return { app: "word", mark: "W", label: "Microsoft Word" }
  if (["xls", "xlt", "xlsx", "xlsm", "xltx", "xltm", "ods", "ots", "fods", "csv", "tsv"].includes(ext)) return { app: "excel", mark: "X", label: "Microsoft Excel" }
  if (["ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odp", "otp", "fodp"].includes(ext)) return { app: "powerpoint", mark: "P", label: "Microsoft PowerPoint" }
  if (ext === "pdf") return { app: "pdf", mark: "PDF", label: "PDF document" }
  if (["png", "apng", "jpg", "jpeg", "gif", "webp", "bmp", "avif", "svg"].includes(ext)) return { app: "image", mark: "IMG", label: "Image file" }
  if (["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "wma"].includes(ext)) return { app: "audio", mark: "♫", label: "Audio file" }
  if (["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"].includes(ext)) return { app: "video", mark: "▶", label: "Video file" }
  if (["txt", "md", "log", "json", "xml", "html", "htm", "css", "js", "ts"].includes(ext)) return { app: "text", mark: "TXT", label: "Text document" }
  return { app: "generic", mark: ext.slice(0, 3).toUpperCase() || "FILE", label: ext ? ext.toUpperCase() + " file" : "File" }
}
function fileTypeLabel(name: string) { const meta = fileTypeMeta(name); const ext = fileExtension(name); return ext ? `${meta.label} (.${ext})` : meta.label }
// Tango Desktop Project folder artwork is public domain; see https://commons.wikimedia.org/wiki/Category:Images_from_the_Tango_project
const tangoIcon = (name: string) => `https://commons.wikimedia.org/wiki/Special:Redirect/file/${encodeURIComponent(name)}`
function EntryIcon({ entry, size = 22 }: { entry: Entry; size?: number }) {
  if (entry.kind === "folder") return <img className="win7-entry-icon" src={tangoIcon("Folder.svg")} width={size} height={size} alt="" loading="lazy" />
  const meta = fileTypeMeta(entry.name)
  return <span className={`win7-file-app-icon win7-file-app-icon-${meta.app}`} style={{ width: size, height: size }} title={fileTypeLabel(entry.name)} aria-label={fileTypeLabel(entry.name)}><b>{meta.mark}</b></span>
}
function formatSize(bytes: number) {
  if (bytes === 0) return "0 bytes"
  if (bytes < 1024) return bytes + " bytes"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
  return (bytes / (1024 * 1024)).toFixed(1) + " MB"
}
export default function WindowsExplorer({ initialLocation = "computer", initialEntryId }: { initialLocation?: "computer" | "recycle"; initialEntryId?: string | null }) {
  const { entries, setEntries, desktopShortcuts, setDesktopShortcuts, openDocument } = useWindowsExplorerStore()
  const [location, setLocation] = useState<"computer" | "recycle">(initialLocation)
  const [folderId, setFolderId] = useState<string | null>(null)
  const [libraryFilter, setLibraryFilter] = useState<LibraryKind | null>(null)
  const [libraryFolders, setLibraryFolders] = useState<Partial<Record<LibraryKind, string[]>>>(() => {
    try { const parsed = JSON.parse(localStorage.getItem("money102-win7-libraries-v1") || "{}"); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {} } catch { return {} }
  })
  const [libraryNames, setLibraryNames] = useState<Partial<Record<LibraryKind, string>>>(() => {
    try { const parsed = JSON.parse(localStorage.getItem("money102-win7-library-names-v1") || "{}"); return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {} } catch { return {} }
  })
  const [libraryManagerOpen, setLibraryManagerOpen] = useState(false)
  const [createItemKind, setCreateItemKind] = useState<"folder" | "text" | null>(null)
  const [createItemName, setCreateItemName] = useState("")
  const [createItemError, setCreateItemError] = useState("")
  const createItemInputRef = useRef<HTMLInputElement>(null)
  const [libraryManagerKind, setLibraryManagerKind] = useState<LibraryKind>("documents")
  const [libraryNameDraft, setLibraryNameDraft] = useState("")
  const [libraryDraft, setLibraryDraft] = useState<string[]>([])
  const [history, setHistory] = useState<Array<{ location: "computer" | "recycle"; folderId: string | null; libraryFilter: LibraryKind | null }>>([{ location: initialLocation, folderId: null, libraryFilter: null }])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [editingAddress, setEditingAddress] = useState(false)
  const [addressValue, setAddressValue] = useState("Computer")
  const addressInputRef = useRef<HTMLInputElement>(null)
  const [menuOpen, setMenuOpen] = useState<string | null>(null)
  const [showFolders, setShowFolders] = useState(true)
  const [expandedFolders, setExpandedFolders] = useState<Set<string>>(() => new Set())
  const [collapsedNavSections, setCollapsedNavSections] = useState<Set<string>>(() => new Set())
  const [navSectionsLoaded, setNavSectionsLoaded] = useState(false)
  const [showSearch, setShowSearch] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [lastSelected, setLastSelected] = useState<string | null>(null)
  const [selectionAnchor, setSelectionAnchor] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [view, setView] = useState<"details" | "icons" | "list" | "tiles">("details")
  const [sortBy, setSortBy] = useState<"name" | "modified" | "type" | "size">("name")
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc")
  const [renamingId, setRenamingId] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState("")
  const renameInputRef = useRef<HTMLInputElement>(null)
  const explorerBodyRef = useRef<HTMLDivElement>(null)
  const marqueeStartRef = useRef<{ x: number; y: number; clientX: number; clientY: number; additive: boolean } | null>(null)
  const marqueeMovedRef = useRef(false)
  const marqueeEndRef = useRef<{ clientX: number; clientY: number } | null>(null)
  const [marquee, setMarquee] = useState<{ left: number; top: number; width: number; height: number } | null>(null)
  const [clipboard, setClipboard] = useState<{ ids: string[]; cut: boolean } | null>(null)
  const [properties, setProperties] = useState<Entry[] | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string | null } | null>(null)
  const [notice, setNotice] = useState("Files and folders are saved in this browser. Large uploads may exceed browser storage limits.")
  const uploadRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!createItemKind) return
    createItemInputRef.current?.focus()
    createItemInputRef.current?.select()
  }, [createItemKind])
  useEffect(() => {
    try { localStorage.setItem("money102-win7-libraries-v1", JSON.stringify(libraryFolders)) } catch {}
  }, [libraryFolders])
  useEffect(() => {
    try { localStorage.setItem("money102-win7-library-names-v1", JSON.stringify(libraryNames)) } catch {}
  }, [libraryNames])
  useEffect(() => {
    try {
      const saved = localStorage.getItem("money102-win7-nav-sections-v1")
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) setCollapsedNavSections(new Set(parsed.filter(item => typeof item === "string")))
      }
    } catch { /* Ignore unavailable or malformed navigation preferences. */ }
    setNavSectionsLoaded(true)
  }, [])
  useEffect(() => {
    if (!navSectionsLoaded) return
    try { localStorage.setItem("money102-win7-nav-sections-v1", JSON.stringify([...collapsedNavSections])) } catch { /* Navigation remains usable without persistence. */ }
  }, [collapsedNavSections, navSectionsLoaded])
  useEffect(() => {
    if (!initialEntryId) return
    const target = entries.find(entry => entry.id === initialEntryId && !entry.deleted)
    if (!target) return
    setLocation("computer"); setFolderId(target.kind === "folder" ? target.id : target.parentId); setQuery(""); setSelected([target.id])
  }, [initialEntryId])
  useEffect(() => {
    if (!folderId) return
    const ancestors: string[] = []
    let cursor = entries.find(entry => entry.id === folderId && entry.kind === "folder" && !entry.deleted)
    while (cursor) {
      ancestors.push(cursor.id)
      cursor = entries.find(entry => entry.id === cursor?.parentId && entry.kind === "folder" && !entry.deleted)
    }
    setExpandedFolders(current => new Set([...current, ...ancestors]))
  }, [folderId, entries])
  const currentFolder = entries.find(entry => entry.id === folderId && entry.kind === "folder" && !entry.deleted)
  const visible = useMemo(() => {
    if (location === "recycle") return entries.filter(entry => entry.deleted && (!query.trim() || entry.name.toLowerCase().includes(query.trim().toLowerCase()) || (!!entry.content && !entry.content.startsWith("data:") && entry.content.toLowerCase().includes(query.trim().toLowerCase()))))
    const activeLibraryExtensions = libraryFilter ? libraryExtensions[libraryFilter] : null
    const inLibrary = activeLibraryExtensions
      ? entries.filter(entry => {
          if (entry.deleted || entry.kind !== "file" || !isInLibrarySource(entry)) return false
          const extension = entry.name.includes(".") ? entry.name.split(".").pop()?.toLowerCase() || "" : ""
          return activeLibraryExtensions.includes(extension)
        })
      : query.trim() ? entries.filter(entry => !entry.deleted) : entries.filter(entry => !entry.deleted && entry.parentId === folderId)
    if (query.trim()) return inLibrary.filter(entry => entry.name.toLowerCase().includes(query.trim().toLowerCase()) || (!!entry.content && !entry.content.startsWith("data:") && entry.content.toLowerCase().includes(query.trim().toLowerCase())))
    return inLibrary
  }, [entries, folderId, location, libraryFilter, query])
  const sortedVisible = useMemo(() => [...visible].sort((a, b) => {
    let comparison = 0
    if (sortBy === "name") comparison = a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
    else if (sortBy === "modified") comparison = a.modified.localeCompare(b.modified, undefined, { numeric: true })
    else if (sortBy === "type") comparison = (a.kind === "folder" ? "File folder" : fileTypeLabel(a.name)).localeCompare(b.kind === "folder" ? "File folder" : fileTypeLabel(b.name), undefined, { numeric: true, sensitivity: "base" })
    else if (sortBy === "size") comparison = (a.kind === "folder" ? folderBytes(a.id) : a.size) - (b.kind === "folder" ? folderBytes(b.id) : b.size)
    return sortDirection === "asc" ? comparison : -comparison
  }), [visible, sortBy, sortDirection, entries])
  const ancestors = useMemo(() => {
    const chain: Entry[] = []; let cursor = currentFolder
    while (cursor) { chain.unshift(cursor); cursor = entries.find(entry => entry.id === cursor?.parentId && entry.kind === "folder" && !entry.deleted) }
    return chain
  }, [currentFolder, entries])
  function navigate(id: string | null, nextLocation: "computer" | "recycle" = "computer", record = true, nextLibraryFilter: LibraryKind | null = null) {
    setFolderId(id); setLocation(nextLocation); setLibraryFilter(nextLibraryFilter); setQuery(""); setSelected([]); setContextMenu(null); setMenuOpen(null); setEditingAddress(false)
    if (record) { const next = { location: nextLocation, folderId: id, libraryFilter: nextLibraryFilter }; setHistory(items => [...items.slice(0, historyIndex + 1), next]); setHistoryIndex(index => index + 1) }
  }
  function navigateLibrary(kind: LibraryKind, record = true) { navigate(null, "computer", record, kind) }
  function isInLibrarySource(entry: Entry): boolean {
    if (!libraryFilter) return true
    const sources = libraryFolders[libraryFilter]
    if (!sources) return true
    let parentId = entry.parentId
    while (parentId) {
      if (sources.includes(parentId)) return true
      parentId = entries.find(item => item.id === parentId && item.kind === "folder" && !item.deleted)?.parentId || null
    }
    return false
  }
  function libraryName(kind: LibraryKind) { return libraryNames[kind]?.trim() || libraryLabels[kind] }
  function openLibraryManager(kind: LibraryKind | null = libraryFilter, includeFolderId?: string) {
    const target = kind || "documents"
    setLibraryManagerKind(target)
    setLibraryNameDraft(libraryName(target))
    const existing = libraryFolders[target] || (includeFolderId ? [] : entries.filter(item => item.kind === "folder" && !item.deleted && item.parentId === null).map(item => item.id))
    setLibraryDraft([...new Set(includeFolderId ? [...existing, includeFolderId] : existing)])
    setLibraryManagerOpen(true)
  }
  function saveLibraryFolders() {
    const valid = [...new Set(libraryDraft)].filter(id => entries.some(item => item.id === id && item.kind === "folder" && !item.deleted))
    setLibraryFolders(current => ({ ...current, [libraryManagerKind]: valid }))
    setLibraryNames(current => ({ ...current, [libraryManagerKind]: libraryNameDraft.trim() || libraryLabels[libraryManagerKind] }))
    setLibraryManagerOpen(false)
    setNotice(`${libraryNameDraft.trim() || libraryLabels[libraryManagerKind]} library updated.`)
  }
  function toggleLibraryFolder(id: string) {
    setLibraryDraft(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
  }
  function goBack() { if (historyIndex <= 0) return; const index = historyIndex - 1; const target = history[index]; setHistoryIndex(index); navigate(target.folderId, target.location, false, target.libraryFilter || null) }
  function goForward() { if (historyIndex >= history.length - 1) return; const index = historyIndex + 1; const target = history[index]; setHistoryIndex(index); navigate(target.folderId, target.location, false, target.libraryFilter || null) }
  function goUp() { if (location === "recycle") { navigate(null); return } if (libraryFilter) { navigate(null); return } if (folderId) navigate(currentFolder?.parentId ?? null) }
  function beginAddressEdit() {
    const path = location === "recycle" ? "Computer\\Recycle Bin" : libraryFilter ? ["Computer", "Libraries", libraryName(libraryFilter)].join("\\") : ["Computer", ...ancestors.map(item => item.name)].join("\\")
    setAddressValue(path); setEditingAddress(true)
    requestAnimationFrame(() => { addressInputRef.current?.focus(); addressInputRef.current?.select() })
  }
  function commitAddressEdit() {
    const parts = addressValue.split(/[\\\\/]+/).map(part => part.trim()).filter(Boolean)
    if (!parts.length || parts[0].toLocaleLowerCase() !== "computer") {
      setNotice("Address not found. Start the path with Computer.")
      setEditingAddress(false); return
    }
    if (parts.length === 1) { navigate(null); return }
    if (parts.length === 2 && parts[1].toLocaleLowerCase() === "recycle bin") { navigate(null, "recycle"); return }
    if (parts.length === 3 && parts[1].toLocaleLowerCase() === "libraries") {
      const kind = (Object.keys(libraryLabels) as LibraryKind[]).find(key => libraryLabels[key].toLocaleLowerCase() === parts[2].toLocaleLowerCase())
      if (kind) { navigateLibrary(kind); return }
    }
    let parentId: string | null = null
    for (const name of parts.slice(1)) {
      const match = entries.find(entry => !entry.deleted && entry.kind === "folder" && entry.parentId === parentId && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase())
      if (!match) {
        setNotice("Address not found: " + addressValue)
        setEditingAddress(false); return
      }
      parentId = match.id
    }
    navigate(parentId)
  }
  function isDescendant(id: string, ancestorId: string): boolean {
    let cursor = entries.find(entry => entry.id === id)
    while (cursor?.parentId) { if (cursor.parentId === ancestorId) return true; cursor = entries.find(entry => entry.id === cursor?.parentId) }
    return false
  }
  function subtreeIds(id: string): string[] {
    return [id, ...entries.filter(entry => entry.parentId === id).flatMap(entry => subtreeIds(entry.id))]
  }
  function nameExists(name: string, parentId: string | null, except: string[] = []) {
    return entries.some(entry => !entry.deleted && !except.includes(entry.id) && entry.parentId === parentId && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  }
  function createFolder() {
    if (location !== "computer" || libraryFilter) return
    setCreateItemError("")
    setCreateItemName("")
    setCreateItemKind("folder")
  }
  function createTextFile() {
    if (location !== "computer" || libraryFilter) return
    setCreateItemError("")
    setCreateItemName("New Text Document.txt")
    setCreateItemKind("text")
  }
  function commitCreateItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!createItemKind) return
    const rawName = createItemName.trim()
    if (!rawName) return
    const name = createItemKind === "text" && !rawName.toLowerCase().endsWith(".txt") ? rawName + ".txt" : rawName
    if (/[<>:"/\\|?*]/.test(name) || /\.$/.test(name)) { setCreateItemError('Names cannot contain \\< > : " / \\ | ? * or end with a period.'); return }
    if (nameExists(name, folderId)) { setCreateItemError("An item with that name already exists in this folder."); return }
    const id = crypto.randomUUID()
    if (createItemKind === "folder") {
      setEntries(items => [...items, { id, name, kind: "folder", parentId: folderId, size: 0, modified: now(), deleted: false }])
      setNotice("Folder created.")
    } else {
      const entry: Entry = { id, name, kind: "file", parentId: folderId, size: 0, modified: now(), deleted: false, content: "" }
      setEntries(items => [...items, entry])
      setSelected([entry.id])
      openDocument(entry)
      setNotice("Text document created.")
    }
    setCreateItemKind(null)
  }
  async function emptyRecycleBin() {
    const deleted = entries.filter(entry => entry.deleted)
    if (!deleted.length) { setNotice("Recycle Bin is already empty."); return }
    if (!window.confirm("Permanently delete all items in the Recycle Bin? This cannot be undone.")) return
    const stored = deleted.filter(entry => entry.kind === "file" && entry.storageId)
    const results = await Promise.allSettled(stored.map(entry => removeUploadedFile(entry.storageId!)))
    setEntries(items => items.filter(entry => !entry.deleted))
    setSelected([])
    setNotice(results.some(result => result.status === "rejected") ? "Recycle Bin emptied. Some browser file data could not be cleared." : "Recycle Bin emptied.")
  }
  function startRename(id = selected.length === 1 ? selected[0] : null) {
    if (!id || location === "recycle" || libraryFilter) return
    const target = entries.find(entry => entry.id === id && !entry.deleted)
    if (!target) return
    setSelected([id]); setLastSelected(id); setSelectionAnchor(id)
    setRenamingId(id); setRenameValue(target.name)
    requestAnimationFrame(() => { renameInputRef.current?.focus(); renameInputRef.current?.select() })
  }
  function commitRename() {
    if (!renamingId) return
    const target = entries.find(entry => entry.id === renamingId && !entry.deleted)
    const name = renameValue.trim()
    if (!target || !name) { setRenamingId(null); return }
    if (nameExists(name, target.parentId, [target.id])) {
      setNotice("Rename blocked: another item already uses that name.")
      setRenameValue(target.name); setRenamingId(null); return
    }
    if (name !== target.name) {
      setEntries(items => items.map(entry => entry.id === target.id ? { ...entry, name, modified: now() } : entry))
      setNotice("Item renamed.")
    }
    setRenamingId(null)
  }
  function cancelRename() { setRenamingId(null); setRenameValue("") }
  function renameSelected() { if (selected.length === 1) startRename(selected[0]) }
  function toggleSort(key: "name" | "modified" | "type" | "size") {
    if (sortBy === key) setSortDirection(current => current === "asc" ? "desc" : "asc")
    else { setSortBy(key); setSortDirection("asc") }
  }
  function sortHeader(key: "name" | "modified" | "type" | "size", label: string) {
    const active = sortBy === key
    return <button type="button" className={`win7-sort-header ${active ? "is-active" : ""}`} aria-label={`Sort by ${label}`} aria-sort={active ? sortDirection === "asc" ? "ascending" : "descending" : "none"} onClick={() => toggleSort(key)}>{label}{active ? sortDirection === "asc" ? " ▲" : " ▼" : ""}</button>
  }
  function deleteSelected() {
    if (libraryFilter) return
    const ids = [...new Set(selected.flatMap(subtreeIds))]
    if (!ids.length) return
    setEntries(items => items.map(entry => ids.includes(entry.id) ? { ...entry, deleted: true, modified: now() } : entry))
    setSelected([]); setNotice("Selected items and their contents moved to Recycle Bin.")
  }
  function restoreSelected() {
    const restoreIds = selected.flatMap(id => {
      const collected = subtreeIds(id)
      let cursor = entries.find(entry => entry.id === id)
      while (cursor?.parentId) {
        const parent = entries.find(entry => entry.id === cursor?.parentId)
        if (!parent?.deleted) break
        collected.push(...subtreeIds(parent.id))
        cursor = parent
      }
      return collected
    })
    const ids = [...new Set(restoreIds)]
    const restoreEntries = entries.filter(entry => ids.includes(entry.id))
    const collision = restoreEntries.some(entry => {
      const parent = entries.find(item => item.id === entry.parentId)
      return !ids.includes(entry.parentId || "") && nameExists(entry.name, entry.parentId, ids) && (!parent || !parent.deleted)
    })
    if (collision) { setNotice("Restore blocked: an item with the same name already exists in the original folder."); return }
    setEntries(items => items.map(entry => ids.includes(entry.id) ? { ...entry, deleted: false, modified: now() } : entry))
    setSelected([]); setNotice("Items restored with their folder structure.")
  }
  async function permanentlyDelete() {
    if (!selected.length || !window.confirm("Permanently delete the selected items and all contents?")) return
    const ids = new Set(selected.flatMap(subtreeIds))
    const stored = entries.filter(entry => ids.has(entry.id) && entry.kind === "file" && entry.storageId)
    const results = await Promise.allSettled(stored.map(entry => removeUploadedFile(entry.storageId!)))
    setEntries(items => items.filter(entry => !ids.has(entry.id)))
    setSelected([])
    setNotice(results.some(result => result.status === "rejected") ? "Items deleted. Some browser file data could not be cleared." : "Selected items permanently deleted from this browser.")
  }
  function copySelected(cut = false) {
    if (libraryFilter && cut) { setNotice("Libraries are virtual views. Open the file's original folder to move it."); return }
    const valid = selected.filter(id => entries.some(entry => entry.id === id && !entry.deleted))
    if (!valid.length) return
    // A selected folder already carries its descendants; do not process those children twice.
    const roots = valid.filter(id => !valid.some(otherId => otherId !== id && isDescendant(id, otherId)))
    setClipboard({ ids: roots, cut }); setNotice(cut ? "Cut: choose a destination and select Paste." : "Copied: choose a destination and select Paste.")
  }
  function cloneTree(entry: Entry, parentId: string | null): Entry[] {
    const clone = { ...entry, id: crypto.randomUUID(), parentId, deleted: false, modified: now() }
    const children = entries.filter(child => child.parentId === entry.id && !child.deleted)
    return [clone, ...children.flatMap(child => cloneTree(child, clone.id))]
  }
  function pasteItems() {
    if (!clipboard || location !== "computer" || libraryFilter) return
    const moving = entries.filter(entry => clipboard.ids.includes(entry.id) && !entry.deleted)
    if (!moving.length) { setClipboard(null); return }
    if (moving.some(entry => entry.id === folderId || (entry.kind === "folder" && isDescendant(folderId || "", entry.id)))) {
      setNotice("A folder cannot be moved or copied into itself or one of its descendants."); return
    }
    const excluded = clipboard.cut ? moving.map(entry => entry.id) : []
    if (moving.some(entry => nameExists(entry.name, folderId, excluded))) { setNotice("Paste blocked: the destination already contains an item with the same name."); return }
    if (clipboard.cut) {
      const ids = new Set(moving.flatMap(entry => subtreeIds(entry.id)))
      setEntries(items => items.map(entry => ids.has(entry.id) ? { ...entry, parentId: moving.some(root => root.id === entry.id) ? folderId : entry.parentId, modified: now() } : entry))
      setClipboard(null); setNotice("Items moved.")
    } else {
      const clones = moving.flatMap(entry => cloneTree(entry, folderId))
      setEntries(items => [...items, ...clones]); setNotice("Items copied.")
    }
    setSelected([])
  }
  function moveEntriesToFolder(ids: string[], destinationId: string | null) {
    if (location !== "computer" || libraryFilter) return
    const roots = [...new Set(ids)].filter(id => entries.some(entry => entry.id === id && !entry.deleted))
      .filter(id => !ids.some(otherId => otherId !== id && isDescendant(id, otherId)))
    if (!roots.length) return
    const destination = destinationId ? entries.find(entry => entry.id === destinationId && entry.kind === "folder" && !entry.deleted) : null
    if (destinationId && !destination) return
    if (roots.some(id => id === destinationId || (destinationId && entries.find(entry => entry.id === id)?.kind === "folder" && isDescendant(destinationId, id)))) {
      setNotice("A folder cannot be moved into itself or one of its descendants."); return
    }
    const moving = entries.filter(entry => roots.includes(entry.id))
    if (moving.every(entry => entry.parentId === destinationId)) return
    const subtree = new Set(roots.flatMap(subtreeIds))
    if (moving.some(entry => nameExists(entry.name, destinationId, [...subtree]))) {
      setNotice("Move blocked: the destination already contains an item with the same name."); return
    }
    setEntries(items => items.map(entry => roots.includes(entry.id) ? { ...entry, parentId: destinationId, modified: now() } : entry))
    setSelected([]); setNotice("Items moved.")
  }
  function beginInternalDrag(event: DragEvent<HTMLElement>, id: string) {
    const ids = selected.includes(id) ? selected : [id]
    const roots = ids.filter(itemId => !ids.some(otherId => otherId !== itemId && isDescendant(itemId, otherId)))
    event.dataTransfer.setData("application/x-win7-entry-ids", JSON.stringify(roots))
    event.dataTransfer.effectAllowed = "move"
    if (!selected.includes(id)) setSelected([id])
  }
  function dropInternalDrag(event: DragEvent<HTMLElement>, destinationId: string | null) {
    const payload = event.dataTransfer.getData("application/x-win7-entry-ids")
    if (!payload) return false
    event.preventDefault(); event.stopPropagation()
    try {
      const ids = JSON.parse(payload)
      if (Array.isArray(ids) && ids.every(id => typeof id === "string")) moveEntriesToFolder(ids, destinationId)
    } catch { setNotice("Could not move the selected items.") }
    return true
  }
  async function uploadFiles(files: FileList | null) {
    if (!files?.length || location !== "computer" || libraryFilter) return
    const usedNames = new Set(entries.filter(entry => !entry.deleted && entry.parentId === folderId).map(entry => entry.name.toLocaleLowerCase()))
    const candidates = Array.from(files).filter(file => { const key = file.name.toLocaleLowerCase(); if (usedNames.has(key)) return false; usedNames.add(key); return true })
    const results = await Promise.all(candidates.map(async file => {
      const id = crypto.randomUUID()
      try {
        await storeUploadedFile(id, file)
        return { id, name: file.name, kind: "file" as const, parentId: folderId, size: file.size, modified: now(), deleted: false, storageId: id, file }
      } catch {
        return null
      }
    }))
    const added = results.filter((entry): entry is NonNullable<typeof entry> => entry !== null)
    if (added.length) setEntries(items => [...items, ...added])
    const failed = candidates.length - added.length
    const skipped = files.length - candidates.length
    setNotice(added.length + " file(s) saved in this browser's file storage." + (skipped ? " Duplicate names were skipped (" + skipped + ")." : "") + (failed ? " " + failed + " file(s) could not be stored; check browser storage availability." : ""))
    if (uploadRef.current) uploadRef.current.value = ""
  }
  async function downloadEntry(entry: Entry) {
    let blob: Blob | null = entry.file || null
    if (!blob && entry.content?.startsWith("data:")) {
      try { blob = await (await fetch(entry.content)).blob() } catch {}
    } else if (!blob && entry.content) blob = new Blob([entry.content], { type: "text/plain;charset=utf-8" })
    if (!blob) { setNotice("This sample item has no file content. Upload a file to test downloads."); return }
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = entry.name; anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  function activate(entry: Entry) { if (entry.kind === "folder") navigate(entry.id); else openDocument(entry) }
  function beginMarquee(event: React.MouseEvent<HTMLDivElement>) {
    if (event.button !== 0 || (event.target as HTMLElement).closest("tr, .win7-file-icons button, .win7-sort-header, input, button, a")) return
    const bounds = event.currentTarget.getBoundingClientRect()
    marqueeStartRef.current = { x: event.clientX - bounds.left + event.currentTarget.scrollLeft, y: event.clientY - bounds.top + event.currentTarget.scrollTop, clientX: event.clientX, clientY: event.clientY, additive: event.ctrlKey || event.metaKey }
    marqueeMovedRef.current = false
    marqueeEndRef.current = { clientX: event.clientX, clientY: event.clientY }
    setMarquee({ left: event.clientX - bounds.left + event.currentTarget.scrollLeft, top: event.clientY - bounds.top + event.currentTarget.scrollTop, width: 0, height: 0 })
    if (!event.ctrlKey && !event.metaKey) setSelected([])
  }
  function updateMarquee(event: React.MouseEvent<HTMLDivElement>) {
    const start = marqueeStartRef.current
    if (!start) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = event.clientX - bounds.left + event.currentTarget.scrollLeft
    const y = event.clientY - bounds.top + event.currentTarget.scrollTop
    marqueeEndRef.current = { clientX: event.clientX, clientY: event.clientY }
    if (Math.abs(event.clientX - start.clientX) > 4 || Math.abs(event.clientY - start.clientY) > 4) marqueeMovedRef.current = true
    if (!marqueeMovedRef.current) return
    setMarquee({ left: Math.min(start.x, x), top: Math.min(start.y, y), width: Math.abs(x - start.x), height: Math.abs(y - start.y) })
  }
  function finishMarquee() {
    const start = marqueeStartRef.current
    if (!start) return
    if (marqueeMovedRef.current && explorerBodyRef.current) {
      const end = marqueeEndRef.current || { clientX: start.clientX, clientY: start.clientY }
      const x1 = Math.min(start.clientX, end.clientX)
      const y1 = Math.min(start.clientY, end.clientY)
      const x2 = Math.max(start.clientX, end.clientX)
      const y2 = Math.max(start.clientY, end.clientY)
      const ids = [...explorerBodyRef.current.querySelectorAll<HTMLElement>("[data-entry-id]")].filter(element => {
        const rect = element.getBoundingClientRect()
        return rect.right >= x1 && rect.left <= x2 && rect.bottom >= y1 && rect.top <= y2
      }).map(element => element.dataset.entryId).filter((id): id is string => !!id)
      setSelected(current => start.additive ? [...new Set([...current, ...ids])] : ids)
      setLastSelected(ids[ids.length - 1] || null)
      setSelectionAnchor(ids[0] || null)
    }
    if (marqueeMovedRef.current) marqueeMovedRef.current = true
    marqueeStartRef.current = null
    marqueeEndRef.current = null
    setMarquee(null)
  }
  function selectEntry(event: MouseEvent, id: string) {
    if (event.shiftKey && (selectionAnchor || lastSelected)) {
      const anchor = selectionAnchor || lastSelected
      const a = sortedVisible.findIndex(item => item.id === anchor); const b = sortedVisible.findIndex(item => item.id === id)
      const range = a >= 0 && b >= 0 ? sortedVisible.slice(Math.min(a, b), Math.max(a, b) + 1).map(item => item.id) : [id]
      setSelected(current => event.ctrlKey || event.metaKey ? [...new Set([...current, ...range])] : range)
    } else if (event.ctrlKey || event.metaKey) {
      setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
      setSelectionAnchor(id)
    } else {
      setSelected([id])
      setSelectionAnchor(id)
    }
    setLastSelected(id); setContextMenu(null)
  }
  function sendToDesktop() {
    const ids = selected.filter(id => entries.some(entry => entry.id === id && !entry.deleted))
    if (!ids.length) return
    setDesktopShortcuts(current => [...new Set([...current, ...ids])])
    setNotice(ids.length + " desktop shortcut(s) created.")
  }
  function showContextMenu(event: MouseEvent, id: string | null) {
    event.preventDefault()
    if (id && !selected.includes(id)) { setSelected([id]); setSelectionAnchor(id); setLastSelected(id) }
    setContextMenu({ x: Math.max(8, Math.min(event.clientX, window.innerWidth - 210)), y: Math.max(8, Math.min(event.clientY, window.innerHeight - 320)), id })
  }
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "l" || event.altKey && event.key.toLowerCase() === "d") { event.preventDefault(); beginAddressEdit(); return }
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return
      if (event.key === "Escape") { setContextMenu(null); setProperties(null); return }
      if (event.key === "F5") { event.preventDefault(); setQuery(""); setSelected([]); setNotice("Folder refreshed.") }
      if (event.key === "Delete") { event.preventDefault(); location === "recycle" ? permanentlyDelete() : deleteSelected() }
      if (event.key === "F2") { event.preventDefault(); renameSelected() }
      if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === "n") { event.preventDefault(); createFolder() }
      if ((event.altKey && event.key === "ArrowUp") || event.key === "Backspace") { event.preventDefault(); goUp() }
      if (event.altKey && event.key === "ArrowLeft") { event.preventDefault(); goBack() }
      if (event.altKey && event.key === "ArrowRight") { event.preventDefault(); goForward() }
      const focusedEntryId = target?.closest<HTMLElement>("[data-entry-id]")?.dataset.entryId || null
      const keyboardCurrentId = lastSelected || focusedEntryId || selected[selected.length - 1] || null
      if ((event.key === "ArrowDown" || event.key === "ArrowUp" || event.key === "Home" || event.key === "End") && sortedVisible.length) {
        const currentIndex = sortedVisible.findIndex(item => item.id === keyboardCurrentId)
        const nextIndex = event.key === "Home" ? 0 : event.key === "End" ? sortedVisible.length - 1 : Math.max(0, Math.min(sortedVisible.length - 1, (currentIndex < 0 ? 0 : currentIndex) + (event.key === "ArrowDown" ? 1 : -1)))
        const nextId = sortedVisible[nextIndex].id
        if (event.shiftKey) {
          const anchorIndex = sortedVisible.findIndex(item => item.id === (selectionAnchor || lastSelected))
          const start = anchorIndex < 0 ? nextIndex : anchorIndex
          const range = sortedVisible.slice(Math.min(start, nextIndex), Math.max(start, nextIndex) + 1).map(item => item.id)
          setSelected(current => event.ctrlKey || event.metaKey ? [...new Set([...current, ...range])] : range)
        } else if (!event.ctrlKey && !event.metaKey) {
          setSelected([nextId]); setSelectionAnchor(nextId)
        }
        setLastSelected(nextId)
        window.setTimeout(() => explorerBodyRef.current?.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(nextId)}"]`)?.focus(), 0)
        event.preventDefault()
      }
      if ((event.key === " " || event.code === "Space") && keyboardCurrentId && (event.ctrlKey || event.metaKey)) {
        event.preventDefault()
        setSelected(current => current.includes(keyboardCurrentId) ? current.filter(id => id !== keyboardCurrentId) : [...current, keyboardCurrentId])
        setLastSelected(keyboardCurrentId); setSelectionAnchor(keyboardCurrentId)
      }
      if ((event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) && keyboardCurrentId) {
        event.preventDefault()
        const row = explorerBodyRef.current?.querySelector<HTMLElement>(`[data-entry-id="${CSS.escape(keyboardCurrentId)}"]`)
        if (row) {
          const rect = row.getBoundingClientRect()
          setContextMenu({ x: Math.min(rect.left, window.innerWidth - 190), y: Math.min(rect.bottom, window.innerHeight - 250), id: keyboardCurrentId })
        }
      }
      if (event.key === "Enter" && selected.length === 1 && location === "computer") { const targetEntry = sortedVisible.find(item => item.id === selected[0]); if (targetEntry) { event.preventDefault(); activate(targetEntry) } }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") { event.preventDefault(); setSelected(sortedVisible.map(item => item.id)) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") { event.preventDefault(); copySelected(false) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "x") { event.preventDefault(); copySelected(true) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") { event.preventDefault(); pasteItems() }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  })
  const selectedEntries = selected.map(id => entries.find(entry => entry.id === id)).filter((entry): entry is Entry => !!entry)
  const selectedEntry = selected.length === 1 ? selectedEntries[0] || null : null
  function toggleNavSection(section: string) {
    setCollapsedNavSections(current => {
      const next = new Set(current)
      if (next.has(section)) next.delete(section)
      else next.add(section)
      return next
    })
  }
  function renderNavSection(title: string, section: string, content: ReactNode) {
    const expanded = !collapsedNavSections.has(section)
    return <section className={expanded ? "win7-nav-section is-expanded" : "win7-nav-section is-collapsed"} key={section}>
      <h3><button type="button" aria-expanded={expanded} onClick={() => toggleNavSection(section)}><span className="win7-nav-section-chevron">{expanded ? "▾" : "▸"}</span>{title}</button></h3>
      {expanded && <div className="win7-nav-section-content">{content}</div>}
    </section>
  }
  function renderFolderTree(parentId: string | null, depth = 0): ReactNode {
    return entries.filter(entry => entry.kind === "folder" && !entry.deleted && entry.parentId === parentId).map(entry => {
      const children = entries.some(child => child.kind === "folder" && !child.deleted && child.parentId === entry.id)
      const expanded = expandedFolders.has(entry.id)
      return <div key={entry.id}>
        <div className="win7-nav-tree-row">
          <button className="win7-nav-tree-toggle" style={{ marginLeft: depth * 15 }} disabled={!children} aria-label={expanded ? `Collapse ${entry.name}` : `Expand ${entry.name}`} aria-expanded={expanded} onClick={() => setExpandedFolders(current => { const next = new Set(current); if (next.has(entry.id)) next.delete(entry.id); else next.add(entry.id); return next })}>{children ? expanded ? "▾" : "▸" : ""}</button>
          <button className={`win7-nav-item ${folderId === entry.id && location === "computer" ? "is-current" : ""}`} aria-current={folderId === entry.id && location === "computer" ? "page" : undefined} onClick={() => navigate(entry.id)}><EntryIcon entry={entry} size={17} />{entry.name}</button>
        </div>
        {expanded && renderFolderTree(entry.id, depth + 1)}
      </div>
    })
  }
  function renderLibraryFolderOptions(parentId: string | null, depth = 0): ReactNode {
    return entries.filter(entry => entry.kind === "folder" && !entry.deleted && entry.parentId === parentId).map(entry => <div className="win7-library-folder-option" key={entry.id} style={{ paddingLeft: depth * 18 }}><label><input type="checkbox" checked={libraryDraft.includes(entry.id)} onChange={() => toggleLibraryFolder(entry.id)} /><EntryIcon entry={entry} size={18} />{entry.name}</label>{renderLibraryFolderOptions(entry.id, depth + 1)}</div>)
  }
  function folderBytes(id: string): number {
    return entries.filter(entry => entry.parentId === id && !entry.deleted).reduce((sum, entry) => sum + (entry.kind === "folder" ? folderBytes(entry.id) : entry.size), 0)
  }
  function entryLocation(entry: Entry): string {
    const names: string[] = []
    let parent = entries.find(item => item.id === entry.parentId && item.kind === "folder" && !item.deleted)
    while (parent) {
      names.unshift(parent.name)
      parent = entries.find(item => item.id === parent?.parentId && item.kind === "folder" && !item.deleted)
    }
    return names.length ? "Computer \\ " + names.join(" \\ ") : "Computer"
  }
  const goToKnownFolder = (id: string) => {
    const folder = entries.find(entry => entry.id === id && entry.kind === "folder" && !entry.deleted)
    if (folder) navigate(folder.id)
  }
  return <div className="win7-explorer" onClick={() => { if (contextMenu) setContextMenu(null); if (menuOpen) setMenuOpen(null) }} onContextMenu={event => { if (event.target === event.currentTarget) showContextMenu(event, null) }}>
    <div className="win7-explorer-navigation">
      <div className="win7-nav-buttons">
        <button title="Back" disabled={historyIndex <= 0} onClick={goBack}>‹</button>
        <button title="Forward" disabled={historyIndex >= history.length - 1} onClick={goForward}>›</button>
        <button title="Up" disabled={!folderId && location !== "recycle"} onClick={goUp}>↑</button>
      </div>
      <div className="win7-address-bar" aria-label="Address" onDoubleClick={beginAddressEdit}>
        {editingAddress ? <input ref={addressInputRef} className="win7-address-edit" aria-label="Enter folder path" value={addressValue} onChange={event => setAddressValue(event.target.value)} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); commitAddressEdit() } if (event.key === "Escape") { event.preventDefault(); setEditingAddress(false) } }} onBlur={() => setEditingAddress(false)} /> : <>
          <button onClick={() => navigate(null)}><img src={tangoIcon("Computer.svg")} alt="" />Computer</button>
          {libraryFilter ? <span className="win7-address-segment"><b>›</b><button onClick={() => navigate(null)}>Libraries</button><span className="win7-address-segment"><b>›</b><button onClick={() => navigateLibrary(libraryFilter)}>{libraryName(libraryFilter)}</button></span></span> : ancestors.map(item => <span className="win7-address-segment" key={item.id}><b>›</b><button onClick={() => navigate(item.id)}>{item.name}</button></span>)}
          {location === "recycle" && <span className="win7-address-segment"><b>›</b><button onClick={() => navigate(null, "recycle")}>Recycle Bin</button></span>}
        </>}
        <button className="win7-address-refresh" title="Refresh" onClick={() => { setQuery(""); setSelected([]); setNotice("Folder refreshed.") }}>↻</button>
      </div>
      <label className="win7-explorer-search"><input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} placeholder={`Search ${location === "recycle" ? "Recycle Bin" : libraryFilter ? libraryName(libraryFilter) : "Computer"}` } aria-label="Search files and folders" /><span>⌕</span></label>
      <input ref={uploadRef} type="file" multiple hidden onChange={event => uploadFiles(event.target.files)} />
    </div>
    <div className="win7-command-bar">
      <div className="win7-command-menus">
        <div className="win7-menu-wrap"><button onClick={event => { event.stopPropagation(); setMenuOpen(current => current === "File" ? null : "File") }}>Organize ▾</button>{menuOpen === "File" && <div className="win7-menu-popup" onClick={event => event.stopPropagation()}>{[{name:"Cut",run:()=>copySelected(true),disabled:location==="recycle"||!!libraryFilter||!selected.length},{name:"Copy",run:()=>copySelected(false),disabled:location==="recycle"||!selected.length},{name:"Paste",run:pasteItems,disabled:location==="recycle"||!!libraryFilter||!clipboard},{name:"Select all",run:()=>setSelected(visible.map(item=>item.id)),disabled:!visible.length},{name:"New Folder",run:createFolder,disabled:location==="recycle"||!!libraryFilter},{name:"New Text Document",run:createTextFile,disabled:location==="recycle"||!!libraryFilter},{name:"Upload files…",run:()=>uploadRef.current?.click(),disabled:location==="recycle"||!!libraryFilter},{name:"Rename",run:renameSelected,disabled:selected.length!==1||location==="recycle"||!!libraryFilter},{name:"Delete",run:deleteSelected,disabled:!selected.length||location==="recycle"||!!libraryFilter},{name:"Properties",run:()=>selectedEntries.length && setProperties(selectedEntries),disabled:!selectedEntries.length}].map(action=><button key={action.name} disabled={!!action.disabled} onClick={()=>{action.run();setMenuOpen(null)}}>{action.name}</button>)}</div>}</div>
        <button disabled={!libraryFilter} onClick={()=>openLibraryManager()}>Manage library…</button>
        <button disabled title="Sharing with other Windows devices is not available in a browser workspace">Share with ▾</button>
        <button disabled title="Disc burning requires native operating-system access">Burn</button>
        <button disabled={!!libraryFilter} onClick={createFolder}>New folder</button><button disabled={location==="recycle"||!!libraryFilter} onClick={createTextFile}>New text document</button>{location==="recycle" && <button onClick={emptyRecycleBin}>Empty Recycle Bin</button>}
      </div>
      <div className="win7-view-menu">
        <button title="Change view" onClick={event => { event.stopPropagation(); setMenuOpen(current => current === "View" ? null : "View") }}>Change your view ▾</button>
        {menuOpen === "View" && <div className="win7-menu-popup" onClick={event => event.stopPropagation()}>{[{name:"Details",run:()=>setView("details")},{name:"Large icons",run:()=>setView("icons")},{name:"List",run:()=>setView("list")},{name:"Tiles",run:()=>setView("tiles")},{name:"Toggle navigation pane",run:()=>setShowFolders(value=>!value)}].map(action=><button key={action.name} onClick={()=>{action.run();setMenuOpen(null)}}>{action.name}</button>)}</div>}
      </div>
    </div>
    <div className="win7-explorer-workspace">
      {showFolders && <aside className="win7-navigation-pane">
        {renderNavSection("Favorites", "favorites", <>
          <button className={`win7-nav-item ${folderId==="downloads"?"is-current":""}`} aria-current={folderId==="downloads"?"page":undefined} onClick={()=>goToKnownFolder("downloads")}><img src={tangoIcon("Folder.svg")} alt="" />Downloads</button>
          <button className={`win7-nav-item ${folderId==="documents"?"is-current":""}`} aria-current={folderId==="documents"?"page":undefined} onClick={()=>goToKnownFolder("documents")}><img src={tangoIcon("Folder.svg")} alt="" />Documents</button>
          <button className={`win7-nav-item ${folderId==="pictures"?"is-current":""}`} aria-current={folderId==="pictures"?"page":undefined} onClick={()=>goToKnownFolder("pictures")}><img src={tangoIcon("Applications-graphics.svg")} alt="" />Pictures</button>
        </>)}
        {renderNavSection("Libraries", "libraries", <>
          <button className={`win7-nav-item ${libraryFilter==="documents"?"is-current":""}`} aria-current={libraryFilter==="documents"?"page":undefined} onClick={()=>navigateLibrary("documents")}><img src={tangoIcon("Document-properties.svg")} alt="" />{libraryName("documents")}</button>
          <button className={`win7-nav-item ${libraryFilter==="pictures"?"is-current":""}`} aria-current={libraryFilter==="pictures"?"page":undefined} onClick={()=>navigateLibrary("pictures")}><img src={tangoIcon("Applications-graphics.svg")} alt="" />{libraryName("pictures")}</button>
          <button className={`win7-nav-item ${libraryFilter==="music"?"is-current":""}`} aria-current={libraryFilter==="music"?"page":undefined} onClick={()=>navigateLibrary("music")}><img src={tangoIcon("Audio-x-generic.svg")} alt="" />{libraryName("music")}</button>
          <button className={`win7-nav-item ${libraryFilter==="videos"?"is-current":""}`} aria-current={libraryFilter==="videos"?"page":undefined} onClick={()=>navigateLibrary("videos")}><img src={tangoIcon("Video-x-generic.svg")} alt="" />{libraryName("videos")}</button>
        </>)}
        {renderNavSection("Computer", "computer", <>
          <button className={`win7-nav-item ${location==="computer"&&!folderId?"is-current":""}`} aria-current={location==="computer"&&!folderId?"page":undefined} onClick={()=>navigate(null)}><img src={tangoIcon("Computer.svg")} alt="" />Computer</button>
          {renderFolderTree(null)}
        </>)}
        {renderNavSection("Network", "network", <button className="win7-nav-item is-disabled" disabled title="Network discovery is not available in the web workspace"><img src={tangoIcon("Network.svg")} alt="" />Network</button>)}
        <div className="win7-nav-bottom"><button className={`win7-nav-item ${location==="recycle"?"is-current":""}`} aria-current={location==="recycle"?"page":undefined} onClick={()=>navigate(null,"recycle")}><img src={tangoIcon("User-trash.svg")} alt="" />Recycle Bin</button></div>
      </aside>}
      <div ref={explorerBodyRef} className={`win7-explorer-body ${marquee ? "is-marquee-selecting" : ""}`} onMouseDown={beginMarquee} onMouseMove={updateMarquee} onMouseUp={finishMarquee} onMouseLeave={event => { if (marqueeStartRef.current) finishMarquee() }} onClick={event => { if (marqueeMovedRef.current) { marqueeMovedRef.current = false; event.stopPropagation(); return } if (!(event.target as HTMLElement).closest("tr, .win7-file-icons button")) { setSelected([]); setLastSelected(null); setSelectionAnchor(null) } }} onDragOver={event=>{if(event.dataTransfer.types.includes("application/x-win7-entry-ids")){event.preventDefault();event.dataTransfer.dropEffect="move"}else if(event.dataTransfer.types.includes("Files"))event.preventDefault()}} onDrop={event=>{if(libraryFilter){event.preventDefault();return} if(!dropInternalDrag(event,folderId)){event.preventDefault();uploadFiles(event.dataTransfer.files)}}} onContextMenu={event=>{if(event.target===event.currentTarget)showContextMenu(event,null)}}>
        {marquee && <div className="win7-selection-marquee" style={{ left: marquee.left, top: marquee.top, width: marquee.width, height: marquee.height }} aria-hidden="true" />}
        {location === "computer" && !folderId && !query.trim() && <div className="win7-content-heading"><img src={tangoIcon(libraryFilter ? libraryFilter === "pictures" ? "Applications-graphics.svg" : libraryFilter === "music" ? "Audio-x-generic.svg" : libraryFilter === "videos" ? "Video-x-generic.svg" : "Document-properties.svg" : "Computer.svg")} alt="" />{libraryFilter ? `Libraries \\ ${libraryName(libraryFilter)}` : "Computer"}</div>}
        {visible.length===0 ? <div className="win7-explorer-empty"><img src={tangoIcon(location==="recycle"?"User-trash.svg":"Folder.svg")} alt="" /><b>{query?"No matching items":location==="recycle"?"Recycle Bin is empty":libraryFilter?`No files in ${libraryName(libraryFilter)} yet`:"This folder is empty"}</b><small>{query?"Try another search term.":libraryFilter?"Supported files from across your folders appear here.":"Create a folder or upload files to get started."}</small></div>
          : view==="details" ? <table className="win7-file-table"><thead><tr><th>{sortHeader("name", "Name")}</th>{(query.trim() || libraryFilter) && <th>Folder</th>}<th>{sortHeader("modified", "Date modified")}</th><th>{sortHeader("type", "Type")}</th><th>{sortHeader("size", "Size")}</th></tr></thead><tbody>{sortedVisible.map(entry=><tr key={entry.id} data-entry-id={entry.id} draggable={location==="computer"&&!query.trim()&&!libraryFilter} onDragStart={event=>beginInternalDrag(event,entry.id)} onDragOver={event=>{if(entry.kind==="folder"&&location==="computer"&&!query.trim()&&event.dataTransfer.types.includes("application/x-win7-entry-ids")){event.preventDefault();event.dataTransfer.dropEffect="move"}}} onDrop={event=>{if(!libraryFilter&&entry.kind==="folder")dropInternalDrag(event,entry.id)}} className={selected.includes(entry.id)?"is-selected":""} tabIndex={selected.includes(entry.id)?0:-1} aria-selected={selected.includes(entry.id)} onFocus={()=>setLastSelected(entry.id)} onClick={event=>selectEntry(event,entry.id)} onDoubleClick={()=>activate(entry)} onContextMenu={event=>showContextMenu(event,entry.id)}><td><EntryIcon entry={entry} size={20}/>{renamingId === entry.id ? <input ref={renameInputRef} className="win7-inline-rename" aria-label="Rename item" value={renameValue} onChange={event=>setRenameValue(event.target.value)} onBlur={commitRename} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onKeyDown={event=>{event.stopPropagation();if(event.key==="Enter"){event.preventDefault();commitRename()}else if(event.key==="Escape"){event.preventDefault();cancelRename()}}}/> : <span>{entry.name}</span>}</td>{(query.trim() || libraryFilter) && <td>{entryLocation(entry)}</td>}<td>{entry.modified}</td><td>{entry.kind==="folder"?"File folder":fileTypeLabel(entry.name)}</td><td>{entry.kind==="folder"?formatSize(folderBytes(entry.id)):formatSize(entry.size)}</td></tr>)}</tbody></table>
          : <div className={`win7-file-icons ${view === "list" ? "is-list" : view === "tiles" ? "is-tiles" : ""}`}>{sortedVisible.map(entry=><button key={entry.id} data-entry-id={entry.id} draggable={location==="computer"&&!query.trim()&&!libraryFilter} onDragStart={event=>beginInternalDrag(event,entry.id)} onDragOver={event=>{if(entry.kind==="folder"&&location==="computer"&&!query.trim()&&event.dataTransfer.types.includes("application/x-win7-entry-ids")){event.preventDefault();event.dataTransfer.dropEffect="move"}}} onDrop={event=>{if(!libraryFilter&&entry.kind==="folder")dropInternalDrag(event,entry.id)}} className={selected.includes(entry.id)?"is-selected":""} tabIndex={selected.includes(entry.id)?0:-1} aria-selected={selected.includes(entry.id)} onFocus={()=>setLastSelected(entry.id)} onClick={event=>selectEntry(event,entry.id)} onDoubleClick={()=>activate(entry)} onContextMenu={event=>showContextMenu(event,entry.id)}><EntryIcon entry={entry} size={44}/>{renamingId === entry.id ? <input ref={renameInputRef} className="win7-inline-rename" aria-label="Rename item" value={renameValue} onChange={event=>setRenameValue(event.target.value)} onBlur={commitRename} onClick={event=>event.stopPropagation()} onDoubleClick={event=>event.stopPropagation()} onKeyDown={event=>{event.stopPropagation();if(event.key==="Enter"){event.preventDefault();commitRename()}else if(event.key==="Escape"){event.preventDefault();cancelRename()}}}/> : <small>{entry.name}</small>}{(query.trim() || libraryFilter) && <small className="win7-search-location">{entryLocation(entry)}</small>}</button>)}</div>}
      </div>
    </div>
    <div className="win7-explorer-status"><div className="win7-explorer-status-selection"><span>{selectedEntries.length ? `${selectedEntries.length} item(s) selected` : `${visible.length} items`}</span>{selectedEntries.length > 1 && <><span>{selectedEntries.filter(item => item.kind === "folder").length} folders</span><span>{selectedEntries.filter(item => item.kind === "file").length} files</span><span>Total size: {formatSize(selectedEntries.reduce((sum, item) => sum + (item.kind === "folder" ? folderBytes(item.id) : item.size), 0))}</span></>}{selectedEntries.length === 1 && <span>{selectedEntry?.kind === "folder" ? "File folder" : formatSize(selectedEntry?.size || 0)}</span>}</div><span className="win7-explorer-status-notice">{notice}</span></div>
    {createItemKind && <div className="win7-properties-backdrop" onClick={() => setCreateItemKind(null)}><section className="win7-properties win7-create-item-dialog" role="dialog" aria-modal="true" aria-labelledby="win7-create-item-title" onClick={event => event.stopPropagation()}><form onSubmit={commitCreateItem}><header id="win7-create-item-title">{createItemKind === "folder" ? "Create a new folder" : "Create a text document"}<button type="button" aria-label="Close" onClick={() => setCreateItemKind(null)}>×</button></header><p>{createItemKind === "folder" ? "Type a name for the new folder." : "Type a name for the new text document."}</p><label htmlFor="win7-create-item-name">Name</label><input ref={createItemInputRef} id="win7-create-item-name" aria-describedby={createItemError ? "win7-create-item-error" : undefined} value={createItemName} maxLength={120} onChange={event => { setCreateItemName(event.target.value); setCreateItemError("") }} onKeyDown={event => { if (event.key === "Escape") { event.preventDefault(); setCreateItemKind(null) } }} required />{createItemError && <p id="win7-create-item-error" role="alert">{createItemError}</p>}<footer><button type="button" onClick={() => setCreateItemKind(null)}>Cancel</button><button type="submit" disabled={!createItemName.trim()}>Create</button></footer></form></section></div>}
    {libraryManagerOpen && <div className="win7-properties-backdrop" onClick={() => setLibraryManagerOpen(false)}><section className="win7-properties win7-library-manager" role="dialog" aria-modal="true" aria-labelledby="win7-library-manager-title" onClick={event => event.stopPropagation()}><header id="win7-library-manager-title">Manage Library</header><label className="win7-library-name-field">Library name<input value={libraryNameDraft} maxLength={40} onChange={event=>setLibraryNameDraft(event.target.value)} /></label><label className="win7-library-name-field">Library type<select value={libraryManagerKind} onChange={event=>{const kind=event.target.value as LibraryKind;setLibraryManagerKind(kind);setLibraryNameDraft(libraryName(kind));setLibraryDraft(libraryFolders[kind] || entries.filter(item=>item.kind==="folder"&&!item.deleted&&item.parentId===null).map(item=>item.id))}}><option value="documents">Documents</option><option value="pictures">Pictures</option><option value="music">Music</option><option value="videos">Videos</option></select></label><p>Choose the folders Windows should include. Files inside selected folders and their subfolders will appear here; the original files are not moved.</p><div className="win7-library-folder-list">{renderLibraryFolderOptions(null)}</div><footer><button type="button" onClick={() => setLibraryManagerOpen(false)}>Cancel</button><button type="button" onClick={saveLibraryFolders}>Save</button></footer></section></div>}
    {contextMenu && <div className="win7-context-menu" style={{left:contextMenu.x,top:contextMenu.y}} onClick={event=>event.stopPropagation()}>
      {contextMenu.id ? <><button onClick={()=>{const entry=entries.find(item=>item.id===contextMenu.id);if(entry)activate(entry);setContextMenu(null)}}>Open</button>{(() => { const entry = entries.find(item => item.id === contextMenu.id); if (!entry || entry.kind !== "file") return null; const app = fileTypeMeta(entry.name).app; if (app === "audio" || app === "video") return <button onClick={() => { openDocument(entry); setNotice("Opening " + entry.name + " in the media player."); setContextMenu(null) }}>▶ Play</button>; if (app === "image" || app === "pdf") return <button onClick={() => { openDocument(entry); setNotice("Previewing " + entry.name + "."); setContextMenu(null) }}>Preview</button>; return null })()}
        <button disabled={location==="recycle"} onClick={()=>{copySelected(false);setContextMenu(null)}}>Copy</button><button disabled={location==="recycle"||!!libraryFilter} onClick={()=>{copySelected(true);setContextMenu(null)}}>Cut</button>
        <button disabled={location==="recycle"||!!libraryFilter} onClick={()=>{renameSelected();setContextMenu(null)}}>Rename</button>
        {location==="recycle"?<><button onClick={()=>{restoreSelected();setContextMenu(null)}}>Restore</button><button onClick={()=>{permanentlyDelete();setContextMenu(null)}}>Delete Permanently</button></>:<><button onClick={()=>{deleteSelected();setContextMenu(null)}}>Delete</button><button onClick={()=>{sendToDesktop();setContextMenu(null)}}>Send to Desktop</button></>}
        {entries.find(item=>item.id===contextMenu.id)?.kind==="folder" && location!=="recycle" && <button onClick={()=>{const id=contextMenu.id;setContextMenu(null);openLibraryManager(null,id || undefined)}}>Include in library…</button>}<button onClick={()=>{const entry=entries.find(item=>item.id===contextMenu.id);setProperties(entry ? [entry] : null);setContextMenu(null)}}>Properties</button></>
        : <><button onClick={()=>{setQuery("");setSelected([]);setNotice("Folder refreshed.");setContextMenu(null)}}>Refresh</button><button disabled={location==="recycle"||!!libraryFilter} onClick={()=>{createFolder();setContextMenu(null)}}>New Folder</button><button disabled={location==="recycle"||!!libraryFilter} onClick={()=>{createTextFile();setContextMenu(null)}}>New Text Document</button><button disabled={!clipboard||location==="recycle"||!!libraryFilter} onClick={()=>{pasteItems();setContextMenu(null)}}>Paste</button><button onClick={()=>{setView("details");setContextMenu(null)}}>View: Details</button><button onClick={()=>{setView("icons");setContextMenu(null)}}>View: Large icons</button><button onClick={()=>{setView("list");setContextMenu(null)}}>View: List</button><button onClick={()=>{setView("tiles");setContextMenu(null)}}>View: Tiles</button><button onClick={()=>{setSortBy("name");setSortDirection("asc");setContextMenu(null)}}>Sort by: Name</button><button onClick={()=>{setSortBy("type");setSortDirection("asc");setContextMenu(null)}}>Sort by: Type</button><button onClick={()=>{setSortBy("modified");setSortDirection("desc");setContextMenu(null)}}>Sort by: Date modified</button><button onClick={()=>{setSortBy("size");setSortDirection("desc");setContextMenu(null)}}>Sort by: Size</button>{location==="recycle" && <button onClick={()=>{emptyRecycleBin();setContextMenu(null)}}>Empty Recycle Bin</button>}</>}
    </div>}
    {properties && <div className="win7-properties-backdrop" onClick={()=>setProperties(null)}><section className="win7-properties" onClick={event=>event.stopPropagation()}>
      {properties.length === 1 ? (() => {
        const item = properties[0]
        const extension = item.kind === "file" && item.name.includes(".") ? item.name.split(".").pop()?.toUpperCase() : ""
        const size = item.kind === "folder" ? folderBytes(item.id) : item.size
        const descendants = item.kind === "folder" ? entries.filter(entry => !entry.deleted && isDescendant(entry.id, item.id)) : []
        const files = descendants.filter(entry => entry.kind === "file").length
        const folders = descendants.filter(entry => entry.kind === "folder").length
        return <>
          <header><EntryIcon entry={item} size={28}/>{item.name} — Properties</header>
          <div className="win7-properties-section"><b>General</b>
            <div><b>Name:</b><span>{item.name}</span></div>
            <div><b>Type:</b><span>{item.kind === "folder" ? "File folder" : extension ? `${extension} File` : "File"}</span></div>
            <div><b>Location:</b><span>{entryLocation(item)}</span></div>
            <div><b>Size:</b><span>{formatSize(size)} ({size.toLocaleString("en-US")} bytes)</span></div>
            {item.kind === "folder" && <div><b>Contains:</b><span>{files} files, {folders} folders</span></div>}
            <div><b>Date modified:</b><span>{item.modified}</span></div>
          </div>
        </>
      })() : (() => {
        const totalSize = properties.reduce((sum, item) => sum + (item.kind === "folder" ? folderBytes(item.id) : item.size), 0)
        const fileCount = properties.filter(item => item.kind === "file").length
        const folderCount = properties.filter(item => item.kind === "folder").length
        const locations = [...new Set(properties.map(entryLocation))]
        return <>
          <header><EntryIcon entry={properties[0]} size={28}/>{properties.length} items — Properties</header>
          <div className="win7-properties-section"><b>General</b>
            <div><b>Items:</b><span>{properties.length}</span></div>
            <div><b>Files:</b><span>{fileCount}</span></div>
            <div><b>Folders:</b><span>{folderCount}</span></div>
            <div><b>Total size:</b><span>{formatSize(totalSize)} ({totalSize.toLocaleString("en-US")} bytes)</span></div>
            <div><b>Location:</b><span>{locations.length === 1 ? locations[0] : "Multiple locations"}</span></div>
          </div>
        </>
      })()}
      <p>Changes to text files and uploaded file data are saved in this browser. Browser storage is local to this device.</p><button onClick={()=>setProperties(null)}>OK</button>
    </section></div>}
  </div>
}

