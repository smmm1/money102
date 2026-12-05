import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";
import { unzipSync, zipSync } from "fflate";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const baseDir = resolve(root, "public/file-test-fixtures/base64");
const outputDir = resolve(root, "public/file-test-fixtures/generated");
const decoder = new TextDecoder();
const encoder = new TextEncoder();

const specs = {
  docm: { base: "sample.docx", main: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", type: "application/vnd.ms-word.document.macroEnabled.main+xml", part: "word/document.xml", rels: "word/_rels/document.xml.rels", macro: true },
  dotm: { base: "sample.docx", main: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", type: "application/vnd.ms-word.template.macroEnabledTemplate.main+xml", part: "word/document.xml", rels: "word/_rels/document.xml.rels", macro: true },
  dotx: { base: "sample.docx", main: "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", type: "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml", part: "word/document.xml", macro: false },
  xlsm: { base: "sample.xlsx", main: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", type: "application/vnd.ms-excel.sheet.macroEnabled.main+xml", part: "xl/workbook.xml", rels: "xl/_rels/workbook.xml.rels", macro: true },
  xltm: { base: "sample.xlsx", main: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", type: "application/vnd.ms-excel.template.macroEnabled.main+xml", part: "xl/workbook.xml", rels: "xl/_rels/workbook.xml.rels", macro: true },
  xltx: { base: "sample.xlsx", main: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", type: "application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml", part: "xl/workbook.xml", macro: false },
  pptm: { base: "sample.pptx", main: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", type: "application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml", part: "ppt/presentation.xml", rels: "ppt/_rels/presentation.xml.rels", macro: true },
  potm: { base: "sample.pptx", main: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", type: "application/vnd.ms-powerpoint.template.macroEnabled.main+xml", part: "ppt/presentation.xml", rels: "ppt/_rels/presentation.xml.rels", macro: true },
  ppsm: { base: "sample.pptx", main: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", type: "application/vnd.ms-powerpoint.slideshow.macroEnabled.main+xml", part: "ppt/presentation.xml", rels: "ppt/_rels/presentation.xml.rels", macro: true },
  potx: { base: "sample.pptx", main: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", type: "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml", part: "ppt/presentation.xml", macro: false },
  ppsx: { base: "sample.pptx", main: "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", type: "application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml", part: "ppt/presentation.xml", macro: false },
};

export function createOfficeTestFixture(extension, sourceBytes) {
  const spec = specs[extension];
  if (!spec) throw new Error("Unknown Office fixture extension: " + extension);
  const archive = unzipSync(sourceBytes);
  const contentTypesBytes = archive["[Content_Types].xml"];
  if (!contentTypesBytes) throw new Error("Base Office sample has no [Content_Types].xml");
  let contentTypes = decoder.decode(contentTypesBytes);
  if (!contentTypes.includes(spec.main)) throw new Error("Base sample is not a matching " + extension + " package");
  contentTypes = contentTypes.replace(spec.main, spec.type);
  if (spec.macro) {
    contentTypes = contentTypes.replace("</Types>", '<Override PartName="/' + spec.part.split("/")[0] + '/vbaProject.bin" ContentType="application/vnd.ms-office.vbaProject"/></Types>');
    archive[spec.part.split("/")[0] + "/vbaProject.bin"] = encoder.encode("MONEY102 TEST FIXTURE ONLY - inert placeholder, not executable VBA");
    const rels = decoder.decode(archive[spec.rels]);
    if (!rels.includes("</Relationships>")) throw new Error("Base Office sample has no relationships collection");
    archive[spec.rels] = encoder.encode(rels.replace("</Relationships>", '<Relationship Id="rIdMoney102Vba" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="vbaProject.bin"/></Relationships>'));
  }
  archive["[Content_Types].xml"] = encoder.encode(contentTypes);
  return zipSync(archive, { level: 6 });
}

export async function generateOfficeTestFixtures() {
  await mkdir(outputDir, { recursive: true });
  const cache = new Map();
  for (const [extension, spec] of Object.entries(specs)) {
    if (!cache.has(spec.base)) {
      const encoded = (await readFile(resolve(baseDir, spec.base + ".b64"), "utf8")).trim();
      cache.set(spec.base, new Uint8Array(Buffer.from(encoded, "base64")));
    }
    const fixture = createOfficeTestFixture(extension, cache.get(spec.base));
    await writeFile(resolve(outputDir, "sample." + extension), fixture);
  }
  const legacyAliases = { dot: "sample.doc", xlt: "sample.xls", pot: "sample.ppt", pps: "sample.ppt" };
  for (const [extension, sourceName] of Object.entries(legacyAliases)) {
    const encoded = (await readFile(resolve(baseDir, sourceName + ".b64"), "utf8")).trim();
    await writeFile(resolve(outputDir, "sample." + extension), Buffer.from(encoded, "base64"));
  }
  return [...Object.keys(specs).map(extension => "sample." + extension), "sample.dot", "sample.xlt", "sample.pot", "sample.pps"];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const files = await generateOfficeTestFixtures();
  process.stdout.write("Generated " + files.length + " macro-enabled and Office template test files.\n");
}
