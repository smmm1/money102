type ZipEntry = { name: string; method: number; compressedSize: number; uncompressedSize: number; localOffset: number }

async function readZip(file: Blob): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  let eocd = -1
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break }
  }
  if (eocd < 0) throw new Error("This Office file is not a valid ZIP package.")
  const count = view.getUint16(eocd + 10, true)
  const directoryOffset = view.getUint32(eocd + 16, true)
  if (count > 10000 || directoryOffset >= bytes.length) throw new Error("This Office file is too large or has an invalid package directory.")
  const decoder = new TextDecoder()
  const entries: ZipEntry[] = []
  let cursor = directoryOffset
  for (let i = 0; i < count; i++) {
    if (view.getUint32(cursor, true) !== 0x02014b50) throw new Error("The Office package directory is damaged.")
    const method = view.getUint16(cursor + 10, true)
    const compressedSize = view.getUint32(cursor + 20, true)
    const uncompressedSize = view.getUint32(cursor + 24, true)
    const nameLength = view.getUint16(cursor + 28, true)
    const extraLength = view.getUint16(cursor + 30, true)
    const commentLength = view.getUint16(cursor + 32, true)
    const localOffset = view.getUint32(cursor + 42, true)
    const name = decoder.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength))
    entries.push({ name, method, compressedSize, uncompressedSize, localOffset })
    cursor += 46 + nameLength + extraLength + commentLength
  }
  const result = new Map<string, Uint8Array>()
  let totalExpanded = 0
  for (const entry of entries) {
    if (entry.name.endsWith("/")) continue
    const offset = entry.localOffset
    if (view.getUint32(offset, true) !== 0x04034b50) continue
    const nameLength = view.getUint16(offset + 26, true)
    const extraLength = view.getUint16(offset + 28, true)
    const start = offset + 30 + nameLength + extraLength
    if (start + entry.compressedSize > bytes.length || entry.uncompressedSize > 100 * 1024 * 1024) throw new Error("An Office document part is too large or truncated.")
    const compressed = bytes.slice(start, start + entry.compressedSize)
    let data: Uint8Array
    if (entry.method === 0) data = compressed
    else if (entry.method === 8) {
      if (typeof DecompressionStream === "undefined") throw new Error("This browser cannot decompress Office documents. Please use a recent version of Chrome, Edge, or Firefox.")
      const stream = new Blob([compressed]).stream().pipeThrough(new DecompressionStream("deflate-raw" as CompressionFormat))
      data = new Uint8Array(await new Response(stream).arrayBuffer())
    } else continue
    totalExpanded += data.byteLength
    if (totalExpanded > 200 * 1024 * 1024) throw new Error("This Office document expands beyond the 200 MB preview safety limit.")
    result.set(entry.name, data)
  }
  return result
}

function xmlDoc(files: Map<string, Uint8Array>, path: string): Document {
  const bytes = files.get(path)
  if (!bytes) throw new Error("The Office document is missing " + path + ".")
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(bytes), "application/xml")
  if (doc.querySelector("parsererror")) throw new Error("The Office document contains invalid XML.")
  return doc
}
function descendants(node: Document | Element, name: string): Element[] {
  return Array.from(node.getElementsByTagNameNS("*", name))
}
function textOf(node: Document | Element, name: string): string {
  return descendants(node, name).map(item => item.textContent || "").join("")
}
function relationshipTarget(path: string, target: string): string {
  if (target.startsWith("/")) return target.slice(1)
  const base = path.slice(0, path.lastIndexOf("/") + 1)
  const parts = (base + target).split("/")
  const normalized: string[] = []
  for (const part of parts) { if (part === "..") normalized.pop(); else if (part && part !== ".") normalized.push(part) }
  return normalized.join("/")
}

export type OfficePreview =
  | { kind: "text"; title: string; text: string }
  | { kind: "sheets"; title: string; sheets: { name: string; rows: string[][] }[] }

export async function parseOfficePreview(file: File, ext: string): Promise<OfficePreview> {
  const files = await readZip(file)
  if (ext === "docx") {
    const doc = xmlDoc(files, "word/document.xml")
    const blocks: string[] = []
    for (const child of Array.from(doc.getElementsByTagNameNS("*", "body")[0]?.children || [])) {
      if (child.localName === "p") {
        const value = descendants(child, "t").map(t => t.textContent || "").join("")
        if (value) blocks.push(value)
      } else if (child.localName === "tbl") {
        for (const row of descendants(child, "tr")) {
          const cells = descendants(row, "tc").map(cell => descendants(cell, "t").map(t => t.textContent || "").join(""))
          blocks.push(cells.join("  |  "))
        }
      }
    }
    return { kind: "text", title: file.name, text: blocks.join("\n\n") || "This Word document contains no readable text." }
  }
  if (ext === "xlsx") {
    const workbook = xmlDoc(files, "xl/workbook.xml")
    const rels = xmlDoc(files, "xl/_rels/workbook.xml.rels")
    const relTargets = new Map(descendants(rels, "Relationship").map(rel => [rel.getAttribute("Id") || "", relationshipTarget("xl/workbook.xml", rel.getAttribute("Target") || "")]))
    const shared = files.has("xl/sharedStrings.xml") ? descendants(xmlDoc(files, "xl/sharedStrings.xml"), "si").map(si => descendants(si, "t").map(t => t.textContent || "").join("")) : []
    const sheets = descendants(workbook, "sheet").map((sheet, index) => {
      const id = sheet.getAttribute("id") || sheet.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || ""
      const path = relTargets.get(id)
      if (!path || !files.has(path)) return { name: sheet.getAttribute("name") || "Sheet " + (index + 1), rows: [] as string[][] }
      const sheetDoc = xmlDoc(files, path)
      const rows = descendants(sheetDoc, "row").map(row => {
        const cells = descendants(row, "c")
        const values: string[] = []
        for (const cell of cells) {
          const address = cell.getAttribute("r") || ""
          const letters = address.match(/^[A-Z]+/)?.[0] || ""
          let column = 0
          for (const letter of letters) column = column * 26 + letter.charCodeAt(0) - 64
          const index = Math.max(0, Math.min(16383, column - 1))
          const type = cell.getAttribute("t")
          const value = textOf(cell, "v")
          const display = type === "s" ? (shared[Number(value)] ?? "")
            : type === "inlineStr" ? textOf(cell, "t")
            : type === "b" ? (value === "1" ? "TRUE" : "FALSE")
            : value
          values[index] = display
        }
        return values.map(value => value ?? "")
      })
      return { name: sheet.getAttribute("name") || "Sheet " + (index + 1), rows }
    })
    return { kind: "sheets", title: file.name, sheets }
  }

  if (ext === "odt") {
    const content = xmlDoc(files, "content.xml")
    const body = descendants(content, "text").find(node => node.localName === "text")
    if (!body) throw new Error("This OpenDocument text file has no readable document body.")
    const blocks: string[] = []
    const readParagraph = (node: Element) => (node.textContent || "").replace(/\\u00a0/g, " ").trim()
    for (const child of Array.from(body.children)) {
      if (child.localName === "p" || child.localName === "h") {
        const value = readParagraph(child)
        if (value) blocks.push(value)
      } else if (child.localName === "table") {
        for (const row of descendants(child, "table-row")) {
          const cells = Array.from(row.children).filter(cell => cell.localName === "table-cell" || cell.localName === "covered-table-cell")
          const values = cells.map(cell => descendants(cell, "p").map(readParagraph).filter(Boolean).join(" "))
          blocks.push(values.join("  |  "))
        }
      }
    }
    return { kind: "text", title: file.name, text: blocks.join("\\n\\n") || "This OpenDocument text file contains no readable text." }
  }
  if (ext === "ods") {
    const content = xmlDoc(files, "content.xml")
    const tables = descendants(content, "table").filter(node => node.localName === "table")
    const sheets = tables.map((table, sheetIndex) => {
      const rows: string[][] = []
      for (const row of Array.from(table.children).filter(node => node.localName === "table-row")) {
        if (rows.length >= 10000) break
        const values: string[] = []
        for (const cell of Array.from(row.children).filter(node => node.localName === "table-cell" || node.localName === "covered-table-cell")) {
          const value = descendants(cell, "p").map(paragraph => paragraph.textContent || "").join("\\n")
          const repeated = Math.max(1, Math.min(1000, Number(cell.getAttribute("table:number-columns-repeated") || "1") || 1))
          for (let i = 0; i < repeated && values.length < 16384; i++) values.push(value)
        }
        const repeatedRows = Math.max(1, Math.min(1000, Number(row.getAttribute("table:number-rows-repeated") || "1") || 1))
        for (let i = 0; i < repeatedRows && rows.length < 10000; i++) rows.push([...values])
      }
      return { name: table.getAttribute("table:name") || "Sheet " + (sheetIndex + 1), rows }
    })
    return { kind: "sheets", title: file.name, sheets }
  }
  if (ext === "pptx") {
    const presentation = xmlDoc(files, "ppt/presentation.xml")
    const rels = xmlDoc(files, "ppt/_rels/presentation.xml.rels")
    const targets = new Map(descendants(rels, "Relationship").map(rel => [rel.getAttribute("Id") || "", relationshipTarget("ppt/presentation.xml", rel.getAttribute("Target") || "")]))
    const slideIds = descendants(presentation, "sldId")
    const slides = slideIds.map((slide, index) => {
      const id = slide.getAttribute("id") || slide.getAttributeNS("http://schemas.openxmlformats.org/officeDocument/2006/relationships", "id") || ""
      const path = targets.get(id)
      if (!path || !files.has(path)) return "Slide " + (index + 1) + "\n[Slide content unavailable]"
      const slideDoc = xmlDoc(files, path)
      const chunks = descendants(slideDoc, "sp").map(shape => {
        const title = descendants(shape, "ph").some(ph => ph.getAttribute("type") === "title" || ph.getAttribute("type") === "ctrTitle")
        const value = descendants(shape, "t").map(t => t.textContent || "").join("")
        return value ? (title ? "# " : "") + value : ""
      }).filter(Boolean)
      return "Slide " + (index + 1) + "\n" + chunks.join("\n")
    })
    return { kind: "text", title: file.name, text: slides.join("\n\n────────────\n\n") || "This presentation contains no readable slides." }
  }
  throw new Error("Unsupported Office format.")
}
