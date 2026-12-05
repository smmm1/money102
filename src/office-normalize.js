import { unzipSync, zipSync } from "fflate";

const NORMALIZED_EXTENSIONS = {
  docm: ["docx", "application/vnd.ms-word.document.macroEnabled.main+xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", true],
  dotm: ["docx", "application/vnd.ms-word.template.macroEnabledTemplate.main+xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", true],
  dotx: ["docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.template.main+xml", "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml", false],
  xlsm: ["xlsx", "application/vnd.ms-excel.sheet.macroEnabled.main+xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", true],
  xltm: ["xlsx", "application/vnd.ms-excel.template.macroEnabled.main+xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", true],
  xltx: ["xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.template.main+xml", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml", false],
  pptm: ["pptx", "application/vnd.ms-powerpoint.presentation.macroEnabled.main+xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", true],
  potm: ["pptx", "application/vnd.ms-powerpoint.template.macroEnabled.main+xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", true],
  ppsm: ["pptx", "application/vnd.ms-powerpoint.slideshow.macroEnabled.main+xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", true],
  potx: ["pptx", "application/vnd.openxmlformats-officedocument.presentationml.template.main+xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", false],
  ppsx: ["pptx", "application/vnd.openxmlformats-officedocument.presentationml.slideshow.main+xml", "application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml", false],
};

const decoder = new TextDecoder();
const encoder = new TextEncoder();
const VBA_RELATIONSHIP = "http://schemas.microsoft.com/office/2006/relationships/vbaProject";

export const OFFICE_NORMALIZED_EXTENSIONS = Object.keys(NORMALIZED_EXTENSIONS);

export async function prepareOfficePreview(blob, filename) {
  const ext = String(filename).split(".").pop()?.toLowerCase() || "";
  const mapping = NORMALIZED_EXTENSIONS[ext];
  if (!mapping) return { blob, name: filename, warning: "" };

  const [targetExtension, sourceContentType, targetContentType, hasMacro] = mapping;
  const archive = unzipSync(new Uint8Array(await blob.arrayBuffer()));
  const contentTypesBytes = archive["[Content_Types].xml"];
  if (!contentTypesBytes) throw new Error("This Office package is missing [Content_Types].xml and cannot be previewed safely.");

  let contentTypes = decoder.decode(contentTypesBytes);
  if (!contentTypes.includes(sourceContentType)) {
    throw new Error("The file extension is " + ext.toUpperCase() + ", but its Office package does not contain the expected document type. The original file is unchanged.");
  }
  contentTypes = contentTypes.split(sourceContentType).join(targetContentType);
  contentTypes = contentTypes.replace(/<Override\b(?=[^>]*PartName="\/(?:word|xl|ppt)\/vba(?:Project|Data)\.bin")[^>]*\/>/g, "");
  contentTypes = contentTypes.replace(/<Default\b(?=[^>]*ContentType="application\/vnd\.ms-office\.vbaProject")[^>]*\/>/g, "");
  archive["[Content_Types].xml"] = encoder.encode(contentTypes);

  for (const path of Object.keys(archive)) {
    if (/^(?:word|xl|ppt)\/vba(?:Project|Data)\.bin$/i.test(path)) {
      delete archive[path];
      continue;
    }
    if (path.endsWith(".rels")) {
      const xml = decoder.decode(archive[path]);
      const cleaned = xml.replace(new RegExp("<Relationship\\b(?=[^>]*Type=[\\\"']" + VBA_RELATIONSHIP + "[\\\"'])[^>]*/>", "g"), "");
      archive[path] = encoder.encode(cleaned);
    }
  }

  const normalized = zipSync(archive, { level: 0 });
  const normalizedName = filename.replace(/\.[^.]+$/, "." + targetExtension);
  return {
    blob: new Blob([normalized], { type: "application/vnd.openxmlformats-officedocument" }),
    name: normalizedName,
    warning: hasMacro ? "Preview copy only: embedded VBA macro code is removed and never executed. Your original file is kept unchanged." : "Office template preview is converted in memory. Your original file is kept unchanged.",
  };
}
