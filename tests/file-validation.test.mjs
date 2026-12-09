import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { classifyFile, inspectZipArchive, readBoundedRequestBody } from "../worker/documents.js";

function makeZip(entries) {
  const localParts = [];
  const centralParts = [];
  let localOffset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const rawData = Buffer.from(entry.data || "");
    const method = entry.method ?? 0;
    const data = method === 8 ? deflateRawSync(rawData) : rawData;
    const compressedSize = entry.compressedSize ?? data.length;
    const uncompressedSize = entry.uncompressedSize ?? rawData.length;
    const flags = entry.flags || 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(flags, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(compressedSize, 18);
    local.writeUInt32LE(uncompressedSize, 22);
    local.writeUInt16LE(name.length, 26);
    localParts.push(local, name, data);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(flags, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(compressedSize, 20);
    central.writeUInt32LE(uncompressedSize, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt32LE(localOffset, 42);
    centralParts.push(central, name);
    localOffset += local.length + name.length + data.length;
  }
  const localBytes = Buffer.concat(localParts);
  const centralBytes = Buffer.concat(centralParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(localBytes.length, 16);
  return new Uint8Array(Buffer.concat([localBytes, centralBytes, end]));
}

const docxEntries = [
  { name: "[Content_Types].xml", data: "<Types/>" },
  { name: "word/document.xml", data: "<document/>" },
];

test("accepts a structurally valid macro-free DOCX archive", async () => {
  const result = await classifyFile({ name: "report.docx" }, makeZip(docxEntries));
  assert.deepEqual(result, {
    kind: "Word",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
});

test("accepts XLSX only when required workbook entries exist", async () => {
  const bytes = makeZip([
    { name: "[Content_Types].xml", data: "<Types/>" },
    { name: "xl/workbook.xml", data: "<workbook/>" },
  ]);
  assert.equal((await classifyFile({ name: "sheet.xlsx" }, bytes)).kind, "Excel");
  assert.equal((await classifyFile({ name: "sheet.xlxs" }, bytes)).kind, "Excel");
});

test("rejects malformed OOXML ZIP archives", async () => {
  await assert.rejects(classifyFile({ name: "broken.docx" }, new Uint8Array([0x50, 0x4b, 0x03, 0x04])));
});

test("rejects ZIP entries with traversal paths", () => {
  assert.throws(() => inspectZipArchive(makeZip([
    { name: "../payload.txt", data: "x" },
  ])), /เส้นทางไฟล์ที่ไม่ปลอดภัย/);
});

test("rejects encrypted ZIP entries", () => {
  assert.throws(() => inspectZipArchive(makeZip([
    { name: "secret.txt", data: "x", flags: 1 },
  ])), /เข้ารหัส/);
});

test("rejects suspicious compression ratios before preview libraries expand archives", () => {
  assert.throws(() => inspectZipArchive(makeZip([
    { name: "word/document.xml", data: "1234567890", compressedSize: 10, uncompressedSize: 2010 },
  ])), /อัตราการบีบอัด/);
});

test("rejects ZIP entries exceeding the per-entry expansion limit", () => {
  assert.throws(() => inspectZipArchive(makeZip([
    { name: "large.bin", data: "x", compressedSize: 1, uncompressedSize: 50 * 1024 * 1024 + 1 },
  ])), /ขนาดหลังคลายเกินกำหนด/);
});

test("rejects macro-enabled OOXML even when the extension is DOCX", async () => {
  const bytes = makeZip([
    ...docxEntries,
    { name: "word/vbaProject.bin", data: "macro" },
  ]);
  await assert.rejects(classifyFile({ name: "macro.docx" }, bytes), /ชนิดไฟล์ไม่ตรง/);
});

test("continues to reject executable signatures regardless of file extension", async () => {
  await assert.rejects(classifyFile({ name: "photo.jpg" }, new Uint8Array([0x4d, 0x5a, 0x90, 0x00])));
});


function requestFromChunks(chunks) {
  let index = 0;
  const body = new ReadableStream({
    pull(controller) {
      if (index < chunks.length) controller.enqueue(new Uint8Array(chunks[index++]));
      else controller.close();
    },
  });
  return new Request("https://archive.test/api/documents", { method: "POST", body, duplex: "half" });
}

test("reads multipart bodies that stay within the configured byte limit", async () => {
  const body = await readBoundedRequestBody(requestFromChunks([[1, 2], [3, 4, 5]]), 5);
  assert.deepEqual(Array.from(body), [1, 2, 3, 4, 5]);
});

test("stops reading a streamed multipart body as soon as it exceeds the limit", async () => {
  await assert.rejects(
    readBoundedRequestBody(requestFromChunks([[1, 2, 3], [4, 5, 6]]), 5),
    /เกินกำหนด/,
  );
});


function makeXlsx(sheetXml = "<worksheet><sheetData><row r=\"1\"><c r=\"A1\"><v>1</v></c></row></sheetData></worksheet>", workbookXml = "<workbook><sheets><sheet name=\"Sheet1\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>", extra = []) {
  return makeZip([
    { name: "[Content_Types].xml", data: "<Types/>", method: 8 },
    { name: "xl/workbook.xml", data: workbookXml, method: 8 },
    { name: "xl/worksheets/sheet1.xml", data: sheetXml, method: 8 },
    ...extra,
  ]);
}

test("accepts a bounded XLSX workbook with deflated XML entries", async () => {
  const result = await classifyFile({ name: "safe.xlsx" }, makeXlsx());
  assert.equal(result.kind, "Excel");
});

test("rejects oversized defined-name ranges before ExcelJS can expand them", async () => {
  const workbook = "<workbook><definedNames><definedName name=\"Print_Area\">Sheet1!$A$1:$XFD$1048576</definedName></definedNames></workbook>";
  await assert.rejects(classifyFile({ name: "defined-name-bomb.xlsx" }, makeXlsx(undefined, workbook)), /Defined Name/);
});

test("rejects oversized merged-cell ranges before ExcelJS can allocate cells", async () => {
  const sheet = "<worksheet><mergeCells><mergeCell ref=\"A1:XFD1048576\"/></mergeCells><sheetData/></worksheet>";
  await assert.rejects(classifyFile({ name: "merge-bomb.xlsx" }, makeXlsx(sheet)), /Merge\/Data Validation/);
});

test("rejects oversized data-validation ranges before ExcelJS expands sqref", async () => {
  const sheet = "<worksheet><dataValidations><dataValidation sqref=\"A1:XFD1048576\"/></dataValidations><sheetData/></worksheet>";
  await assert.rejects(classifyFile({ name: "validation-bomb.xlsx" }, makeXlsx(sheet)), /Merge\/Data Validation/);
});

test("rejects out-of-range drawing anchors before ExcelJS allocates columns", async () => {
  const drawing = "<xdr:wsDr><xdr:oneCellAnchor><xdr:from><xdr:col>300000000</xdr:col><xdr:row>0</xdr:row></xdr:from></xdr:oneCellAnchor></xdr:wsDr>";
  await assert.rejects(classifyFile({ name: "drawing-bomb.xlsx" }, makeXlsx(undefined, undefined, [
    { name: "xl/drawings/drawing1.xml", data: drawing, method: 8 },
  ])), /หมายเลขคอลัมน์สูงผิดปกติ/);
});

test("rejects worksheet cell references beyond the preview resource limits", async () => {
  const sheet = "<worksheet><sheetData><row r=\"1048576\"><c r=\"XFD1048576\"><v>1</v></c></row></sheetData></worksheet>";
  await assert.rejects(classifyFile({ name: "cell-bomb.xlsx" }, makeXlsx(sheet)), /อยู่นอกขอบเขต/);
});


function makeHeifFile(brand) {
  const bytes = new Uint8Array(32);
  bytes.set([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70], 0);
  for (let index = 0; index < brand.length; index += 1) bytes[8 + index] = brand.charCodeAt(index);
  return bytes;
}

test("recognizes iPhone HEIC photos from their ISO-BMFF signature", async () => {
  const result = await classifyFile({ name: "IMG_0001.HEIC" }, makeHeifFile("heic"));
  assert.deepEqual(result, { kind: "รูปภาพ", mime: "image/heic" });
});

test("recognizes HEIF photos with the mif1 brand", async () => {
  const result = await classifyFile({ name: "IMG_0002.heif" }, makeHeifFile("mif1"));
  assert.deepEqual(result, { kind: "รูปภาพ", mime: "image/heif" });
});

test("rejects a HEIC extension when the file does not contain a valid HEIF brand", async () => {
  const bytes = makeHeifFile("xxxx");
  await assert.rejects(classifyFile({ name: "not-a-photo.heic" }, bytes), /ชนิดไฟล์ไม่ตรง/);
});

function makeMediaHeader(bytes) {
  return new Uint8Array(bytes);
}

test("recognizes MP4 video only from its ISO-BMFF ftyp signature", async () => {
  const bytes = makeMediaHeader([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0]);
  assert.deepEqual(await classifyFile({ name: "clip.mp4" }, bytes), { kind: "อื่นๆ", mime: "video/mp4" });
});

test("recognizes QuickTime MOV and M4A audio containers", async () => {
  const mov = makeMediaHeader([0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0x71, 0x74, 0x20, 0x20]);
  const m4a = makeMediaHeader([0, 0, 0, 16, 0x66, 0x74, 0x79, 0x70, 0x4d, 0x34, 0x41, 0x20]);
  assert.deepEqual(await classifyFile({ name: "clip.mov" }, mov), { kind: "อื่นๆ", mime: "video/quicktime" });
  assert.deepEqual(await classifyFile({ name: "voice.m4a" }, m4a), { kind: "อื่นๆ", mime: "audio/mp4" });
});

test("recognizes WebM, MP3, WAV, FLAC and Ogg media signatures", async () => {
  const fixtures = [
    ["movie.webm", [0x1a, 0x45, 0xdf, 0xa3], "video/webm"],
    ["voice.mp3", [0x49, 0x44, 0x33, 0x04], "audio/mpeg"],
    ["voice.wav", [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45], "audio/wav"],
    ["voice.flac", [0x66, 0x4c, 0x61, 0x43], "audio/flac"],
    ["voice.ogg", [0x4f, 0x67, 0x67, 0x53], "audio/ogg"],
  ];
  for (const [name, header, mime] of fixtures) {
    assert.deepEqual(await classifyFile({ name }, makeMediaHeader(header)), { kind: "อื่นๆ", mime }, name);
  }
});

test("rejects media extensions whose content signature does not match", async () => {
  await assert.rejects(classifyFile({ name: "fake.mp4" }, new Uint8Array([1, 2, 3, 4])), /ชนิดไฟล์ไม่ตรง/);
});
