import ExcelJS from "exceljs-hardened";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import heicWasmUrl from "@keeratita/heic-converter/wasm?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export type ExportFormat = {
  extension: string;
  label: string;
  description: string;
};

const imageExtensions = new Set(["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif", "svg", "heic", "heif", "tif", "tiff"]);
const textExtensions = new Set(["txt", "md", "json", "log", "yaml", "yml", "ini", "conf", "sql", "env"]);

export function getExportOptions(filename: string): ExportFormat[] {
  const ext = extensionOf(filename);
  const options: ExportFormat[] = [{ extension: "original", label: "ต้นฉบับ", description: "ดาวน์โหลดรูปแบบเดิม" }];
  const add = (...formats: ExportFormat[]) => options.push(...formats);
  const imageFormats = [
    { extension: "png", label: "PNG", description: "ภาพคุณภาพสูง" },
    { extension: "jpg", label: "JPG", description: "ภาพขนาดเล็ก แชร์ง่าย" },
    { extension: "webp", label: "WEBP", description: "ภาพบีบอัดประสิทธิภาพสูง" },
  ];
  if (imageExtensions.has(ext)) {
    add(...imageFormats.filter((format) => format.extension !== ext && !(ext === "jpeg" && format.extension === "jpg")));
    return options;
  }
  if (ext === "pdf") {
    add(
      { extension: "png", label: "PNG", description: "แปลงหน้าแรกเป็นรูปภาพ" },
      { extension: "jpg", label: "JPG", description: "แปลงหน้าแรกเป็นรูปภาพ" },
    );
    return options;
  }
  if (ext === "xlsx" || ext === "xlsm") {
    add({ extension: "csv", label: "CSV", description: "ส่งออกชีตแรกเป็นข้อมูลตาราง" });
    return options;
  }
  if (ext === "csv" || ext === "tsv") {
    add({ extension: "xlsx", label: "XLSX", description: "แปลงข้อมูลเป็น Excel" });
    return options;
  }
  if (ext === "docx") {
    add({ extension: "txt", label: "TXT", description: "ดึงข้อความจากเอกสาร" });
    return options;
  }
  if (textExtensions.has(ext)) {
    add({ extension: "txt", label: "TXT", description: "ดาวน์โหลดเป็นข้อความธรรมดา" });
    return options.filter((item, index) => index === 0 || item.extension !== ext);
  }
  return options;
}

export async function convertDocument(blob: Blob, filename: string, targetExtension: string): Promise<{ blob: Blob; filename: string }> {
  const sourceExtension = extensionOf(filename);
  const target = targetExtension.toLowerCase();
  if (!target || target === "original" || target === sourceExtension || (sourceExtension === "jpeg" && target === "jpg")) {
    return { blob, filename };
  }

  if (imageExtensions.has(sourceExtension) && ["png", "jpg", "webp"].includes(target)) {
    const imageBlob = await decodeImage(blob, sourceExtension);
    const bitmap = await createImageBitmap(imageBlob);
    try {
      const canvas = document.createElement("canvas");
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("สร้างพื้นที่แปลงภาพไม่สำเร็จ");
      if (target === "jpg") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      context.drawImage(bitmap, 0, 0);
      const mime = target === "jpg" ? "image/jpeg" : target === "png" ? "image/png" : "image/webp";
      const converted = await canvasToBlob(canvas, mime, target === "jpg" || target === "webp" ? 0.9 : undefined);
      return { blob: converted, filename: replaceExtension(filename, target) };
    } finally {
      bitmap.close();
    }
  }

  if (sourceExtension === "pdf" && ["png", "jpg"].includes(target)) {
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), isEvalSupported: false }).promise;
    try {
      const page = await pdf.getPage(1);
      const viewport = page.getViewport({ scale: 2 });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const context = canvas.getContext("2d");
      if (!context) throw new Error("สร้างภาพจาก PDF ไม่สำเร็จ");
      if (target === "jpg") {
        context.fillStyle = "#ffffff";
        context.fillRect(0, 0, canvas.width, canvas.height);
      }
      await page.render({ canvasContext: context, viewport }).promise;
      const converted = await canvasToBlob(canvas, target === "jpg" ? "image/jpeg" : "image/png", target === "jpg" ? 0.92 : undefined);
      page.cleanup();
      return { blob: converted, filename: replaceExtension(filename, target) };
    } finally {
      await pdf.destroy();
    }
  }

  if (["xlsx", "xlsm"].includes(sourceExtension) && target === "csv") {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await blob.arrayBuffer());
    const sheet = workbook.worksheets[0];
    if (!sheet) throw new Error("ไม่พบชีตในไฟล์ Excel");
    const rows: string[] = [];
    sheet.eachRow({ includeEmpty: true }, (row) => {
      const values = Array.from({ length: sheet.columnCount }, (_, index) => csvEscape(formatCell(row.getCell(index + 1))));
      rows.push(values.join(","));
    });
    return { blob: new Blob(["\uFEFF" + rows.join("\r\n")], { type: "text/csv;charset=utf-8" }), filename: replaceExtension(filename, "csv") };
  }

  if (["csv", "tsv"].includes(sourceExtension) && target === "xlsx") {
    const text = await blob.text();
    const delimiter = sourceExtension === "tsv" ? "\t" : detectDelimiter(text);
    const rows = parseDelimited(text.replace(/^\uFEFF/, ""), delimiter);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet("ข้อมูล");
    rows.forEach((row) => sheet.addRow(row));
    const output = await workbook.xlsx.writeBuffer();
    return { blob: new Blob([output as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), filename: replaceExtension(filename, "xlsx") };
  }

  if (sourceExtension === "docx" && target === "txt") {
    const { default: mammoth } = await import("mammoth");
    const result = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() });
    return { blob: new Blob([result.value], { type: "text/plain;charset=utf-8" }), filename: replaceExtension(filename, "txt") };
  }

  if (textExtensions.has(sourceExtension) && target === "txt") {
    return { blob: new Blob([await blob.text()], { type: "text/plain;charset=utf-8" }), filename: replaceExtension(filename, "txt") };
  }

  throw new Error("รูปแบบการแปลงนี้ยังไม่รองรับ");
}

function extensionOf(filename: string): string {
  const index = filename.lastIndexOf(".");
  return index < 0 ? "" : filename.slice(index + 1).toLowerCase();
}

function replaceExtension(filename: string, extension: string): string {
  const index = filename.lastIndexOf(".");
  const base = index > 0 ? filename.slice(0, index) : filename;
  return `${base}.${extension}`;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("แปลงไฟล์ไม่สำเร็จ")), type, quality));
}

async function decodeImage(source: Blob, extension: string): Promise<Blob> {
  if (extension !== "heic" && extension !== "heif") return source;
  try {
    const bitmap = await createImageBitmap(source);
    bitmap.close();
    return source;
  } catch {
    const [{ convertHeic, LibheifDecoder }, wasmResponse] = await Promise.all([
      import("@keeratita/heic-converter"),
      fetch(heicWasmUrl),
    ]);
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

function csvEscape(value: string): string {
  return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/, 1)[0] || "";
  return (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? "\t" : ",";
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '"') {
      if (quoted && text[index + 1] === '"') { value += '"'; index += 1; }
      else quoted = !quoted;
    } else if (char === delimiter && !quoted) {
      row.push(value); value = "";
    } else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && text[index + 1] === "\n") index += 1;
      row.push(value); rows.push(row); row = []; value = "";
    } else value += char;
  }
  if (value.length || row.length) { row.push(value); rows.push(row); }
  return rows;
}
