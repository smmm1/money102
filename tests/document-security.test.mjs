import test from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync } from "node:zlib";
import { classifyFile } from "../worker/documents.js";

function zip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, "utf8");
    const data = Buffer.isBuffer(entry.data) ? entry.data : Buffer.from(entry.data ?? "x");
    const method = entry.method ?? 8;
    const compressed = method === 8 ? deflateRawSync(data) : data;
    const compressedSize = entry.compressedSize ?? compressed.length;
    const declaredSize = entry.declaredSize ?? data.length;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(0, 14);
    local.writeUInt32LE(compressedSize, 18);
    local.writeUInt32LE(declaredSize, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    localParts.push(local, name, compressed);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(0, 16);
    central.writeUInt32LE(compressedSize, 20);
    central.writeUInt32LE(declaredSize, 24);
    central.writeUInt16LE(name.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);
    centralParts.push(central, name);
    offset += local.length + name.length + compressed.length;
  }
  const centralDirectory = Buffer.concat(centralParts);
  const localData = Buffer.concat(localParts);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralDirectory.length, 12);
  end.writeUInt32LE(localData.length, 16);
  return Buffer.concat([localData, centralDirectory, end]);
}

const contentTypes = '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"></Types>';
function officeFile(kind, extra = []) {
  const main = kind === "docx" ? "word/document.xml" : "xl/workbook.xml";
  return zip([
    { name: "[Content_Types].xml", data: contentTypes },
    { name: main, data: "<document/>" },
    ...extra,
  ]);
}
const asBytes = (buffer) => new Uint8Array(buffer);

test("accepts a structurally valid macro-free DOCX archive", async () => {
  const bytes = asBytes(officeFile("docx"));
  assert.deepEqual(await classifyFile({ name: "report.docx" }, bytes), {
    kind: "Word",
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
});

test("accepts a structurally valid macro-free XLSX archive", async () => {
  const bytes = asBytes(officeFile("xlsx"));
  assert.deepEqual(await classifyFile({ name: "report.xlsx" }, bytes), {
    kind: "Excel",
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
});

test("rejects ZIP signatures without a valid central directory", async () => {
  await assert.rejects(
    classifyFile({ name: "fake.docx" }, asBytes(Buffer.from([0x50, 0x4b, 0x03, 0x04, ...Buffer.from("word/document.xml[Content_Types].xml")]))),
    /ZIP\/Office เสียหาย|โครงสร้าง ZIP/,
  );
});

test("rejects macro payloads inside an OOXML archive", async () => {
  const bytes = asBytes(officeFile("xlsx", [{ name: "xl/vbaProject.bin", data: "macro" }]));
  await assert.rejects(classifyFile({ name: "macro.xlsx" }, bytes), /ชนิดไฟล์ไม่ตรง/);
});

test("rejects unsafe archive paths", async () => {
  const bytes = asBytes(officeFile("docx", [{ name: "../outside.txt", data: "bad" }]));
  await assert.rejects(classifyFile({ name: "unsafe.docx" }, bytes), /ไม่ปลอดภัย/);
});

test("rejects entries whose declared decompressed size exceeds the limit", async () => {
  const bytes = asBytes(officeFile("docx", [{ name: "word/media/huge.bin", data: "tiny", compressedSize: 300_000, declaredSize: 50 * 1024 * 1024 + 1 }]));
  await assert.rejects(classifyFile({ name: "bomb.docx" }, bytes), /ขนาดหลังคลายเกินกำหนด/);
});

test("rejects mismatched Office extension and archive content", async () => {
  const bytes = asBytes(officeFile("xlsx"));
  await assert.rejects(classifyFile({ name: "not-a-word.docx" }, bytes), /ชนิดไฟล์ไม่ตรง/);
});
