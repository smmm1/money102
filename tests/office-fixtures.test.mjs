import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";
import { createOfficeTestFixture } from "../scripts/generate-office-test-fixtures.mjs";
import { prepareOfficePreview } from "../src/office-normalize.js";

const fixtures = new URL("../public/file-test-fixtures/base64/", import.meta.url);
const expected = {
  "sample.doc": "ole",
  "sample.docx": "zip",
  "sample.xls": "ole",
  "sample.xlsx": "zip",
  "sample.ppt": "ole",
  "sample.pptx": "zip",
  "sample.rtf": "rtf",
  "sample.odt": "zip",
  "sample.ods": "zip",
  "sample.odp": "zip",
  "sample.ott": "zip",
  "sample.ots": "zip",
  "sample.otp": "zip",
};

test("real Office and OpenDocument sample fixtures have valid format signatures", async () => {
  for (const [name, kind] of Object.entries(expected)) {
    const encoded = (await readFile(new URL(name + ".b64", fixtures), "utf8")).trim();
    assert.ok(encoded.length > 100, name + " fixture is unexpectedly small");
    const bytes = Buffer.from(encoded, "base64");
    assert.ok(bytes.length > 100, name + " fixture decoded to an empty file");
    if (kind === "ole") {
      assert.equal(bytes.subarray(0, 8).toString("hex"), "d0cf11e0a1b11ae1", name + " must be a real OLE compound document");
    } else if (kind === "zip") {
      assert.equal(bytes.subarray(0, 4).toString("hex"), "504b0304", name + " must be a real ZIP-based Office/OpenDocument package");
      assert.ok(bytes.includes(Buffer.from("PK\u0005\u0006")), name + " must include a ZIP end-of-central-directory record");
    } else {
      assert.match(bytes.subarray(0, 32).toString("latin1"), /^\{\\rtf/, name + " must be a real RTF document");
    }
  }
});

test("OpenDocument template fixtures declare their actual template media types", async () => {
  const mediaTypes = {
    "sample.ott": "application/vnd.oasis.opendocument.text-template",
    "sample.ots": "application/vnd.oasis.opendocument.spreadsheet-template",
    "sample.otp": "application/vnd.oasis.opendocument.presentation-template",
  };
  for (const [name, mediaType] of Object.entries(mediaTypes)) {
    const bytes = Buffer.from((await readFile(new URL(name + ".b64", fixtures), "utf8")).trim(), "base64");
    const archive = unzipSync(bytes);
    assert.equal(new TextDecoder().decode(archive.mimetype), mediaType, name + " must declare its actual template MIME type first in the archive");
    assert.ok(archive["content.xml"], name + " must contain content.xml");
    assert.ok(archive["META-INF/manifest.xml"], name + " must contain an ODF manifest");
  }
});

test("macro-enabled and template Office packages are normalized safely before preview", async () => {
  const mappings = {
    docm: ["sample.docx", "docx", true],
    dotm: ["sample.docx", "docx", true],
    dotx: ["sample.docx", "docx", false],
    xlsm: ["sample.xlsx", "xlsx", true],
    xltm: ["sample.xlsx", "xlsx", true],
    xltx: ["sample.xlsx", "xlsx", false],
    pptm: ["sample.pptx", "pptx", true],
    potm: ["sample.pptx", "pptx", true],
    ppsm: ["sample.pptx", "pptx", true],
    potx: ["sample.pptx", "pptx", false],
    ppsx: ["sample.pptx", "pptx", false],
  };
  const baseCache = new Map();
  for (const [extension, [baseName, normalizedExtension, hasMacro]] of Object.entries(mappings)) {
    if (!baseCache.has(baseName)) {
      const encoded = (await readFile(new URL(baseName + ".b64", fixtures), "utf8")).trim();
      baseCache.set(baseName, new Uint8Array(Buffer.from(encoded, "base64")));
    }
    const original = createOfficeTestFixture(extension, baseCache.get(baseName));
    const result = await prepareOfficePreview(new Blob([original]), "sample." + extension);
    assert.equal(result.name, "sample." + normalizedExtension, extension + " should route to its standard OOXML reader");
    assert.ok(result.warning.includes(hasMacro ? "macro code is removed" : "template preview"), extension + " should explain the preview conversion");
    const normalized = unzipSync(new Uint8Array(await result.blob.arrayBuffer()));
    assert.ok(normalized["[Content_Types].xml"], extension + " must remain a valid OOXML package");
    assert.equal(normalized["word/vbaProject.bin"] || normalized["xl/vbaProject.bin"] || normalized["ppt/vbaProject.bin"], undefined, extension + " must not pass VBA bytes to the viewer");
    const contentTypes = new TextDecoder().decode(normalized["[Content_Types].xml"]);
    assert.doesNotMatch(contentTypes, /macroEnabled|vbaProject/i, extension + " preview must have no macro package declarations");
    for (const [path, bytes] of Object.entries(normalized)) {
      if (path.endsWith(".rels")) assert.doesNotMatch(new TextDecoder().decode(bytes), /vbaProject/i, extension + " preview must remove VBA relationships");
    }
  }
});

test("the downloadable fixture page exposes all Office and OpenDocument sample files", async () => {
  const page = await readFile(new URL("../public/file-test-fixtures.html", import.meta.url), "utf8");
  for (const name of [...Object.keys(expected), "sample.fodt", "sample.fods", "sample.fodp", "sample.dot", "sample.xlt", "sample.pot", "sample.pps", "sample.docm", "sample.dotm", "sample.dotx", "sample.xlsm", "sample.xltm", "sample.xltx", "sample.pptm", "sample.potm", "sample.ppsm", "sample.potx", "sample.ppsx"]) {
    assert.ok(page.includes('data-file="' + name + '"'), "fixture page is missing " + name);
  }
  for (const name of ["sample.fodt", "sample.fods", "sample.fodp"]) {
    const xml = await readFile(new URL("../public/file-test-fixtures/" + name, import.meta.url), "utf8");
    assert.match(xml, /<office:document/);
  }
  for (const ext of [".xlsb", ".xlam", ".ppam"]) {
    assert.ok(page.includes(ext), "fixture page must disclose unsupported format " + ext);
  }
});
