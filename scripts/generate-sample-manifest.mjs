import { readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../public/sample-files");
const names = (await readdir(root)).filter((name) => !name.startsWith(".") && name !== "manifest.json" && name.toLowerCase() !== "readme.md").sort((a, b) => a.localeCompare(b, "en"));
const kindFor = (name) => {
  const ext = path.extname(name).toLowerCase();
  if (ext === ".pdf") return "PDF";
  if ([".xls", ".xlsx", ".csv"].includes(ext)) return "Excel";
  if ([".doc", ".docx", ".odt"].includes(ext)) return "Word";
  if ([".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg"].includes(ext)) return "รูปภาพ";
  return "อื่นๆ";
};
const mimeFor = (name) => {
  const ext = path.extname(name).toLowerCase();
  return ({
    ".pdf": "application/pdf", ".csv": "text/csv", ".txt": "text/plain",
    ".md": "text/markdown", ".svg": "image/svg+xml", ".png": "image/png",
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
    ".webp": "image/webp", ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ".xls": "application/vnd.ms-excel", ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword", ".json": "application/json", ".xml": "application/xml",
  })[ext] || "application/octet-stream";
};
const files = await Promise.all(names.map(async (name) => ({
  name,
  url: `/sample-files/${encodeURIComponent(name)}`,
  size: (await stat(path.join(root, name))).size,
  kind: kindFor(name),
  mimeType: mimeFor(name),
})));
await writeFile(path.join(root, "manifest.json"), JSON.stringify(files, null, 2) + "\n");
console.log(`Generated sample manifest for ${files.length} files.`);
