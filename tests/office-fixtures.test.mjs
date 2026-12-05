import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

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
    assert.ok(bytes.includes(Buffer.from(mediaType)), name + " must contain its OpenDocument template MIME type");
    assert.ok(bytes.includes(Buffer.from("content.xml")), name + " must contain content.xml");
    assert.ok(bytes.includes(Buffer.from("META-INF/manifest.xml")), name + " must contain an ODF manifest");
  }
});

test("the downloadable fixture page exposes all Office and OpenDocument sample files", async () => {
  const page = await readFile(new URL("../public/file-test-fixtures.html", import.meta.url), "utf8");
  for (const name of [...Object.keys(expected), "sample.fodt", "sample.fods", "sample.fodp"]) {
    assert.ok(page.includes('data-file="' + name + '"'), "fixture page is missing " + name);
  }
  for (const name of ["sample.fodt", "sample.fods", "sample.fodp"]) {
    const xml = await readFile(new URL("../public/file-test-fixtures/" + name, import.meta.url), "utf8");
    assert.match(xml, /<office:document/);
  }
  for (const ext of [".docm", ".xlsm", ".xlsb", ".pptm", ".dotm", ".xltm", ".potm", ".ppsx"]) {
    assert.ok(page.includes(ext), "fixture page must disclose unsupported format " + ext);
  }
});
