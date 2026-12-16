const MAX_FILE_BYTES = 25 * 1024 * 1024;
const MAX_NAME_LENGTH = 180;
const TRASH_RETENTION_DAYS = 30;

const SAFE_MIME_BY_KIND = {
  pdf: "application/pdf",
  image: null,
  word: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  excel: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  other: "application/octet-stream",
};

function responseJson(request, env, value, status = 200) {
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "X-Content-Type-Options": "nosniff",
    "Access-Control-Expose-Headers": "X-Request-ID, Retry-After",
  };
  if (isAllowedOrigin(origin, env)) headers["Access-Control-Allow-Origin"] = origin;
  return new Response(JSON.stringify(value), { status, headers });
}

function isAllowedOrigin(origin, env) {
  if (!origin || !origin.startsWith("https://")) return false;
  const allowed = new Set([
    env.APP_ORIGIN,
    "https://back-up-mewkki.pages.dev",
    ...(typeof env.ALLOWED_ORIGINS === "string" ? env.ALLOWED_ORIGINS.split(",").map(value => value.trim()) : []),
  ].filter(Boolean));
  return allowed.has(origin);
}

function corsHeaders(request, env) {
  const origin = request.headers.get("Origin") || "";
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, Range",
    "Access-Control-Expose-Headers": "X-Request-ID, Retry-After, Accept-Ranges, Content-Range, Content-Length",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
  if (isAllowedOrigin(origin, env)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function uuid() {
  return crypto.randomUUID();
}

function safeName(input) {
  return input.normalize("NFC").replace(/[\\/\u0000-\u001f\u007f]/g, "_").trim().slice(0, MAX_NAME_LENGTH);
}

function extension(name) {
  const index = name.lastIndexOf(".");
  return index > 0 ? name.slice(index + 1).toLowerCase() : "";
}

function containsAscii(bytes, value) {
  const needle = new TextEncoder().encode(value);
  outer: for (let i = 0; i <= bytes.length - needle.length; i++) {
    for (let j = 0; j < needle.length; j++) if (bytes[i + j] !== needle[j]) continue outer;
    return true;
  }
  return false;
}

const ZIP_LIMITS = Object.freeze({
  entries: 10_000,
  entryUncompressedBytes: 50 * 1024 * 1024,
  totalUncompressedBytes: 100 * 1024 * 1024,
  compressionRatio: 200,
});

function inspectZipArchive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = Math.max(0, bytes.length - 22 - 65_535);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= minEocd; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50) {
      const commentLength = view.getUint16(offset + 20, true);
      if (offset + 22 + commentLength === bytes.length) { eocd = offset; break; }
    }
  }
  if (eocd < 0) throw new Error("ไฟล์ ZIP/Office เสียหายหรือไม่มี Central Directory");
  const disk = view.getUint16(eocd + 4, true);
  const centralDisk = view.getUint16(eocd + 6, true);
  const entriesOnDisk = view.getUint16(eocd + 8, true);
  const entryCount = view.getUint16(eocd + 10, true);
  const centralSize = view.getUint32(eocd + 12, true);
  const centralOffset = view.getUint32(eocd + 16, true);
  if (disk !== 0 || centralDisk !== 0 || entriesOnDisk !== entryCount) throw new Error("ไม่รองรับ ZIP แบบหลายดิสก์");
  if (entryCount === 0xffff || centralSize === 0xffffffff || centralOffset === 0xffffffff) throw new Error("ไม่รองรับ ZIP64 ในตัวแสดงเอกสารนี้");
  if (entryCount > ZIP_LIMITS.entries || centralOffset + centralSize > eocd || centralOffset + centralSize < centralOffset) {
    throw new Error("โครงสร้าง ZIP ไม่ถูกต้องหรือมีจำนวนรายการมากเกินไป");
  }
  const names = new Set();
  let offset = centralOffset;
  let totalUncompressed = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  for (let index = 0; index < entryCount; index++) {
    if (offset + 46 > centralOffset + centralSize || view.getUint32(offset, true) !== 0x02014b50) throw new Error("รายการใน ZIP ไม่สมบูรณ์");
    const flags = view.getUint16(offset + 8, true);
    const method = view.getUint16(offset + 10, true);
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const end = offset + 46 + nameLength + extraLength + commentLength;
    if (end > centralOffset + centralSize || nameLength === 0) throw new Error("ชื่อรายการใน ZIP ไม่ถูกต้อง");
    let name;
    try { name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLength)); }
    catch { throw new Error("ชื่อไฟล์ภายใน ZIP ต้องเป็น UTF-8 ที่ถูกต้อง"); }
    if (name.includes("\\") || name.includes("\0") || name.startsWith("/") || /^[a-z]:/i.test(name) || name.split("/").some(part => part === "..")) {
      throw new Error("พบเส้นทางไฟล์ที่ไม่ปลอดภัยภายใน ZIP");
    }
    if (names.has(name)) throw new Error("พบชื่อไฟล์ซ้ำภายใน ZIP");
    names.add(name);
    if ((flags & 0x0001) !== 0) throw new Error("ไม่รองรับ ZIP ที่เข้ารหัส");
    if (method !== 0 && method !== 8) throw new Error("ไม่รองรับวิธีบีบอัด ZIP นี้");
    if (uncompressedSize > ZIP_LIMITS.entryUncompressedBytes) throw new Error("ไฟล์ภายใน ZIP มีขนาดหลังคลายเกินกำหนด");
    totalUncompressed += uncompressedSize;
    if (totalUncompressed > ZIP_LIMITS.totalUncompressedBytes) throw new Error("ขนาดรวมหลังคลาย ZIP เกิน 100 MB");
    if (uncompressedSize > 0 && (compressedSize === 0 || uncompressedSize / compressedSize > ZIP_LIMITS.compressionRatio)) {
      throw new Error("ตรวจพบอัตราการบีบอัด ZIP สูงผิดปกติ");
    }
    if (localOffset + 30 > centralOffset || view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Local Header ของ ZIP ไม่ถูกต้อง");
    const localNameLength = view.getUint16(localOffset + 26, true);
    const localExtraLength = view.getUint16(localOffset + 28, true);
    const localNameStart = localOffset + 30;
    const localDataStart = localNameStart + localNameLength + localExtraLength;
    if (localDataStart + compressedSize > centralOffset) throw new Error("ข้อมูล ZIP อยู่นอกขอบเขตไฟล์");
    const localName = decoder.decode(bytes.subarray(localNameStart, localNameStart + localNameLength));
    if (localName !== name) throw new Error("ชื่อไฟล์ใน ZIP ไม่ตรงกับ Central Directory");
    offset = end;
  }
  if (offset !== centralOffset + centralSize) throw new Error("Central Directory ของ ZIP มีข้อมูลเกินหรือไม่ครบ");
  return names;
}

const XLSX_LIMITS = Object.freeze({
  xmlEntryBytes: 20 * 1024 * 1024,
  inspectedXmlBytes: 50 * 1024 * 1024,
  worksheets: 100,
  cells: 200_000,
  rows: 1_048_576,
  columns: 16_384,
  expandedRangeCells: 100_000,
  mergedRangeCells: 10_000,
  sharedStrings: 200_000,
});

function findZipEntry(bytes, wantedName) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const minEocd = Math.max(0, bytes.length - 22 - 65_535);
  let eocd = -1;
  for (let offset = bytes.length - 22; offset >= minEocd; offset--) {
    if (view.getUint32(offset, true) === 0x06054b50 &&
        offset + 22 + view.getUint16(offset + 20, true) === bytes.length) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) throw new Error("ไฟล์ XLSX ไม่มี ZIP End Record ที่ถูกต้อง");
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  for (let index = 0; index < count; index++) {
    if (offset + 46 > eocd || view.getUint32(offset, true) !== 0x02014b50) throw new Error("Central Directory ของ XLSX ไม่ถูกต้อง");
    const compressedSize = view.getUint32(offset + 20, true);
    const uncompressedSize = view.getUint32(offset + 24, true);
    const nameLength = view.getUint16(offset + 28, true);
    const extraLength = view.getUint16(offset + 30, true);
    const commentLength = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(offset + 46, offset + 46 + nameLength));
    if (name === wantedName) {
      if (localOffset + 30 > bytes.length || view.getUint32(localOffset, true) !== 0x04034b50) throw new Error("Local Header ของ XLSX ไม่ถูกต้อง");
      const localNameLength = view.getUint16(localOffset + 26, true);
      const localExtraLength = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const dataEnd = dataStart + compressedSize;
      if (dataEnd > bytes.length) throw new Error("ข้อมูล XLSX อยู่นอกขอบเขตไฟล์");
      return {
        method: view.getUint16(offset + 10, true),
        compressedSize,
        uncompressedSize,
        bytes: bytes.subarray(dataStart, dataEnd),
      };
    }
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return null;
}

async function readZipEntryText(bytes, name) {
  const entry = findZipEntry(bytes, name);
  if (!entry) return "";
  if (entry.uncompressedSize > XLSX_LIMITS.xmlEntryBytes) throw new Error("XML ภายใน XLSX มีขนาดเกินกำหนด");
  let raw;
  if (entry.method === 0) raw = entry.bytes;
  else if (entry.method === 8) {
    if (typeof DecompressionStream !== "function") throw new Error("เบราว์เซอร์/Worker นี้ไม่รองรับการตรวจสอบ XLSX อย่างปลอดภัย");
    const stream = new Blob([entry.bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    raw = new Uint8Array(await new Response(stream).arrayBuffer());
  } else {
    throw new Error("ไม่รองรับวิธีบีบอัด XML ภายใน XLSX");
  }
  if (raw.byteLength !== entry.uncompressedSize) throw new Error("ขนาด XML หลังคลาย ZIP ไม่ตรงกับ Central Directory");
  return new TextDecoder("utf-8", { fatal: true }).decode(raw);
}

function xlsxColumnNumber(letters) {
  let value = 0;
  for (const char of letters.toUpperCase()) value = value * 26 + char.charCodeAt(0) - 64;
  return value;
}

function xlsxCellAddress(value) {
  const match = /^\$?([A-Z]{1,3})\$?(\d+)$/i.exec(value.trim());
  if (!match) return null;
  return { column: xlsxColumnNumber(match[1]), row: Number(match[2]) };
}

function xlsxRangeArea(value) {
  const parts = value.split(":");
  if (parts.length === 1) return xlsxCellAddress(parts[0]) ? 1 : null;
  if (parts.length !== 2) return null;
  const first = xlsxCellAddress(parts[0]);
  const last = xlsxCellAddress(parts[1]);
  if (first && last) {
    return (Math.abs(last.column - first.column) + 1) * (Math.abs(last.row - first.row) + 1);
  }
  const columns = /^\$?([A-Z]{1,3})\$?:\$?([A-Z]{1,3})\$?$/i.exec(value);
  if (columns) return (Math.abs(xlsxColumnNumber(columns[2]) - xlsxColumnNumber(columns[1])) + 1) * 1_048_576;
  const rows = /^\$?(\d+)\$?:\$?(\d+)\$?$/.exec(value);
  if (rows) return (Math.abs(Number(rows[2]) - Number(rows[1])) + 1) * 16_384;
  return null;
}

function assertSafeXlsxRanges(value, label, maxCells) {
  const tokens = value.trim().split(/\s+/).filter(Boolean);
  for (const token of tokens) {
    const area = xlsxRangeArea(token);
    if (area !== null && area > maxCells) throw new Error("ช่วงเซลล์ " + label + " ใน XLSX ใหญ่เกินกำหนด");
  }
  const cellRanges = value.match(/\$?[A-Z]{1,3}\$?\d+:\$?[A-Z]{1,3}\$?\d+/gi) || [];
  for (const range of cellRanges) {
    const area = xlsxRangeArea(range);
    if (area !== null && area > maxCells) throw new Error("ช่วงเซลล์ " + label + " ใน XLSX ใหญ่เกินกำหนด");
  }
  const columnRanges = value.match(/\$?[A-Z]{1,3}\$?:\$?[A-Z]{1,3}\$?/gi) || [];
  for (const range of columnRanges) {
    const area = xlsxRangeArea(range);
    if (area !== null && area > maxCells) throw new Error("ช่วงคอลัมน์ " + label + " ใน XLSX ใหญ่เกินกำหนด");
  }
}

async function inspectXlsxSafety(bytes, entries) {
  const workbookXml = await readZipEntryText(bytes, "xl/workbook.xml");
  if (!workbookXml) throw new Error("ไม่พบ workbook.xml ในไฟล์ XLSX");
  let inspectedBytes = workbookXml.length;
  const sheetCount = (workbookXml.match(/<sheet\b/g) || []).length;
  if (sheetCount > XLSX_LIMITS.worksheets) throw new Error("ไฟล์ XLSX มีจำนวนแผ่นงานมากเกินกำหนด");

  for (const match of workbookXml.matchAll(/<definedName\b[^>]*>([\s\S]*?)<\/definedName>/g)) {
    assertSafeXlsxRanges(match[1], "Defined Name", XLSX_LIMITS.expandedRangeCells);
  }

  const sheetFiles = Array.from(entries).filter(name => /^xl\/worksheets\/[^/]+\.xml$/i.test(name));
  if (sheetFiles.length > XLSX_LIMITS.worksheets) throw new Error("ไฟล์ XLSX มีจำนวนแผ่นงานมากเกินกำหนด");
  let cellCount = 0;
  for (const name of sheetFiles) {
    const xml = await readZipEntryText(bytes, name);
    inspectedBytes += xml.length;
    if (inspectedBytes > XLSX_LIMITS.inspectedXmlBytes) throw new Error("ข้อมูล XML สำหรับตัวอย่าง XLSX มีขนาดรวมเกินกำหนด");
    for (const match of xml.matchAll(/<c\b[^>]*\br="([^"]+)"/g)) {
      const address = xlsxCellAddress(match[1]);
      if (!address || address.row > XLSX_LIMITS.rows || address.column > XLSX_LIMITS.columns) {
        throw new Error("พบตำแหน่งเซลล์ XLSX ที่อยู่นอกขอบเขตตัวอย่างที่รองรับ");
      }
      cellCount++;
      if (cellCount > XLSX_LIMITS.cells) throw new Error("ไฟล์ XLSX มีจำนวนเซลล์มากเกินกำหนดสำหรับการแสดงตัวอย่าง");
    }
    for (const match of xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)) {
      if (Number(match[1]) > XLSX_LIMITS.rows) throw new Error("ไฟล์ XLSX มีหมายเลขแถวสูงเกินกำหนด");
    }
    for (const match of xml.matchAll(/<(?:mergeCell|dataValidation|conditionalFormatting)\b[^>]*\b(?:ref|sqref)="([^"]+)"/g)) {
      assertSafeXlsxRanges(match[1], "Merge/Data Validation", XLSX_LIMITS.mergedRangeCells);
    }
    for (const match of xml.matchAll(/<dimension\b[^>]*\bref="([^"]+)"/g)) {
      assertSafeXlsxRanges(match[1], "Dimension", XLSX_LIMITS.expandedRangeCells);
    }
  }

  for (const name of entries) {
    if (!/^xl\/drawings\/drawing\d+\.xml$/i.test(name)) continue;
    const xml = await readZipEntryText(bytes, name);
    inspectedBytes += xml.length;
    if (inspectedBytes > XLSX_LIMITS.inspectedXmlBytes) throw new Error("ข้อมูล XML สำหรับตัวอย่าง XLSX มีขนาดรวมเกินกำหนด");
    for (const match of xml.matchAll(/<(?:[a-z0-9_]+:)?col>(\d+)<\/(?:[a-z0-9_]+:)?col>/gi)) {
      if (Number(match[1]) >= XLSX_LIMITS.columns) throw new Error("ตำแหน่งรูปภาพใน XLSX มีหมายเลขคอลัมน์สูงผิดปกติ");
    }
    for (const match of xml.matchAll(/<(?:[a-z0-9_]+:)?row>(\d+)<\/(?:[a-z0-9_]+:)?row>/gi)) {
      if (Number(match[1]) >= XLSX_LIMITS.rows) throw new Error("ตำแหน่งรูปภาพใน XLSX มีหมายเลขแถวสูงผิดปกติ");
    }
  }

  const sharedStrings = await readZipEntryText(bytes, "xl/sharedStrings.xml");
  if (sharedStrings) {
    inspectedBytes += sharedStrings.length;
    if (inspectedBytes > XLSX_LIMITS.inspectedXmlBytes) throw new Error("ข้อมูล XML สำหรับตัวอย่าง XLSX มีขนาดรวมเกินกำหนด");
    const stringCount = (sharedStrings.match(/<si\b/g) || []).length;
    if (stringCount > XLSX_LIMITS.sharedStrings) throw new Error("ไฟล์ XLSX มี Shared Strings มากเกินกำหนด");
  }
}

async function classifyFile(file, bytes) {
  const ext = extension(file.name);
  const head = bytes.subarray(0, 16);
  const starts = (...values) => values.every((value, index) => head[index] === value);
  const blocked = new Set([
    "html", "htm", "xhtml", "svg", "xml", "js", "mjs", "cjs", "jsx", "ts", "tsx",
    "exe", "dll", "com", "msi", "scr", "bat", "cmd", "ps1", "psm1", "psd1", "sh",
    "vbs", "vbe", "wsf", "wsh", "hta", "jar", "class", "apk", "appx", "msix",
    "php", "phtml", "asp", "aspx", "jsp", "py", "pl", "rb", "lua", "wasm",
    "lnk", "url", "reg", "scf", "cpl", "gadget", "chm", "ps1xml",
    "docm", "dotm", "xlsm", "xltm", "xlam", "pptm", "ppsm", "potm", "sldm",
  ]);
  if (blocked.has(ext)) throw new Error("ไม่อนุญาตให้อัปโหลดไฟล์ชนิดนี้");

  const executableSignature =
    (head[0] === 0x4d && head[1] === 0x5a) ||
    (head[0] === 0x7f && head[1] === 0x45 && head[2] === 0x4c && head[3] === 0x46) ||
    (head[0] === 0x23 && head[1] === 0x21) ||
    starts(0xfe, 0xed, 0xfa, 0xce) || starts(0xce, 0xfa, 0xed, 0xfe) ||
    starts(0xcf, 0xfa, 0xed, 0xfe) || starts(0xfe, 0xed, 0xfa, 0xcf);
  if (executableSignature) throw new Error("ตรวจพบรูปแบบไฟล์ที่สามารถเรียกใช้คำสั่งได้ ไม่อนุญาตให้อัปโหลด");

  let detected = null;
  if (starts(0x25, 0x50, 0x44, 0x46, 0x2d)) detected = { kind: "PDF", mime: SAFE_MIME_BY_KIND.pdf };
  else if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) detected = { kind: "รูปภาพ", mime: "image/png" };
  else if (starts(0xff, 0xd8, 0xff)) detected = { kind: "รูปภาพ", mime: "image/jpeg" };
  else if (starts(0x47, 0x49, 0x46, 0x38)) detected = { kind: "รูปภาพ", mime: "image/gif" };
  else if (head[0] === 0x52 && head[1] === 0x49 && head[2] === 0x46 && head[3] === 0x46
    && head[8] === 0x57 && head[9] === 0x45 && head[10] === 0x42 && head[11] === 0x50) {
    detected = { kind: "รูปภาพ", mime: "image/webp" };
  } else if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70
    && ["mp4", "m4v", "mov", "m4a"].includes(ext)) {
    // ISO-BMFF media containers. The extension determines the declared media
    // type only after the container signature has been verified.
    if (ext === "mov") detected = { kind: "อื่นๆ", mime: "video/quicktime" };
    else if (ext === "m4a") detected = { kind: "อื่นๆ", mime: "audio/mp4" };
    else detected = { kind: "อื่นๆ", mime: "video/mp4" };
  } else if (starts(0x1a, 0x45, 0xdf, 0xa3) && ["webm", "weba"].includes(ext)) {
    detected = { kind: "อื่นๆ", mime: ext === "weba" ? "audio/webm" : "video/webm" };
  } else if (starts(0x4f, 0x67, 0x67, 0x53) && ["ogg", "oga", "ogv", "opus"].includes(ext)) {
    detected = { kind: "อื่นๆ", mime: ext === "ogv" ? "video/ogg" : "audio/ogg" };
  } else if ((starts(0x49, 0x44, 0x33) || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) && ext === "mp3") {
    detected = { kind: "อื่นๆ", mime: "audio/mpeg" };
  } else if (starts(0x52, 0x49, 0x46, 0x46) && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45 && ext === "wav") {
    detected = { kind: "อื่นๆ", mime: "audio/wav" };
  } else if (starts(0x66, 0x4c, 0x61, 0x43) && ext === "flac") {
    detected = { kind: "อื่นๆ", mime: "audio/flac" };
  } else if (starts(0x46, 0x4f, 0x52, 0x4d) && bytes[8] === 0x41 && bytes[9] === 0x49 && bytes[10] === 0x46 && bytes[11] === 0x46 && ext === "aiff") {
    detected = { kind: "อื่นๆ", mime: "audio/aiff" };
  } else if (head[0] === 0xff && (head[1] & 0xf6) === 0xf0 && ext === "aac") {
    detected = { kind: "อื่นๆ", mime: "audio/aac" };
  } else if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    // HEIC/HEIF use the ISO-BMFF container. Validate the ftyp brand rather
    // than trusting the filename or browser-supplied MIME type.
    const brands = [];
    for (let offset = 8; offset + 4 <= Math.min(bytes.length, 64); offset += 4) {
      if (offset === 12) continue; // minor_version is not a brand
      brands.push(String.fromCharCode(...bytes.subarray(offset, offset + 4)).toLowerCase());
    }
    const heicBrands = new Set(["heic", "heix", "hevc", "hevx"]);
    const heifBrands = new Set(["mif1", "msf1", "heif", "heis", "heim", "hevm", "hevs"]);
    if (brands.some(brand => heicBrands.has(brand))) detected = { kind: "รูปภาพ", mime: "image/heic" };
    else if (brands.some(brand => heifBrands.has(brand))) detected = { kind: "รูปภาพ", mime: "image/heif" };
  } else if (starts(0x50, 0x4b, 0x03, 0x04) && (ext === "docx" || ext === "xlsx" || ext === "xlxs")) {
    const entries = inspectZipArchive(bytes);
    const hasContentTypes = entries.has("[Content_Types].xml");
    const hasMacros = Array.from(entries).some(name => /(^|\/)vbaProject\.bin$/i.test(name));
    if (ext === "docx" && hasContentTypes && entries.has("word/document.xml") && !hasMacros) {
      detected = { kind: "Word", mime: SAFE_MIME_BY_KIND.word };
    } else if ((ext === "xlsx" || ext === "xlxs") && hasContentTypes && entries.has("xl/workbook.xml") && !hasMacros) {
      await inspectXlsxSafety(bytes, entries);
      detected = { kind: "Excel", mime: SAFE_MIME_BY_KIND.excel };
    }
  }

  const extensionKind = {
    pdf: "PDF", png: "รูปภาพ", jpg: "รูปภาพ", jpeg: "รูปภาพ", gif: "รูปภาพ", webp: "รูปภาพ", heic: "รูปภาพ", heif: "รูปภาพ",
    docx: "Word", xlsx: "Excel", xlxs: "Excel",
    mp4: "อื่นๆ", m4v: "อื่นๆ", mov: "อื่นๆ", m4a: "อื่นๆ",
    webm: "อื่นๆ", weba: "อื่นๆ", ogg: "อื่นๆ", oga: "อื่นๆ", ogv: "อื่นๆ", opus: "อื่นๆ",
    mp3: "อื่นๆ", wav: "อื่นๆ", flac: "อื่นๆ", aiff: "อื่นๆ", aac: "อื่นๆ",
  };
  if (Object.hasOwn(extensionKind, ext) && detected?.kind !== extensionKind[ext]) {
    throw new Error("ชนิดไฟล์ไม่ตรงกับเนื้อหาจริง หรือไฟล์เสียหาย");
  }
  if (detected) return detected;

  // Unknown formats are stored only as opaque downloads, never rendered inline.
  return { kind: "อื่นๆ", mime: "application/octet-stream" };
}

function contentDisposition(name, inline) {
  const fallback = name.replace(/[^\x20-\x7e]|["\\]/g, "_") || "document";
  const encoded = encodeURIComponent(name).replace(/['()]/g, escape).replace(/\*/g, "%2A");
  return `${inline ? "inline" : "attachment"}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

const folderSchemaReady = new WeakMap();
async function ensureFolderSchema(db) {
  let ready = folderSchemaReady.get(db);
  if (!ready) {
    ready = (async () => {
      await db.prepare("CREATE TABLE IF NOT EXISTS document_folders (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, name TEXT NOT NULL, color TEXT NOT NULL DEFAULT '#D69A36', icon TEXT NOT NULL DEFAULT 'folder', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_folders_owner ON document_folders(owner_id, created_at)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_folder_items (document_id TEXT PRIMARY KEY, folder_id TEXT NOT NULL, owner_id TEXT NOT NULL, created_at TEXT NOT NULL)").run();
      await db.prepare("CREATE INDEX IF NOT EXISTS idx_document_folder_items_folder ON document_folder_items(owner_id, folder_id)").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_order (owner_id TEXT NOT NULL, document_id TEXT NOT NULL, position INTEGER NOT NULL, PRIMARY KEY(owner_id, document_id))").run();
      await db.prepare("CREATE TABLE IF NOT EXISTS document_upload_limits (owner_id TEXT NOT NULL, window_started_at INTEGER NOT NULL, attempts INTEGER NOT NULL CHECK(attempts > 0), PRIMARY KEY(owner_id, window_started_at))").run();
    })();
    folderSchemaReady.set(db, ready);
    ready.catch(() => folderSchemaReady.delete(db));
  }
  await ready;
}

function folderDto(row) { return { id: row.id, name: row.name, color: row.color, icon: row.icon, fileCount: Number(row.file_count || 0), createdAt: row.created_at, updatedAt: row.updated_at }; }

function documentDto(row) {
  // Older HEIC/HEIF uploads were stored as opaque downloads before native
  // format detection was added. Recover their display category from the
  // extension + opaque MIME without changing the stored object in B2.
  const ext = extension(row.name || "");
  const legacyHeif = (ext === "heic" || ext === "heif") && row.mime_type === "application/octet-stream";
  return {
    id: row.id,
    name: row.name,
    kind: legacyHeif ? "รูปภาพ" : row.kind,
    mimeType: legacyHeif ? (ext === "heic" ? "image/heic" : "image/heif") : row.mime_type,
    size: Number(row.size_bytes),
    sha256: row.sha256,
    pinned: Boolean(row.pinned),
    folderId: row.folder_id || null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    purgeAt: row.purge_at,
  };
}

async function ownedDocument(db, userId, id, includeDeleted = false) {
  return db.prepare(
    `SELECT * FROM documents WHERE id = ? AND owner_id = ? ${includeDeleted ? "" : "AND deleted_at IS NULL"}`,
  ).bind(id, userId).first();
}


function b2Ready(env) {
  return Boolean(env.B2_KEY_ID && env.B2_APPLICATION_KEY && env.B2_BUCKET_NAME && env.B2_ENDPOINT && env.B2_REGION);
}
function awsEncode(value) {
  return encodeURIComponent(value).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
}
async function hmacSha256(key, value) {
  const cryptoKey = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, new TextEncoder().encode(value)));
}
function hex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2, "0")).join("");
}
async function b2Request(env, method, key, body, contentType, range) {
  if (!b2Ready(env)) throw new Error("Backblaze B2 storage is not configured");
  const endpoint = new URL(env.B2_ENDPOINT.startsWith("http") ? env.B2_ENDPOINT : "https://" + env.B2_ENDPOINT);
  const encodedKey = String(key).split("/").map(awsEncode).join("/");
  const canonicalUri = "/" + awsEncode(env.B2_BUCKET_NAME) + "/" + encodedKey;
  const url = new URL(endpoint.origin + canonicalUri);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = hex(new Uint8Array(await crypto.subtle.digest("SHA-256", body || new Uint8Array())));
  const canonicalHeaders = "host:" + url.host + "\n" +
    (range ? "range:" + range.trim() + "\n" : "") +
    "x-amz-content-sha256:" + payloadHash + "\n" +
    "x-amz-date:" + amzDate + "\n";
  const signedHeaders = range ? "host;range;x-amz-content-sha256;x-amz-date" : "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = method + "\n" + canonicalUri + "\n\n" +
    canonicalHeaders + "\n" + signedHeaders + "\n" + payloadHash;
  const scope = dateStamp + "/" + env.B2_REGION + "/s3/aws4_request";
  const stringToSign = "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" +
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRequest))));
  const secret = new TextEncoder().encode("AWS4" + env.B2_APPLICATION_KEY);
  const dateKey = await hmacSha256(secret, dateStamp);
  const regionKey = await hmacSha256(dateKey, env.B2_REGION);
  const serviceKey = await hmacSha256(regionKey, "s3");
  const signingKey = await hmacSha256(serviceKey, "aws4_request");
  const signature = hex(await hmacSha256(signingKey, stringToSign));
  const headers = {
    "x-amz-date": amzDate,
    "x-amz-content-sha256": payloadHash,
    "Authorization": "AWS4-HMAC-SHA256 Credential=" + env.B2_KEY_ID + "/" + scope +
      ", SignedHeaders=" + signedHeaders + ", Signature=" + signature,
  };
  if (contentType) headers["Content-Type"] = contentType;
  if (range) headers.Range = range;
  return fetch(url.toString(), { method, headers, body: method === "PUT" ? new Blob([body], { type: contentType || "application/octet-stream" }) : undefined });
}
async function b2ResponseError(response, action) {
  const raw = await response.text().catch(() => "");
  const readTag = (tag) => {
    const match = raw.match(new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">"));
    return match ? match[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").slice(0, 300) : "";
  };
  const code = readTag("Code");
  const message = readTag("Message");
  const requestId = readTag("RequestId");
  const details = [code, message, requestId ? "B2 request " + requestId : ""].filter(Boolean).join(": ");
  return new Error("Backblaze B2 " + action + " failed (" + response.status + ")" + (details ? ": " + details : ""));
}
let b2CredentialCheck = null;
let b2CredentialCheckUntil = 0;

async function verifyB2Credentials(env) {
  if (b2CredentialCheck && Date.now() < b2CredentialCheckUntil) return b2CredentialCheck;
  const basic = btoa(env.B2_KEY_ID + ":" + env.B2_APPLICATION_KEY);
  const response = await fetch("https://api.backblazeb2.com/b2api/v4/b2_authorize_account", {
    method: "GET",
    headers: { Authorization: "Basic " + basic },
  });
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload?.authorizationToken) {
    b2CredentialCheck = null;
    b2CredentialCheckUntil = 0;
    throw new Error("Backblaze B2 credential verification failed (" + response.status + ")");
  }
  const storageApi = payload.apiInfo?.storageApi || {};
  const allowed = storageApi.allowed || {};
  const allowedBuckets = Array.isArray(allowed.buckets) ? allowed.buckets : [];
  const capabilities = Array.isArray(allowed.capabilities) ? allowed.capabilities : [];
  let allowedBucket = allowedBuckets.find(bucket => bucket.name === env.B2_BUCKET_NAME) || null;

  // Support older/compatibility authorization responses that expose a single
  // bucketId/bucketName instead of the v4 allowed.buckets array.
  const legacyBucketId = allowed.bucketId || storageApi.bucketId || null;
  const legacyBucketName = allowed.bucketName || storageApi.bucketName || null;
  if (!allowedBucket && legacyBucketName === env.B2_BUCKET_NAME && legacyBucketId) {
    allowedBucket = { id: legacyBucketId, name: legacyBucketName };
  }

  // Some v4 restricted keys can return a bucket ID without its name. Resolve
  // that ID through the bucket-scoped list API rather than falsely rejecting
  // a valid key. For unrestricted keys, look up the configured bucket by name.
  if (!allowedBucket && capabilities.includes("listBuckets")) {
    const candidate = allowedBuckets.length === 1 && allowedBuckets[0]?.id
      ? { bucketId: allowedBuckets[0].id }
      : (allowedBuckets.length === 0 && !legacyBucketId ? { bucketName: env.B2_BUCKET_NAME } : null);
    if (candidate) {
      const lookupUrl = new URL(storageApi.apiUrl.replace(/\/+$/, "") + "/b2api/v4/b2_list_buckets");
      lookupUrl.searchParams.set("accountId", payload.accountId);
      if (candidate.bucketId) lookupUrl.searchParams.set("bucketId", candidate.bucketId);
      if (candidate.bucketName) lookupUrl.searchParams.set("bucketName", candidate.bucketName);
      const lookupResponse = await fetch(lookupUrl.toString(), {
        method: "GET",
        headers: { Authorization: payload.authorizationToken },
      });
      const lookupPayload = await lookupResponse.json().catch(() => null);
      if (lookupResponse.ok && Array.isArray(lookupPayload?.buckets)) {
        const found = lookupPayload.buckets.find(bucket => bucket.bucketName === env.B2_BUCKET_NAME);
        if (found) allowedBucket = { id: found.bucketId, name: found.bucketName };
      }
    }
  }

  if (allowedBucket && !capabilities.includes("listFiles")) {
    throw new Error("Backblaze B2 Application Key must include the listFiles capability to calculate bucket storage usage");
  }
  if (!allowedBucket) {
    b2CredentialCheck = null;
    b2CredentialCheckUntil = 0;
    throw new Error("Backblaze B2 key is valid but its allowed bucket scope does not match the configured bucket");
  }
  const result = {
    bucketAllowed: true,
    bucketId: allowedBucket.id || allowedBucket.bucketId || null,
    apiUrl: storageApi.apiUrl || payload.apiUrl || null,
    authorizationToken: payload.authorizationToken,
    capabilities,
    s3ApiUrl: storageApi.s3ApiUrl || null,
  };
  b2CredentialCheck = result;
  b2CredentialCheckUntil = Date.now() + 10 * 60 * 1000;
  console.log("b2_credentials_verified", { bucketAllowed: true, bucketName: env.B2_BUCKET_NAME });
  return result;
}

let b2StorageUsageCache = null;
let b2StorageUsageCacheUntil = 0;
const B2_FREE_STORAGE_BYTES = 10_000_000_000;

async function b2NativeRequest(env, operation, params, method = "GET") {
  const credentials = await verifyB2Credentials(env);
  if (!credentials.apiUrl || !credentials.authorizationToken || !credentials.bucketId) {
    throw new Error("Backblaze B2 authorization did not include the configured bucket API details");
  }
  const url = new URL(credentials.apiUrl.replace(/\/+$/, "") + "/b2api/v4/" + operation);
  const headers = { Authorization: credentials.authorizationToken };
  const init = { method, headers };
  if (method === "GET") {
    for (const [key, value] of Object.entries(params)) {
      if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, String(value));
    }
  } else {
    headers["Content-Type"] = "application/json";
    init.body = JSON.stringify(params);
  }
  const response = await fetch(url.toString(), init);
  const payload = await response.json().catch(() => null);
  if (!response.ok || !payload) {
    const detail = payload?.message || payload?.code || "request rejected";
    throw new Error("Backblaze B2 " + operation + " failed (" + response.status + "): " + detail);
  }
  return payload;
}

async function getB2StorageUsage(env) {
  if (!b2Ready(env)) throw new Error("Backblaze B2 storage is not configured");
  if (b2StorageUsageCache && b2StorageUsageCache.bucketName === env.B2_BUCKET_NAME && Date.now() < b2StorageUsageCacheUntil) {
    return b2StorageUsageCache;
  }
  const credentials = await verifyB2Credentials(env);
  let startFileName = null;
  let startFileId = null;
  let usedBytes = 0;
  let fileVersions = 0;
  let versionRecords = 0;
  let hiddenMarkers = 0;
  const uniqueFileNames = new Set();
  const actionCounts = {};
  let pages = 0;
  while (true) {
    const page = await b2NativeRequest(env, "b2_list_file_versions", {
      bucketId: credentials.bucketId,
      maxFileCount: 10000,
      startFileName,
      startFileId,
    });
    for (const file of page.files || []) {
      versionRecords += 1;
      if (file.fileName) uniqueFileNames.add(file.fileName);
      actionCounts[file.action || "unknown"] = (actionCounts[file.action || "unknown"] || 0) + 1;
      if (file.action === "hide") hiddenMarkers += 1;
      if (file.action !== "upload") continue;
      usedBytes += Math.max(0, Number(file.contentLength) || 0);
      fileVersions += 1;
    }
    if (!page.nextFileName || !page.nextFileId) break;
    startFileName = page.nextFileName;
    startFileId = page.nextFileId;
    pages += 1;
    if (pages > 1000) throw new Error("Backblaze B2 bucket contains too many file versions to calculate in one request");
  }
  const freeRemainingBytes = Math.max(0, B2_FREE_STORAGE_BYTES - usedBytes);
  const result = {
    bucketName: env.B2_BUCKET_NAME,
    usedBytes,
    fileVersions,
    versionRecords,
    uniqueFileNames: uniqueFileNames.size,
    hiddenMarkers,
    actionCounts,
    freeLimitBytes: B2_FREE_STORAGE_BYTES,
    freeRemainingBytes,
    overFreeBytes: Math.max(0, usedBytes - B2_FREE_STORAGE_BYTES),
    freeUsagePercent: Math.round((usedBytes / B2_FREE_STORAGE_BYTES) * 1000) / 10,
    measuredAt: new Date().toISOString(),
  };
  b2StorageUsageCache = result;
  b2StorageUsageCacheUntil = Date.now() + 5 * 1000;
  return result;
}

async function putStoredObject(env, key, bytes, options = {}) {
  await verifyB2Credentials(env);
  const response = await b2Request(env, "PUT", key, bytes, options.contentType || "application/octet-stream");
  if (!response.ok) throw await b2ResponseError(response, "upload");
  b2StorageUsageCache = null;
  b2StorageUsageCacheUntil = 0;
}
async function getStoredObject(env, key, range) {
  const response = await b2Request(env, "GET", key, undefined, undefined, range);
  if (response.status === 404) return null;
  if (!response.ok && response.status !== 416) throw await b2ResponseError(response, "download");
  if (response.status === 416) {
    await response.body?.cancel().catch(() => {});
    return { body: null, size: 0, status: 416, contentRange: null, acceptRanges: "bytes" };
  }
  return {
    body: response.body,
    size: Number(response.headers.get("Content-Length") || 0),
    status: response.status,
    contentRange: response.headers.get("Content-Range"),
    acceptRanges: response.headers.get("Accept-Ranges") || "bytes",
  };
}
async function deleteStoredObject(env, key) {
  const versions = [];
  let startFileName = key;
  let startFileId = null;
  let pages = 0;
  while (true) {
    const page = await b2NativeRequest(env, "b2_list_file_versions", {
      bucketId: (await verifyB2Credentials(env)).bucketId,
      startFileName,
      startFileId,
      maxFileCount: 1000,
    });
    for (const version of page.files || []) {
      if (version.fileName === key && version.fileId && (version.action === "upload" || version.action === "hide")) {
        versions.push({ fileName: key, fileId: version.fileId });
      }
    }
    if (page.nextFileName !== key || !page.nextFileId) break;
    startFileName = page.nextFileName;
    startFileId = page.nextFileId;
    pages += 1;
    if (pages > 1000) throw new Error("Too many versions of this file to delete safely");
  }
  for (const version of versions) {
    await b2NativeRequest(env, "b2_delete_file_version", version, "POST");
  }
  b2StorageUsageCache = null;
  b2StorageUsageCacheUntil = 0;
}

async function purgeExpiredDocuments(env, batchSize = 100) {
  if (!env.DB) return { skipped: true, purged: 0 };
  await env.DB.prepare("DELETE FROM document_upload_limits WHERE window_started_at < ?").bind(Date.now() - 24 * 60 * 60 * 1000).run().catch(() => {});
  if (!b2Ready(env)) return { skipped: true, purged: 0 };
  const now = new Date().toISOString();
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS document_permanent_delete_queue (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, storage_key TEXT NOT NULL, created_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT)").run();
  const queued = await env.DB.prepare("SELECT id, storage_key FROM document_permanent_delete_queue ORDER BY created_at ASC LIMIT ?").bind(Math.min(Math.max(batchSize, 1), 500)).all();
  let purged = 0;
  for (const row of queued.results || []) {
    try {
      await deleteStoredObject(env, row.storage_key);
      await env.DB.prepare("DELETE FROM document_permanent_delete_queue WHERE id=?").bind(row.id).run();
      purged += 1;
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      await env.DB.prepare("UPDATE document_permanent_delete_queue SET attempts=attempts+1,last_error=? WHERE id=?").bind(detail,row.id).run().catch(() => {});
      console.error("permanent B2 cleanup retry failed", row.id, detail);
    }
  }
  const rows = await env.DB.prepare("SELECT id, owner_id, storage_key FROM documents WHERE deleted_at IS NOT NULL AND purge_at IS NOT NULL AND purge_at <= ? ORDER BY purge_at ASC LIMIT ?").bind(now, Math.min(Math.max(batchSize, 1), 500)).all();
  for (const row of rows.results || []) {
    try {
      await deleteStoredObject(env, row.storage_key);
      await env.DB.prepare("DELETE FROM document_folder_items WHERE document_id=? AND owner_id=?").bind(row.id,row.owner_id).run();
      await env.DB.prepare("DELETE FROM documents WHERE id = ? AND owner_id = ? AND deleted_at IS NOT NULL AND purge_at <= ?").bind(row.id, row.owner_id, now).run();
      purged += 1;
    } catch (error) { console.error("document purge failed", row.id, error); }
  }
  return { skipped: false, purged };
}

const LARGE_UPLOAD_MAX_BYTES = 500 * 1024 * 1024;
const PRESIGN_EXPIRES_SECONDS = 900;

// Signs a PUT URL that the browser can use to send the file straight to B2 (no bytes pass through the Worker).
async function presignB2Put(env, key, expiresSeconds) {
  if (!b2Ready(env)) throw new Error("Backblaze B2 storage is not configured");
  const endpoint = new URL(env.B2_ENDPOINT.startsWith("http") ? env.B2_ENDPOINT : "https://" + env.B2_ENDPOINT);
  const encodedKey = String(key).split("/").map(awsEncode).join("/");
  const canonicalUri = "/" + awsEncode(env.B2_BUCKET_NAME) + "/" + encodedKey;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = dateStamp + "/" + env.B2_REGION + "/s3/aws4_request";
  const params = [
    ["X-Amz-Algorithm", "AWS4-HMAC-SHA256"],
    ["X-Amz-Credential", env.B2_KEY_ID + "/" + scope],
    ["X-Amz-Date", amzDate],
    ["X-Amz-Expires", String(expiresSeconds)],
    ["X-Amz-SignedHeaders", "host"],
  ].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const query = params.map(([k, v]) => awsEncode(k) + "=" + awsEncode(v)).join("&");
  const canonicalRequest = ["PUT", canonicalUri, query, "host:" + endpoint.host + "\n", "host", "UNSIGNED-PAYLOAD"].join("\n");
  const stringToSign = "AWS4-HMAC-SHA256\n" + amzDate + "\n" + scope + "\n" +
    hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalRequest))));
  const dateKey = await hmacSha256(new TextEncoder().encode("AWS4" + env.B2_APPLICATION_KEY), dateStamp);
  const regionKey = await hmacSha256(dateKey, env.B2_REGION);
  const serviceKey = await hmacSha256(regionKey, "s3");
  const signingKey = await hmacSha256(serviceKey, "aws4_request");
  const signature = hex(await hmacSha256(signingKey, stringToSign));
  return endpoint.origin + canonicalUri + "?" + query + "&X-Amz-Signature=" + signature;
}

async function handleLargeUpload(request, env, db, user, path) {
  if (request.method !== "POST") return null;
  if (path !== "/api/documents/large/init" && path !== "/api/documents/large/complete") return null;
  const contentLength = Number(request.headers.get("Content-Length") || 0);
  if (contentLength > 16_384) return responseJson(request, env, { error: "ข้อมูลมีขนาดใหญ่เกินไป" }, 413);
  let body;
  try { body = await request.json(); } catch { return responseJson(request, env, { error: "รูปแบบข้อมูลไม่ถูกต้อง" }, 400); }

  if (path === "/api/documents/large/init") {
    const size = Number(body?.size);
    if (!Number.isSafeInteger(size) || size < 1) return responseJson(request, env, { error: "ขนาดไฟล์ไม่ถูกต้อง" }, 400);
    if (size > LARGE_UPLOAD_MAX_BYTES) return responseJson(request, env, { error: "ไฟล์มีขนาดเกิน 500 MB" }, 413);
    const name = safeName(typeof body?.name === "string" ? body.name : "");
    if (!name) return responseJson(request, env, { error: "ชื่อไฟล์ไม่ถูกต้อง" }, 400);
    const id = uuid();
    const key = `private/${user.id}/${id}`;
    const uploadUrl = await presignB2Put(env, key, PRESIGN_EXPIRES_SECONDS);
    return responseJson(request, env, { id, uploadUrl, expiresIn: PRESIGN_EXPIRES_SECONDS }, 201);
  }

  // complete: the file is already in B2; check it, then record it.
  const id = typeof body?.id === "string" ? body.id : "";
  const digest = typeof body?.sha256 === "string" ? body.sha256.toLowerCase() : "";
  const size = Number(body?.size);
  const name = safeName(typeof body?.name === "string" ? body.name : "");
  if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f]{64}$/.test(digest) || !Number.isSafeInteger(size) || size < 1 || !name) {
    return responseJson(request, env, { error: "ข้อมูลการอัปโหลดไม่ครบถ้วน" }, 400);
  }
  const key = `private/${user.id}/${id}`;
  await verifyB2Credentials(env);
  const head = await b2Request(env, "HEAD", key, null, null);
  if (!head.ok) return responseJson(request, env, { error: "ไม่พบไฟล์ที่อัปโหลดในพื้นที่จัดเก็บ", code: "B2_OBJECT_MISSING" }, 404);
  if (Number(head.headers.get("Content-Length")) !== size) return responseJson(request, env, { error: "ขนาดไฟล์ที่อัปโหลดไม่ตรงกับที่แจ้งไว้" }, 409);
  const sample = await b2Request(env, "GET", key, null, null, "bytes=0-15");
  if (!sample.ok) throw await b2ResponseError(sample, "read");
  const bytes = new Uint8Array(await sample.arrayBuffer());
  // Office files are zip archives whose contents must be inspected in full; keep those under the 25 MB path.
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    await deleteStoredObject(env, key).catch(() => {});
    return responseJson(request, env, { error: "ไฟล์ Office ขนาดใหญ่กว่า 25 MB ยังไม่รองรับ" }, 415);
  }
  let detected;
  try { detected = await classifyFile({ name, size, type: "" }, bytes); } catch (error) {
    await deleteStoredObject(env, key).catch(() => {});
    return responseJson(request, env, { error: error.message }, 415);
  }
  const duplicate = await db.prepare(
    "SELECT id FROM documents WHERE owner_id = ? AND sha256 = ? AND deleted_at IS NULL LIMIT 1",
  ).bind(user.id, digest).first();
  if (duplicate) {
    await deleteStoredObject(env, key).catch(() => {});
    return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว", duplicateId: duplicate.id }, 409);
  }
  const now = new Date().toISOString();
  try {
    await db.prepare(
      `INSERT INTO documents
       (id, owner_id, name, original_name, kind, mime_type, size_bytes, sha256, storage_key, pinned, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
    ).bind(id, user.id, name, name, detected.kind, detected.mime, size, digest, key, now, now).run();
  } catch (error) {
    await deleteStoredObject(env, key).catch(() => {});
    if (String(error).includes("UNIQUE")) return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว" }, 409);
    return responseJson(request, env, { error: "อัปโหลดไฟล์แล้ว แต่บันทึกข้อมูลเอกสารไม่สำเร็จ", code: "DOCUMENT_METADATA_FAILED" }, 503);
  }
  const row = await db.prepare("SELECT documents.*,NULL AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id, user.id).first();
  return responseJson(request, env, { document: documentDto(row) }, 201);
}

async function readBoundedRequestBody(request, maxBytes) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel("request body exceeds upload limit").catch(() => {});
        throw new Error("ขนาดข้อมูลอัปโหลดเกินกำหนด");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const result = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function verifyBackofficeOwner(user) {
  // getAuthenticatedUser() has already validated this bearer session against
  // the AUTH_DB binding, which is the same D1 database used by the auth Worker.
  // Do not call /api/auth/owner/overview here: that endpoint also loads site
  // analytics and can fail independently, incorrectly blocking storage admin.
  return Boolean(user?.email && String(user.email).trim().toLowerCase() === "s2mtha16@gmail.com");
}

async function handleBackofficeStorageRequest(request, env, user) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (!path.startsWith("/api/admin/storage")) return null;
  if (!user) return responseJson(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  if (!verifyBackofficeOwner(user)) {
    return responseJson(request, env, { error: "ไม่มีสิทธิ์เข้าถึงข้อมูลหลังบ้าน" }, 403);
  }
  if (!env.DB) return responseJson(request, env, { error: "ฐานข้อมูลยังไม่พร้อม" }, 503);

  if (path === "/api/admin/storage" && request.method === "GET") {
    const storagePromise = getB2StorageUsage(env)
      .then(storage => ({ storage, error: null }))
      .catch(error => ({ storage: null, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) }));
    const databasePromise = (async () => {
      try {
        const [totals, kinds, folders, largest, duplicates, allNames, queue] = await Promise.all([
          env.DB.prepare("SELECT COUNT(*) AS total, SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS active, SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trashed, COALESCE(SUM(CASE WHEN deleted_at IS NULL THEN size_bytes ELSE 0 END),0) AS active_bytes, COALESCE(SUM(CASE WHEN deleted_at IS NOT NULL THEN size_bytes ELSE 0 END),0) AS trash_bytes, COALESCE(SUM(size_bytes),0) AS all_bytes, COALESCE(AVG(CASE WHEN deleted_at IS NULL THEN size_bytes END),0) AS average_bytes, COALESCE(MAX(CASE WHEN deleted_at IS NULL THEN size_bytes END),0) AS largest_bytes FROM documents").first(),
          env.DB.prepare("SELECT kind,COUNT(*) AS files,COALESCE(SUM(size_bytes),0) AS bytes FROM documents WHERE deleted_at IS NULL GROUP BY kind ORDER BY bytes DESC").all(),
          env.DB.prepare("SELECT f.id,f.name,COUNT(d.id) AS files,COALESCE(SUM(d.size_bytes),0) AS bytes FROM document_folders f LEFT JOIN document_folder_items i ON i.folder_id=f.id AND i.owner_id=f.owner_id LEFT JOIN documents d ON d.id=i.document_id AND d.owner_id=i.owner_id AND d.deleted_at IS NULL GROUP BY f.id ORDER BY bytes DESC").all(),
          env.DB.prepare("SELECT d.id,d.owner_id,d.name,d.kind,d.mime_type,d.size_bytes,d.storage_key,d.sha256,d.created_at,d.updated_at,d.deleted_at,d.purge_at,(SELECT f.name FROM document_folder_items i JOIN document_folders f ON f.id=i.folder_id AND f.owner_id=i.owner_id WHERE i.document_id=d.id AND i.owner_id=d.owner_id LIMIT 1) AS folder_name FROM documents d WHERE d.deleted_at IS NULL ORDER BY d.size_bytes DESC LIMIT 50").all(),
          env.DB.prepare("SELECT sha256,COUNT(*) AS copies,COALESCE(SUM(size_bytes),0) AS bytes,GROUP_CONCAT(name,' | ') AS names FROM documents WHERE deleted_at IS NULL GROUP BY sha256 HAVING COUNT(*)>1 ORDER BY bytes DESC LIMIT 50").all(),
          env.DB.prepare("SELECT name,size_bytes,deleted_at FROM documents").all(),
          env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='document_permanent_delete_queue'").first(),
        ]);
        const queueTable = queue?.name ? await env.DB.prepare("SELECT COUNT(*) AS pending,COALESCE(SUM(attempts),0) AS attempts,MAX(created_at) AS oldest_created_at,MAX(last_error) AS last_error FROM document_permanent_delete_queue").first() : null;
        const extensionMap = new Map();
        for (const row of allNames.results || []) {
          const name = String(row.name || "");
          const dot = name.lastIndexOf(".");
          const ext = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "(ไม่มีนามสกุล)";
          const current = extensionMap.get(ext) || { extension: ext, files: 0, bytes: 0, trashed: 0 };
          current.files += 1;
          current.bytes += Math.max(0, Number(row.size_bytes) || 0);
          if (row.deleted_at) current.trashed += 1;
          extensionMap.set(ext, current);
        }
        return { database: {
          totals: totals || {}, kinds: kinds.results || [],
          extensions: Array.from(extensionMap.values()).sort((a,b) => b.bytes-a.bytes),
          folders: folders.results || [], largest: largest.results || [],
          duplicates: duplicates.results || [], deleteQueue: queueTable,
        }, error: null };
      } catch (error) {
        return { database: null, error: (error instanceof Error ? error.message : String(error)).slice(0, 300) };
      }
    })();
    const [storageResult, databaseResult] = await Promise.all([storagePromise, databasePromise]);
    return responseJson(request, env, {
      measuredAt: new Date().toISOString(),
      storage: storageResult.storage,
      storageError: storageResult.error,
      database: databaseResult.database,
      databaseError: databaseResult.error,
    });
  }

  if (path === "/api/admin/storage/objects" && request.method === "GET") {
    try {
      const credentials = await verifyB2Credentials(env);
      const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get("limit") || 200)));
      const startFileName = url.searchParams.get("startFileName") || null;
      const startFileId = url.searchParams.get("startFileId") || null;
      const page = await b2NativeRequest(env, "b2_list_file_versions", {
        bucketId: credentials.bucketId, maxFileCount: limit, startFileName, startFileId,
      });
      const versions = page.files || [];
      const keys = [...new Set(versions.map(file => file.fileName).filter(Boolean))];
      let matches = [];
      if (keys.length) {
        const placeholders = keys.map(() => "?").join(",");
        const rows = await env.DB.prepare("SELECT id,owner_id,name,kind,mime_type,size_bytes,storage_key,sha256,created_at,updated_at,deleted_at,purge_at FROM documents WHERE storage_key IN ("+placeholders+")").bind(...keys).all();
        matches = rows.results || [];
      }
      const byKey = new Map(matches.map(row => [row.storage_key,row]));
      return responseJson(request, env, {
        objects: versions.map(file => {
          const doc = byKey.get(file.fileName) || null;
          return {
            key: file.fileName, fileId: file.fileId, action: file.action,
            sizeBytes: Math.max(0, Number(file.contentLength) || 0),
            contentType: file.contentType || null, uploadTimestamp: file.uploadTimestamp || null,
            sha1: file.contentSha1 || null, matchedDocument: doc,
          };
        }),
        next: page.nextFileName && page.nextFileId ? { startFileName: page.nextFileName, startFileId: page.nextFileId } : null,
        isTruncated: Boolean(page.nextFileName && page.nextFileId),
      });
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      return responseJson(request, env, { error: "อ่านรายการ Object ใน B2 ไม่สำเร็จ", detail }, 502);
    }
  }

  if (path === "/api/admin/storage/documents" && request.method === "GET") {
    const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 100)));
    const offset = Math.max(0, Math.min(1_000_000, Number(url.searchParams.get("offset") || 0)));
    const rows = await env.DB.prepare("SELECT d.id,d.owner_id,d.name,d.original_name,d.kind,d.mime_type,d.size_bytes,d.sha256,d.storage_key,d.pinned,d.created_at,d.updated_at,d.deleted_at,d.purge_at,(SELECT f.name FROM document_folder_items i JOIN document_folders f ON f.id=i.folder_id AND f.owner_id=i.owner_id WHERE i.document_id=d.id AND i.owner_id=d.owner_id LIMIT 1) AS folder_name FROM documents d ORDER BY d.deleted_at IS NOT NULL ASC,d.updated_at DESC LIMIT ? OFFSET ?").bind(limit + 1, offset).all();
    const items = rows.results || [];
    return responseJson(request, env, { documents: items.slice(0,limit), nextOffset: items.length > limit ? offset + limit : null, totalReturned: Math.min(items.length,limit) });
  }
  return responseJson(request, env, { error: "ไม่รองรับคำขอนี้" }, 405);
}

async function handleDocumentRequest(request, env, user) {
  const url = new URL(request.url);
  const path = url.pathname;
  const requestId = request.headers.get("CF-Ray") || crypto.randomUUID();
  if (!path.startsWith("/api/documents") && !path.startsWith("/api/folders") && !path.startsWith("/api/admin/storage")) return null;
  if (path.startsWith("/api/admin/storage")) return handleBackofficeStorageRequest(request, env, user);

  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: corsHeaders(request, env) });
  if (!user) return responseJson(request, env, { error: "กรุณาเข้าสู่ระบบใหม่" }, 401);
  if (!env.DB) {
    return responseJson(request, env, { error: "ฐานข้อมูลยังไม่พร้อม" }, 503);
  }

  const db = env.DB;
  await ensureFolderSchema(db);
  const needsObjectStorage = (path === "/api/documents" && request.method === "POST") || path.endsWith("/content") || path.endsWith("/permanent");
  if (needsObjectStorage && !b2Ready(env)) {
    return responseJson(request, env, { error: "ระบบจัดเก็บไฟล์ยังไม่พร้อม กรุณาตรวจสอบการตั้งค่า Backblaze B2" }, 503);
  }
  const now = new Date().toISOString();

  if (path === "/api/documents/storage" && request.method === "GET") {
    try {
      return responseJson(request, env, await getB2StorageUsage(env));
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).slice(0, 300);
      console.error("b2_storage_usage_failed", { requestId, error: detail });
      const friendlyError = detail.includes("listFiles")
        ? "Application Key ของ B2 ยังไม่มีสิทธิ listFiles จึงอ่านพื้นที่ไม่ได้"
        : detail.toLowerCase().includes("bucket")
          ? "Application Key ของ B2 ไม่มีสิทธิ์เข้าถึง bucket ที่ตั้งค่าไว้"
          : detail.includes("failed (")
            ? "Backblaze B2 ปฏิเสธคำขอ: " + detail
            : "อ่านข้อมูลพื้นที่จาก Backblaze B2 ไม่สำเร็จ: " + detail;
      return responseJson(request, env, {
        error: friendlyError,
        code: "B2_STORAGE_USAGE_FAILED",
        requestId,
      }, 502);
    }
  }

  if (path === "/api/documents/order" && request.method === "GET") {
    const rows = await db.prepare("SELECT document_id FROM document_order WHERE owner_id=? ORDER BY position").bind(user.id).all();
    return responseJson(request, env, { order: (rows.results || []).map((r) => r.document_id) });
  }
  if (path === "/api/documents/order" && request.method === "PUT") {
    const body = await request.json().catch(() => null);
    if (!Array.isArray(body?.order)) return responseJson(request, env, { error: "รูปแบบลำดับไม่ถูกต้อง" }, 400);
    const ids = [...new Set(body.order.filter((x) => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)))].slice(0, 5000);
    await db.prepare("DELETE FROM document_order WHERE owner_id=?").bind(user.id).run();
    for (let start = 0; start < ids.length; start += 90) {
      await db.batch(ids.slice(start, start + 90).map((id, i) => db.prepare("INSERT INTO document_order (owner_id, document_id, position) VALUES (?,?,?)").bind(user.id, id, start + i)));
    }
    return responseJson(request, env, { order: ids });
  }
  if (path === "/api/folders" && request.method === "GET") {
    const rows = await db.prepare("SELECT f.*,(SELECT COUNT(*) FROM document_folder_items i JOIN documents d ON d.id=i.document_id WHERE i.folder_id=f.id AND i.owner_id=f.owner_id AND d.deleted_at IS NULL) AS file_count FROM document_folders f WHERE f.owner_id=? ORDER BY f.name COLLATE NOCASE").bind(user.id).all();
    return responseJson(request, env, { folders: (rows.results || []).map(folderDto) });
  }
  if (path === "/api/folders" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    const name = typeof body?.name === "string" ? safeName(body.name) : "";
    const color = typeof body?.color === "string" && /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : "#D69A36";
    const icon = typeof body?.icon === "string" && /^[a-z0-9-]{1,40}$/.test(body.icon) ? body.icon : "folder";
    if (!name) return responseJson(request, env, { error: "กรุณาระบุชื่อโฟลเดอร์" }, 400);
    const id = uuid();
    await db.prepare("INSERT INTO document_folders(id,owner_id,name,color,icon,created_at,updated_at) VALUES(?,?,?,?,?,?,?)").bind(id,user.id,name,color,icon,now,now).run();
    return responseJson(request, env, { folder: folderDto({ id,name,color,icon,file_count:0,created_at:now,updated_at:now }) }, 201);
  }
  const folderMatch = path.match(/^\/api\/folders\/([0-9a-f-]{36})$/i);
  if (folderMatch) {
    const folderId = folderMatch[1];
    const folder = await db.prepare("SELECT * FROM document_folders WHERE id=? AND owner_id=?").bind(folderId,user.id).first();
    if (!folder) return responseJson(request, env, { error: "ไม่พบโฟลเดอร์" }, 404);
    if (request.method === "PATCH") {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object" || Array.isArray(body)) return responseJson(request,env,{error:"ข้อมูลไม่ถูกต้อง"},400);
      const updates=[], values=[];
      if (Object.hasOwn(body,"name")) { const name=typeof body.name==="string"?safeName(body.name):""; if(!name)return responseJson(request,env,{error:"ชื่อโฟลเดอร์ไม่ถูกต้อง"},400); updates.push("name=?"); values.push(name); }
      if (Object.hasOwn(body,"color")) { if(typeof body.color!=="string"||!/^#[0-9a-f]{6}$/i.test(body.color))return responseJson(request,env,{error:"สีไม่ถูกต้อง"},400); updates.push("color=?"); values.push(body.color); }
      if (Object.hasOwn(body,"icon")) { if(typeof body.icon!=="string"||!/^[a-z0-9-]{1,40}$/.test(body.icon))return responseJson(request,env,{error:"ไอคอนไม่ถูกต้อง"},400); updates.push("icon=?"); values.push(body.icon); }
      if (!updates.length)return responseJson(request,env,{error:"ไม่มีข้อมูลที่ต้องการแก้ไข"},400);
      updates.push("updated_at=?"); values.push(now,folderId,user.id);
      await db.prepare("UPDATE document_folders SET "+updates.join(",")+" WHERE id=? AND owner_id=?").bind(...values).run();
      const updated=await db.prepare("SELECT f.*,(SELECT COUNT(*) FROM document_folder_items i JOIN documents d ON d.id=i.document_id WHERE i.folder_id=f.id AND i.owner_id=f.owner_id AND d.deleted_at IS NULL) AS file_count FROM document_folders f WHERE f.id=? AND f.owner_id=?").bind(folderId,user.id).first();
      return responseJson(request,env,{folder:folderDto(updated)});
    }
    if (request.method === "DELETE") {
      await db.batch([
        db.prepare("DELETE FROM document_folder_items WHERE folder_id=? AND owner_id=?").bind(folderId,user.id),
        db.prepare("DELETE FROM document_folders WHERE id=? AND owner_id=?").bind(folderId,user.id)
      ]);
      return responseJson(request,env,{ok:true});
    }
    return responseJson(request,env,{error:"ไม่รองรับคำขอนี้"},405);
  }

  if (path === "/api/documents/stats" && request.method === "GET") {
    const cutoff = new Date(Date.now() - 7 * 86400000).toISOString();
    const [row, activeNames, trashNames] = await Promise.all([
      db.prepare("SELECT SUM(CASE WHEN deleted_at IS NULL THEN 1 ELSE 0 END) AS total_count,SUM(CASE WHEN deleted_at IS NULL AND pinned=1 THEN 1 ELSE 0 END) AS pinned_count,SUM(CASE WHEN deleted_at IS NULL AND updated_at>=? THEN 1 ELSE 0 END) AS recent_count,SUM(CASE WHEN deleted_at IS NOT NULL THEN 1 ELSE 0 END) AS trash_count FROM documents WHERE owner_id=?").bind(cutoff,user.id).first(),
      db.prepare("SELECT name FROM documents WHERE owner_id=? AND deleted_at IS NULL").bind(user.id).all(),
      db.prepare("SELECT name FROM documents WHERE owner_id=? AND deleted_at IS NOT NULL").bind(user.id).all(),
    ]);
    const countExtensions = (rows) => {
      const counts = new Map();
      for (const item of rows.results || []) {
        const name = String(item.name || "");
        const dot = name.lastIndexOf(".");
        const ext = dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLocaleLowerCase("en-US") : "ไม่มีนามสกุล";
        counts.set(ext, (counts.get(ext) || 0) + 1);
      }
      return Array.from(counts, ([extension, count]) => ({ extension, count }))
        .sort((a, b) => b.count - a.count || a.extension.localeCompare(b.extension, "en"));
    };
    return responseJson(request,env,{
      total:Number(row?.total_count||0),
      pinned:Number(row?.pinned_count||0),
      recent:Number(row?.recent_count||0),
      trash:Number(row?.trash_count||0),
      extensions:countExtensions(activeNames),
      trashExtensions:countExtensions(trashNames),
    });
  }

  if (path === "/api/documents" && request.method === "GET") {
    const includeDeleted = url.searchParams.get("trash") === "1";
    const limit = Math.min(Math.max(Number(url.searchParams.get("limit") || 100), 1), 500);
    const cursor = url.searchParams.get("before") || null;
    const rows = await db.prepare(
      `SELECT documents.*,(SELECT folder_id FROM document_folder_items i WHERE i.document_id=documents.id AND i.owner_id=documents.owner_id) AS folder_id FROM documents WHERE owner_id = ? AND ${includeDeleted ? "deleted_at IS NOT NULL" : "deleted_at IS NULL"}
       AND (? IS NULL OR created_at < ?) ORDER BY created_at DESC, id DESC LIMIT ?`,
    ).bind(user.id, cursor, cursor, limit).all();
    return responseJson(request, env, { documents: (rows.results || []).map(documentDto) });
  }

  if (path === "/api/documents" && request.method === "POST") {
    const windowStartedAt = Math.floor(Date.now() / 600000) * 600000;
    const uploadLimit = await db.prepare(
      "INSERT INTO document_upload_limits(owner_id,window_started_at,attempts) VALUES(?,?,1) ON CONFLICT(owner_id,window_started_at) DO UPDATE SET attempts=attempts+1 RETURNING attempts"
    ).bind(user.id, windowStartedAt).first();
    if (Number(uploadLimit?.attempts || 0) > 40) {
      const retryAfter = Math.max(1, Math.ceil((windowStartedAt + 600000 - Date.now()) / 1000));
      const response = responseJson(request, env, { error: "อัปโหลดถี่เกินไป กรุณารอสักครู่แล้วลองใหม่" }, 429);
      const headers = new Headers(response.headers);
      headers.set("Retry-After", String(retryAfter));
      return new Response(response.body, { status: 429, headers });
    }
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > MAX_FILE_BYTES + 128 * 1024) return responseJson(request, env, { error: "ไฟล์มีขนาดเกิน 25 MB" }, 413);
    let form;
    try {
      const bodyBytes = await readBoundedRequestBody(request, MAX_FILE_BYTES + 128 * 1024);
      const boundedRequest = new Request(request.url, { method: "POST", headers: request.headers, body: bodyBytes });
      form = await boundedRequest.formData();
    } catch (error) {
      const tooLarge = error instanceof Error && error.message.includes("เกินกำหนด");
      return responseJson(request, env, { error: tooLarge ? "ไฟล์มีขนาดเกิน 25 MB" : "รูปแบบข้อมูลอัปโหลดไม่ถูกต้อง" }, tooLarge ? 413 : 400);
    }
    const file = form.get("file");
    if (!(file instanceof File)) return responseJson(request, env, { error: "ไม่พบไฟล์ที่ต้องการอัปโหลด" }, 400);
    if (file.size < 1) return responseJson(request, env, { error: "ไม่สามารถอัปโหลดไฟล์ว่างได้" }, 400);
    if (file.size > MAX_FILE_BYTES) return responseJson(request, env, { error: "ไฟล์มีขนาดเกิน 25 MB" }, 413);

    const name = safeName(typeof form.get("name") === "string" ? form.get("name") : file.name);
    if (!name) return responseJson(request, env, { error: "ชื่อไฟล์ไม่ถูกต้อง" }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    let detected;
    try { detected = await classifyFile(file, bytes); } catch (error) {
      return responseJson(request, env, { error: error.message }, 415);
    }
    const digest = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)))
      .map(value => value.toString(16).padStart(2, "0")).join("");
    const duplicate = await db.prepare(
      "SELECT id FROM documents WHERE owner_id = ? AND sha256 = ? AND deleted_at IS NULL LIMIT 1",
    ).bind(user.id, digest).first();
    if (duplicate) return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว", duplicateId: duplicate.id }, 409);

    const id = uuid();
    const key = `private/${user.id}/${id}`;
    let uploadStage = "storage";
    console.log("document_upload_validated", { requestId, size: file.size, kind: detected.kind });
    let objectUploaded = false;
    try {
      await putStoredObject(env, key, bytes, { contentType: detected.mime });
      objectUploaded = true;
      uploadStage = "metadata";
      await db.prepare(
        `INSERT INTO documents
         (id, owner_id, name, original_name, kind, mime_type, size_bytes, sha256, storage_key, pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      ).bind(id, user.id, name, safeName(file.name), detected.kind, detected.mime, file.size, digest, key, now, now).run();
    } catch (error) {
      if (objectUploaded) {
        await deleteStoredObject(env, key).catch((cleanupError) => console.error("document_upload_cleanup_failed", { requestId, error: cleanupError instanceof Error ? cleanupError.message : String(cleanupError) }));
      }
      if (String(error).includes("UNIQUE")) {
        return responseJson(request, env, { error: "มีไฟล์เนื้อหาเดียวกันอยู่ในคลังแล้ว" }, 409);
      }
      console.error("document_upload_failed", { requestId, stage: uploadStage, error: error instanceof Error ? error.message : String(error) });
      return responseJson(request, env, {
        error: uploadStage === "storage" ? "ส่งไฟล์ไปยังพื้นที่จัดเก็บไม่สำเร็จ (Backblaze B2)" : "อัปโหลดไฟล์แล้ว แต่บันทึกข้อมูลเอกสารไม่สำเร็จ",
        code: uploadStage === "storage" ? "B2_UPLOAD_FAILED" : "DOCUMENT_METADATA_FAILED",
        requestId,
      }, uploadStage === "storage" ? 502 : 503);
    }
    const row = await db.prepare("SELECT documents.*,NULL AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
    console.log("document_upload_completed", { requestId, size: file.size, kind: detected.kind });
    return responseJson(request, env, { document: documentDto(row), requestId }, 201);
  }

  const largeResponse = await handleLargeUpload(request, env, db, user, path);
  if (largeResponse) return largeResponse;

  const match = path.match(/^\/api\/documents\/([0-9a-f-]{36})(?:\/(restore|permanent|content))?$/i);
  if (!match) return responseJson(request, env, { error: "ไม่พบเส้นทางนี้" }, 404);
  const [, id, action] = match;
  const row = await ownedDocument(db, user.id, id, action === "restore" || action === "permanent");
  if (!row) return responseJson(request, env, { error: "ไม่พบเอกสาร" }, 404);

  if (action === "content" && request.method === "GET") {
    if (row.deleted_at) return responseJson(request, env, { error: "เอกสารอยู่ในถังขยะ" }, 410);
    const requestedRange = request.headers.get("Range");
    // Accept only one bounded byte range. Reject malformed or multi-range requests.
    if (requestedRange && !/^bytes=(?:\d+-\d*|-\d+)$/i.test(requestedRange.trim())) {
      return responseJson(request, env, { error: "ช่วงข้อมูลไฟล์ไม่ถูกต้อง" }, 416);
    }
    const object = await getStoredObject(env, row.storage_key, requestedRange || undefined);
    if (!object) return responseJson(request, env, { error: "ไม่พบไฟล์ในพื้นที่จัดเก็บ" }, 404);
    const inline = row.kind === "PDF" || row.kind === "รูปภาพ";
    const headers = new Headers(corsHeaders(request, env));
    headers.set("Content-Type", row.mime_type);
    headers.set("Accept-Ranges", object.acceptRanges || "bytes");
    if (object.contentRange) headers.set("Content-Range", object.contentRange);
    if (object.status === 416) headers.set("Content-Range", `bytes */${Number(row.size_bytes || 0)}`);
    headers.set("Content-Length", String(object.size));
    headers.set("Content-Disposition", contentDisposition(row.name, inline));
    headers.set("Cache-Control", "private, no-store");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    headers.set("Referrer-Policy", "no-referrer");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    return new Response(object.body, { status: object.status, headers });
  }

  if (action === "restore" && request.method === "POST") {
    if (!row.deleted_at) return responseJson(request, env, { error: "เอกสารนี้ยังไม่ได้อยู่ในถังขยะ" }, 409);
    await db.prepare("UPDATE documents SET deleted_at=NULL,purge_at=NULL,updated_at=? WHERE id=? AND owner_id=?")
      .bind(now, id, user.id).run();
    return responseJson(request, env, { ok: true });
  }

  if (action === "permanent" && request.method === "DELETE") {
    if (!row.deleted_at) return responseJson(request, env, { error: "ต้องย้ายเอกสารไปถังขยะก่อนลบถาวร" }, 409);
    // Make the document unreachable from every library listing before touching B2.
    // A B2 API hiccup must never resurrect a permanently deleted document.
    await db.prepare("CREATE TABLE IF NOT EXISTS document_permanent_delete_queue (id TEXT PRIMARY KEY, owner_id TEXT NOT NULL, storage_key TEXT NOT NULL, created_at TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, last_error TEXT)").run();
    await db.prepare("INSERT OR IGNORE INTO document_permanent_delete_queue(id,owner_id,storage_key,created_at) VALUES(?,?,?,?)").bind(id,user.id,row.storage_key,now).run();
    await db.prepare("DELETE FROM document_folder_items WHERE document_id=? AND owner_id=?").bind(id,user.id).run();
    await db.prepare("DELETE FROM documents WHERE id=? AND owner_id=? AND deleted_at IS NOT NULL").bind(id,user.id).run();
    const stillExists = await db.prepare("SELECT id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
    if (stillExists) return responseJson(request, env, { error: "ลบรายการออกจากคลังไม่สำเร็จ กรุณาลองอีกครั้ง" }, 500);
    try {
      await deleteStoredObject(env, row.storage_key);
      await db.prepare("DELETE FROM document_permanent_delete_queue WHERE id=?").bind(id).run();
      return responseJson(request, env, { ok: true, storageCleanupPending: false });
    } catch (error) {
      const detail = (error instanceof Error ? error.message : String(error)).slice(0, 500);
      await db.prepare("UPDATE document_permanent_delete_queue SET attempts=attempts+1,last_error=? WHERE id=?").bind(detail,id).run().catch(() => {});
      console.error("permanent B2 cleanup queued", { requestId, id, error: detail });
      return responseJson(request, env, { ok: true, storageCleanupPending: true, message: "นำไฟล์ออกจากคลังแล้ว แต่ B2 ยังลบไม่สำเร็จ ระบบจะลองลบซ้ำอัตโนมัติ" });
    }
  }

  if (!action && request.method === "PATCH") {
    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 16_384) return responseJson(request, env, { error: "ข้อมูลมีขนาดใหญ่เกินไป" }, 413);
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object" || Array.isArray(body)) return responseJson(request, env, { error: "ข้อมูลไม่ถูกต้อง" }, 400);
    const updates = [];
    const values = [];
    if (Object.hasOwn(body, "name")) {
      if (typeof body.name !== "string" || !safeName(body.name)) return responseJson(request, env, { error: "ชื่อเอกสารไม่ถูกต้อง" }, 400);
      updates.push("name=?"); values.push(safeName(body.name));
    }
    if (Object.hasOwn(body, "pinned")) {
      if (typeof body.pinned !== "boolean") return responseJson(request, env, { error: "สถานะปักหมุดไม่ถูกต้อง" }, 400);
      updates.push("pinned=?"); values.push(body.pinned ? 1 : 0);
    }
    if (Object.hasOwn(body, "folderId")) {
      if (body.folderId !== null && typeof body.folderId !== "string") return responseJson(request,env,{error:"โฟลเดอร์ไม่ถูกต้อง"},400);
      if (body.folderId) {
        const target = await db.prepare("SELECT id FROM document_folders WHERE id=? AND owner_id=?").bind(body.folderId,user.id).first();
        if (!target) return responseJson(request,env,{error:"ไม่พบโฟลเดอร์ปลายทาง"},404);
      }
      // Keep the folder association change atomic: a failed insert must not
      // leave the document unexpectedly detached from its current folder.
      const statements = [
        db.prepare("DELETE FROM document_folder_items WHERE document_id=? AND owner_id=?").bind(id,user.id),
      ];
      if (body.folderId) {
        statements.push(
          db.prepare("INSERT INTO document_folder_items(document_id,folder_id,owner_id,created_at) VALUES(?,?,?,?)").bind(id,body.folderId,user.id,now)
        );
      }
      statements.push(
        db.prepare("UPDATE documents SET updated_at=? WHERE id=? AND owner_id=? AND deleted_at IS NULL").bind(now,id,user.id)
      );
      await db.batch(statements);
    }
    if (!updates.length) {
      const current = await db.prepare("SELECT documents.*,(SELECT folder_id FROM document_folder_items i WHERE i.document_id=documents.id AND i.owner_id=documents.owner_id) AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
      return responseJson(request,env,{document:documentDto(current)});
    }
    updates.push("updated_at=?"); values.push(now, id, user.id);
    await db.prepare(`UPDATE documents SET ${updates.join(",")} WHERE id=? AND owner_id=? AND deleted_at IS NULL`).bind(...values).run();
    const updated = await db.prepare("SELECT documents.*,(SELECT folder_id FROM document_folder_items i WHERE i.document_id=documents.id AND i.owner_id=documents.owner_id) AS folder_id FROM documents WHERE id=? AND owner_id=?").bind(id,user.id).first();
    return responseJson(request, env, { document: documentDto(updated) });
  }

  if (!action && request.method === "DELETE") {
    if (row.deleted_at) return responseJson(request, env, { error: "เอกสารอยู่ในถังขยะแล้ว" }, 409);
    const purgeAt = new Date(Date.now() + TRASH_RETENTION_DAYS * 86400000).toISOString();
    await db.prepare("UPDATE documents SET pinned=0,deleted_at=?,purge_at=?,updated_at=? WHERE id=? AND owner_id=?")
      .bind(now, purgeAt, now, id, user.id).run();
    return responseJson(request, env, { ok: true, purgeAt });
  }

  return responseJson(request, env, { error: "ไม่รองรับคำขอนี้" }, 405);
}

export { handleDocumentRequest, purgeExpiredDocuments, classifyFile, inspectZipArchive, readBoundedRequestBody, inspectXlsxSafety, putStoredObject, getStoredObject, deleteStoredObject, getB2StorageUsage };