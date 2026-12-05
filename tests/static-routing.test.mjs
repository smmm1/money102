import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const auth = await readFile(new URL("../src/CloudAuth.tsx", import.meta.url), "utf8");
const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
const worker = await readFile(new URL("../workers/money102-api.js", import.meta.url), "utf8");
const fallback = await readFile(new URL("../public/404.html", import.meta.url), "utf8");

test("the application entry point mounts the desktop shell without a login gate", () => {
  assert.match(app, /import CloudAuth from ["']\.\/CloudAuth["']/);
  assert.match(app, /return <CloudAuth \/>/);
  assert.doesNotMatch(auth, /\/api\/auth\/signin|\/api\/auth\/me|เข้าสู่ระบบ/);
  assert.doesNotMatch(app, /DayTogether|Savings|Health|SplitBill/);
});

test("the Windows 7 desktop contains no NEXUS application or shortcuts", () => {
  assert.match(auth, /<Windows7Desktop \/>/);
  assert.doesNotMatch(auth, /Nexus|nexusContent/i);
  assert.doesNotMatch(desktop, /NEXUS|nexus|nexusContent/i);
  assert.match(desktop, /Computer/);
  assert.match(desktop, /Recycle Bin/);
  assert.match(desktop, /win7-taskbar/);
  assert.match(desktop, /WindowsExplorerProvider/);
  assert.match(desktop, /initialLocation={item.id === "recycle" \? "recycle" : "computer"}/);
});

test("Phase 3 Explorer includes navigation and file-management controls", () => {
  for (const feature of [/New Folder/, /Upload/, /Copy/, /Cut/, /Paste/, /Rename/, /Restore/, /Properties/, /Search files and folders/, /Recycle Bin/, /win7-file-table/, /win7-file-icons/]) assert.match(explorer, feature);
  assert.match(explorer, /saved in this browser/);
  assert.match(explorer, /saved in this browser/);
});

test("the Worker preserves existing auth endpoints but contains no NEXUS story backend", () => {
  assert.match(worker, /\/api\/auth\/signin/);
  assert.match(worker, /\/api\/auth\/me/);
  assert.match(worker, /\/api\/auth\/logout/);
  assert.doesNotMatch(worker, /\/api\/story\/|story_worlds|story_turns|X-Money102-Guest-ID|getGuestUser|applyStateUpdates/);
  assert.match(worker, /auth_rate_limits/);
  assert.doesNotMatch(worker, /DayTogether|\/api\/state|\/api\/simulator|auth\/account|auth\/password|user_app_data|SUPABASE/);
});

test("the static fallback returns unknown paths to the single-page application", () => {
  assert.match(fallback, /window\.location\.replace\(["']\//);
  assert.doesNotMatch(fallback, /DayTogether|__route=/);
});

test("Phase 3 Explorer supports context menus, desktop shortcuts, keyboard actions, and safe folder operations", () => {
  for (const feature of [/onContextMenu/, /win7-context-menu/, /Send to Desktop/, /desktopShortcuts/, /useWindowsExplorerStore/, /initialEntryId/, /Delete Permanently/, /shiftKey/, /folderBytes/, /subtreeIds/, /Permanently delete the selected items/]) assert.match(explorer + desktop, feature);
  assert.match(desktop, /sortedDesktopShortcuts\.map/);
  assert.match(desktop, /WindowsExplorerProvider><Windows7Shell \/><\/WindowsExplorerProvider>/);
  assert.match(explorer, /destination already contains an item with the same name/);
  assert.match(explorer, /Duplicate names were skipped/);
});


test("Phase 5 opens files in document windows and previews supported browser formats", () => {
  assert.match(explorer, /openDocument\(entry\)/);
  assert.match(explorer, /else openDocument\(entry\)/);
  assert.match(desktop, /setOpenDocument\(\(\) => \(entry: Entry\)/);
  assert.match(desktop, /<DocumentViewer entry=/);
  assert.match(viewer, /ext === "pdf"/);
  assert.match(viewer, /createObjectURL/);
  assert.match(viewer, /<iframe className="w2k-document-pdf"/);
  assert.match(viewer, /<img src=\{url\}/);
  assert.match(viewer, /parseCsv\(text\.replace/);
  assert.match(viewer, /ext === "tsv" \? "\\t" : ","/);
  assert.match(viewer, /Download original/);
  assert.match(viewer, /URL\.revokeObjectURL/);
});

test("Phase 5 previews Office Open XML and OpenDocument formats locally and keeps legacy formats on fallback", async () => {
  const office = await readFile(new URL("../src/OfficePreview.ts", import.meta.url), "utf8");
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.match(viewer, /\["docx", "xlsx", "pptx", "odt", "ods"\]/);
  assert.match(viewer, /parseOfficePreview\(officeFile, ext\)/);
  assert.match(viewer, /new File\(\[blob\]/);
  assert.match(office, /DecompressionStream/);
  assert.ok(office.includes("word/document.xml"));
  assert.ok(office.includes("xl/workbook.xml"));
  assert.ok(office.includes("ppt/presentation.xml"));
  assert.match(office, /cell\.getAttribute\("r"\)/);
  assert.match(office, /200 \* 1024 \* 1024/);
  assert.match(office, /100 \* 1024 \* 1024/);
  assert.match(viewer, /Preview not available for this format yet/);
  assert.match(viewer, /Download original/);
  assert.doesNotMatch(JSON.stringify(packageJson.dependencies), /mammoth|xlsx|pptxgen|office-viewer/i);
});
