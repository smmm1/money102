import { OfficeParser } from "officeparser"

export type OfficePreview = {
  kind: "html"
  title: string
  html: string
  text: string
}

const OFFICE_EXTENSIONS = new Set([
  "docx", "docm", "dotx", "dotm",
  "xlsx", "xlsm", "xltx", "xltm",
  "pptx", "pptm", "potx", "potm", "ppsx", "ppsm",
  "odt", "ott", "ods", "ots", "odp", "otp", "odg", "otg",
  "rtf",
])

export function isOfficePreviewSupported(ext: string): boolean {
  return OFFICE_EXTENSIONS.has(ext.toLowerCase())
}

export async function parseOfficePreview(file: File, ext: string): Promise<OfficePreview> {
  const normalizedExt = ext.toLowerCase()
  if (!isOfficePreviewSupported(normalizedExt)) {
    throw new Error("This Office format is not supported for in-browser preview. Download the original file to open it in an Office application.")
  }

  const bytes = new Uint8Array(await file.arrayBuffer())
  const fileType = normalizedExt === "docm" || normalizedExt === "dotx" || normalizedExt === "dotm" ? "docx"
    : normalizedExt === "xlsm" || normalizedExt === "xltx" || normalizedExt === "xltm" ? "xlsx"
    : normalizedExt === "pptm" || normalizedExt === "potx" || normalizedExt === "potm" || normalizedExt === "ppsx" || normalizedExt === "ppsm" ? "pptx"
    : normalizedExt === "ott" ? "odt"
    : normalizedExt === "ots" ? "ods"
    : normalizedExt === "otp" ? "odp"
    : normalizedExt === "otg" ? "odg"
    : normalizedExt
  const ast = await OfficeParser.parseOffice(bytes, { fileType: fileType as never })
  const [htmlResult, textResult] = await Promise.all([
    ast.to("html"),
    ast.to("text"),
  ])
  const html = typeof htmlResult.value === "string" ? htmlResult.value : ""
  const text = typeof textResult.value === "string" ? textResult.value : ""
  if (!html.trim() && !text.trim()) {
    throw new Error("No readable content was found in this Office document. It may be empty, encrypted, damaged, or contain unsupported embedded content.")
  }
  return { kind: "html", title: file.name, html, text }
}
