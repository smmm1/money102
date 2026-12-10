import ExcelJS from "exceljs-hardened";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import heicWasmUrl from "@keeratita/heic-converter/wasm?url";
import DOMPurify from "dompurify";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type ExportFormat = { extension: string; label: string; description: string };
export type ConversionResult = { blob: Blob; filename: string; printHtml?: never } | { printHtml: string; filename: string; blob?: never };

const imageExtensions = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "svg", "heic", "heif"]);
const textExtensions = new Set(["txt", "md", "json", "log", "yaml", "yml", "ini", "conf", "sql", "env"]);

export function getExportOptions(filename: string): ExportFormat[] {
  const ext = extensionOf(filename);
  const options: ExportFormat[] = [{ extension: "original", label: "ต้นฉบับ", description: "ดาวน์โหลดรูปแบบเดิม" }];
  const add = (...formats: ExportFormat[]) => options.push(...formats);
  const imageFormats = [
    { extension: "png", label: "PNG", description: "ภาพคุณภาพสูง" },
    { extension: "jpg", label: "JPG", description: "ภาพขนาดเล็ก แชร์ง่าย" },
    { extension: "webp", label: "WEBP", description: "ภาพบีบอัดประสิทธิภาพสูง" },
    { extension: "pdf", label: "PDF", description: "รวมภาพเป็นเอกสาร PDF" },
  ];
  if (imageExtensions.has(ext)) {
    add(...imageFormats.filter((format) => format.extension !== ext && !(ext === "jpeg" && format.extension === "jpg")));
    return options;
  }
  if (ext === "pdf") {
    add(
      { extension: "png", label: "PNG", description: "ส่งออกหน้าแรกเป็นรูปภาพ" },
      { extension: "jpg", label: "JPG", description: "ส่งออกหน้าแรกเป็นรูปภาพ" },
      { extension: "docx", label: "DOCX", description: "ดึงข้อความ PDF เป็น Word" },
      { extension: "txt", label: "TXT", description: "ดึงข้อความทุกหน้า" },
    );
    return options;
  }
  if (["xlsx", "xlsm"].includes(ext)) {
    add(
      { extension: "csv", label: "CSV", description: "ส่งออกชีตแรกเป็นข้อมูลตาราง" },
      { extension: "pdf", label: "PDF", description: "พิมพ์หรือบันทึกชีตเป็น PDF" },
    );
    return options;
  }
  if (["csv", "tsv"].includes(ext)) {
    add(
      { extension: "xlsx", label: "XLSX", description: "แปลงข้อมูลเป็น Excel" },
      { extension: "pdf", label: "PDF", description: "พิมพ์หรือบันทึกตารางเป็น PDF" },
    );
    return options;
  }
  if (ext === "docx") {
    add(
      { extension: "txt", label: "TXT", description: "ดึงข้อความจากเอกสาร" },
      { extension: "pdf", label: "PDF", description: "พิมพ์หรือบันทึกเอกสารเป็น PDF" },
    );
    return options;
  }
  if (textExtensions.has(ext)) {
    add({ extension: "pdf", label: "PDF", description: "พิมพ์หรือบันทึกข้อความเป็น PDF" });
    if (ext !== "txt") add({ extension: "txt", label: "TXT", description: "ดาวน์โหลดเป็นข้อความธรรมดา" });
    return options;
  }
  return options;
}

export async function convertDocument(blob: Blob, filename: string, targetExtension: string): Promise<ConversionResult> {
  const sourceExtension = extensionOf(filename);
  const target = targetExtension.toLowerCase();
  if (!target || target === "original" || target === sourceExtension || (sourceExtension === "jpeg" && target === "jpg")) {
    return { blob, filename };
  }

  if (imageExtensions.has(sourceExtension) && ["png", "jpg", "webp"].includes(target)) {
    const bitmap = await createImageBitmap(await decodeImage(blob, sourceExtension));
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("สร้างพื้นที่แปลงภาพไม่สำเร็จ");
      if (target === "jpg") { context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height); }
      context.drawImage(bitmap, 0, 0);
      const mime = target === "jpg" ? "image/jpeg" : target === "png" ? "image/png" : "image/webp";
      const converted = await canvasToBlob(canvas, mime, target === "jpg" || target === "webp" ? 0.9 : undefined);
      return { blob: converted, filename: replaceExtension(filename, target) };
    } finally { bitmap.close(); }
  }

  if (imageExtensions.has(sourceExtension) && target === "pdf") {
    const bitmap = await createImageBitmap(await decodeImage(blob, sourceExtension));
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width; canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("สร้างพื้นที่แปลงภาพไม่สำเร็จ");
      context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height);
      context.drawImage(bitmap, 0, 0);
      const jpeg = await canvasToBlob(canvas, "image/jpeg", 0.94);
      return { blob: makeImagePdf(new Uint8Array(await jpeg.arrayBuffer()), canvas.width, canvas.height), filename: replaceExtension(filename, "pdf") };
    } finally { bitmap.close(); }
  }

  if (sourceExtension === "pdf" && ["png", "jpg"].includes(target)) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    try {
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("สร้างภาพจาก PDF ไม่สำเร็จ");
      if (target === "jpg") { context.fillStyle = "#ffffff"; context.fillRect(0, 0, canvas.width, canvas.height); }
      await page.render({ canvasContext: context, viewport }).promise;
      const converted = await canvasToBlob(canvas, target === "jpg" ? "image/jpeg" : "image/png", target === "jpg" ? 0.92 : undefined);
      page.cleanup();
      return { blob: converted, filename: replaceExtension(filename, target) };
    } finally { await pdf.destroy(); }
  }

  if (sourceExtension === "pdf" && ["txt", "docx"].includes(target)) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    const pages: string[] = [];
    try {
      for (let pageNo = 1; pageNo <= pdf.numPages; pageNo += 1) {
        const page = await pdf.getPage(pageNo);
        const text = await page.getTextContent();
        pages.push(text.items.map((item) => "str" in item ? item.str : "").join(" "));
        page.cleanup();
      }
    } finally { await pdf.destroy(); }
    const extracted = pages.join("\n\n");
    if (target === "txt") return { blob: new Blob([extracted], { type: "text/plain;charset=utf-8" }), filename: replaceExtension(filename, "txt") };
    return { blob: createDocxBlob(extracted), filename: replaceExtension(filename, "docx") };
  }

  if (["xlsx", "xlsm"].includes(sourceExtension) && target === "csv") {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("ไม่พบชีตในไฟล์ Excel");
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      rows.push(Array.from({ length: sheet.columnCount }, (_, index) => csvEscape(formatCell(row.getCell(index + 1)))).join(","));
    });
    return { blob: new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename: replaceExtension(filename, "csv") };
  }

  if (["xlsx", "xlsm"].includes(sourceExtension) && target === "pdf") {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("ไม่พบชีตในไฟล์ Excel");
    const rows: string[][] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      if (rows.length < 500) rows.push(Array.from({ length: Math.min(sheet.columnCount, 30) }, (_, index) => formatCell(row.getCell(index + 1))));
    });
    return { printHtml: tablePrintHtml(sheet.name, rows), filename: replaceExtension(filename, "pdf") };
  }

  if (["csv", "tsv"].includes(sourceExtension) && target === "xlsx") {
    const raw = (await blob.text()).replace(/^\uFEFF/, "");
    const rows = parseDelimited(raw, sourceExtension === "tsv" ? "\t" : detectDelimiter(raw));
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("ข้อมูล");
    rows.forEach((row) => sheet.addRow(row));
    const output = await workbook.xlsx.writeBuffer();
    return { blob: new Blob([output as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename: replaceExtension(filename, "xlsx") };
  }

  if (["csv", "tsv"].includes(sourceExtension) && target === "pdf") {
    const raw = (await blob.text()).replace(/^\uFEFF/, "");
    return { printHtml: tablePrintHtml(filename, parseDelimited(raw, sourceExtension === "tsv" ? "\t" : detectDelimiter(raw)).slice(0, 500)), filename: replaceExtension(filename, "pdf") };
  }

  if (sourceExtension === "docx" && target === "txt") {
    const { default: mammoth } = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() });
    return { blob: new Blob([result.value], { type: "text/plain;charset=utf-8" }), filename: replaceExtension(filename, "txt") };
  }

  if (sourceExtension === "docx" && target === "pdf") {
    const { default: mammoth } = await import("mammoth");
    const result = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
    const safeHtml = DOMPurify.sanitize(result.value);
    return { printHtml: documentPrintHtml(filename, safeHtml), filename: replaceExtension(filename, "pdf") };
  }

  if (textExtensions.has(sourceExtension) && target === "txt") {
    return { blob: new Blob([await blob.text()], { type: "text/plain;charset=utf-8" }), filename: replaceExtension(filename, "txt") };
  }
  if (textExtensions.has(sourceExtension) && target === "pdf") {
    return { printHtml: documentPrintHtml(filename, escapeHtml(await blob.text()).replace(/\r?\n/g, "<br>")), filename: replaceExtension(filename, "pdf") };
  }
  throw new Error("รูปแบบการแปลงนี้ยังไม่รองรับ");
}

export function printDocumentAsPdf(html: string): void {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.title = "หน้าสำหรับบันทึก PDF";
  frame.style.cssText = "position:fixed;width:100vw;height:100vh;left:0;top:0;border:0;opacity:0.01;z-index:-1;pointer-events:none";
  const cleanup = () => window.setTimeout(() => frame.remove(), 1000);
  frame.onload = () => window.setTimeout(() => { frame.contentWindow?.focus(); frame.contentWindow?.print(); }, 350);
  document.body.appendChild(frame);
  const frameDocument = frame.contentDocument;
  if (!frameDocument) { frame.remove(); throw new Error("เปิดหน้าสำหรับบันทึก PDF ไม่สำเร็จ"); }
  frame.contentWindow?.addEventListener("afterprint", cleanup, { once: true });
  frameDocument.open(); frameDocument.write(html); frameDocument.close();
  window.setTimeout(cleanup, 120000);
}

function documentPrintHtml(title: string, body: string): string {
  return `<!doctype html><html lang="th"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>@page{size:A4;margin:18mm}body{font:14px/1.65 Arial,sans-serif;color:#222}h1,h2,h3{break-after:avoid}table{border-collapse:collapse;width:100%;font-size:11px}td,th{border:1px solid #bbb;padding:5px;text-align:left}img{max-width:100%;height:auto}pre{white-space:pre-wrap;overflow-wrap:anywhere}</style></head><body><h2>${escapeHtml(title)}</h2>${body}</body></html>`;
}

function tablePrintHtml(title: string, rows: string[][]): string {
  const table = rows.map((row, index) => `<tr>${row.map((cell) => index === 0 ? `<th>${escapeHtml(cell)}</th>` : `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("");
  return documentPrintHtml(title, `<table><tbody>${table}</tbody></table><p>แสดงสูงสุด 500 แถวและ 30 คอลัมน์</p>`);
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] || char);
}

function extensionOf(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index < 0 ? "" : filename.slice(index + 1).toLowerCase();
}
function replaceExtension(filename: string, extension: string): string {
  const index = filename.lastIndexOf(".");
  return `${index > 0 ? filename.slice(0, index) : filename}.${extension}`;
}
function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("แปลงไฟล์ไม่สำเร็จ")), type, quality));
}
async function decodeImage(source: Blob, extension: string): Promise<Blob> {
  if (extension !== "heic" && extension !== "heif") return source;
  try { const bitmap = await createImageBitmap(source); bitmap.close(); return source; }
  catch {
    const [{ convertHeic, LibheifDecoder }, wasmResponse] = await Promise.all([import("@keeratita/heic-converter"), fetch(heicWasmUrl)]);
    if (!wasmResponse.ok) throw new Error("โหลดตัวแปลง HEIC ไม่สำเร็จ");
    const decoder = new LibheifDecoder({ wasmBinary: await wasmResponse.arrayBuffer() });
    return convertHeic(source, { to: "jpeg", quality: 0.95, decoder });
  }
}
function formatCell(cell: { value: unknown; text: string }): string {
  if (cell.value == null) return "";
  if (cell.text !== "") return cell.text;
  const value = cell.value;
  if (typeof value !== "object") return String(value);
  if ("text" in value && typeof value.text === "string") return value.text;
  if ("result" in value && value.result != null) return String(value.result);
  if ("formula" in value && typeof value.formula === "string") return "=" + value.formula;
  return String(value);
}
function csvEscape(value: string): string { return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value; }
function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  return (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? "\t" : ",";
}
function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let value = ""; let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') { if (quoted && text[index + 1] === '"') { value += '"'; index += 1; } else quoted = !quoted; }
    else if (char === delimiter && !quoted) { row.push(value); value = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) { if (char === "\r" && text[index + 1] === "\n") index += 1; row.push(value); rows.push(row); row = []; value = ""; }
    else value += char;
  }
  if (value.length || row.length) { row.push(value); rows.push(row); }
  return rows;
}

function makeImagePdf(jpeg: Uint8Array, imageWidth: number, imageHeight: number): Blob {
  const pageWidth = 612, pageHeight = 792, scale = Math.min(pageWidth / imageWidth, pageHeight / imageHeight);
  const drawWidth = imageWidth * scale, drawHeight = imageHeight * scale;
  const x = (pageWidth - drawWidth) / 2, y = (pageHeight - drawHeight) / 2;
  const encoder = new TextEncoder();
  const objects: Uint8Array[] = [];
  const add = (value: string | Uint8Array) => objects.push(typeof value === "string" ? encoder.encode(value) : value);
  add("<< /Type /Catalog /Pages 2 0 R >>");
  add("<< /Type /Pages /Kids [3 0 R] /Count 1 >>");
  add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>");
  add(concatBytes([encoder.encode(`<< /Type /XObject /Subtype /Image /Width ${imageWidth} /Height ${imageHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`), jpeg, encoder.encode("\nendstream")]));
  const stream = encoder.encode(`q ${drawWidth.toFixed(2)} 0 0 ${drawHeight.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm /Im0 Do Q`);
  add(concatBytes([encoder.encode(`<< /Length ${stream.length} >>\nstream\n`), stream, encoder.encode("\nendstream")]));
  const parts: Uint8Array[] = [encoder.encode("%PDF-1.4\n%âãÏÓ\n")];
  const offsets = [0]; let offset = parts[0].length;
  objects.forEach((object, index) => {
    offsets.push(offset);
    const prefix = encoder.encode(`${index + 1} 0 obj\n`), suffix = encoder.encode("\nendobj\n");
    parts.push(prefix, object, suffix); offset += prefix.length + object.length + suffix.length;
  });
  const xrefOffset = offset;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i < offsets.length; i += 1) xref += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  parts.push(encoder.encode(xref + `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF`));
  const pdfBytes = concatBytes(parts);
  return new Blob([pdfBytes.buffer.slice(pdfBytes.byteOffset, pdfBytes.byteOffset + pdfBytes.byteLength) as ArrayBuffer], { type: "application/pdf" });
}
function concatBytes(parts: Uint8Array[]): Uint8Array {
  const output = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let offset = 0; for (const part of parts) { output.set(part, offset); offset += part.length; }
  return output;
}

function createDocxBlob(text: string): Blob {
  const paragraphs = text.split(/\r?\n/).map((line) => `<w:p><w:r><w:t xml:space="preserve">${escapeXml(line)}</w:t></w:r></w:p>`).join("");
  const files: Record<string, string> = {
    "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>',
    "_rels/.rels": '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>',
    "word/document.xml": `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${paragraphs}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440"/></w:sectPr></w:body></w:document>`,
  };
  const archive = zipStored(files);
  return new Blob([archive.buffer.slice(archive.byteOffset, archive.byteOffset + archive.byteLength) as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
}
function escapeXml(value: string): string { return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char] || char); }
function crc32(data: Uint8Array): number {
  let crc = -1;
  for (const byte of data) { crc ^= byte; for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0); }
  return (crc ^ -1) >>> 0;
}
function zipStored(files: Record<string, string>): Uint8Array {
  const encoder = new TextEncoder(); const local: Uint8Array[] = []; const central: Uint8Array[] = []; let offset = 0;
  const put16 = (view: DataView, at: number, value: number) => view.setUint16(at, value, true);
  const put32 = (view: DataView, at: number, value: number) => view.setUint32(at, value >>> 0, true);
  for (const [name, content] of Object.entries(files)) {
    const nameBytes = encoder.encode(name), data = encoder.encode(content), crc = crc32(data);
    const header = new Uint8Array(30 + nameBytes.length), h = new DataView(header.buffer);
    put32(h,0,0x04034b50); put16(h,4,20); put16(h,6,0x0800); put16(h,8,0); put32(h,14,crc); put32(h,18,data.length); put32(h,22,data.length); put16(h,26,nameBytes.length); header.set(nameBytes,30);
    local.push(header,data);
    const entry = new Uint8Array(46 + nameBytes.length), e = new DataView(entry.buffer);
    put32(e,0,0x02014b50); put16(e,4,20); put16(e,6,20); put16(e,8,0x0800); put16(e,10,0); put32(e,16,crc); put32(e,20,data.length); put32(e,24,data.length); put16(e,28,nameBytes.length); put32(e,42,offset); entry.set(nameBytes,46);
    central.push(entry); offset += header.length + data.length;
  }
  const centralBytes = concatBytes(central), centralOffset = offset;
  const end = new Uint8Array(22), e = new DataView(end.buffer);
  put32(e,0,0x06054b50); put16(e,8,central.length); put16(e,10,central.length); put32(e,12,centralBytes.length); put32(e,16,centralOffset);
  return concatBytes([...local,centralBytes,end]);
}
