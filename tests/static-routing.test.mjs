import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const app = await readFile(new URL("../src/App.tsx", import.meta.url), "utf8");
const auth = await readFile(new URL("../src/CloudAuth.tsx", import.meta.url), "utf8");
const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
const worker = await readFile(new URL("../workers/money102-api.js", import.meta.url), "utf8");
const filesApi = await readFile(new URL("../workers/money102-files.js", import.meta.url), "utf8");
const cloudClient = await readFile(new URL("../src/cloud-files.ts", import.meta.url), "utf8");
const fallback = await readFile(new URL("../public/404.html", import.meta.url), "utf8");

test("the application entry point requires the existing authenticated Money102 account", () => {
  assert.match(app, /import CloudAuth from ["']\.\/CloudAuth["']/);
  assert.match(app, /return <CloudAuth \/>/);
  assert.match(auth, /signInToCloud/);
  assert.match(auth, /validateCloudSession/);
  assert.match(auth, /เข้าสู่ระบบ/);
  assert.match(auth, /CLOUD_SESSION_KEY/);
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
  assert.match(worker, /handleCloudFileRequest/);
  assert.match(worker, /return await handleCloudFileRequest/);
  assert.match(worker, /CREATE TABLE IF NOT EXISTS app_files/);
  assert.match(filesApi, /FILES_BUCKET/);
  assert.match(filesApi, /\/api\/files\/upload/);
  assert.match(filesApi, /\/content/);
  assert.match(filesApi, /user_id=\?/);
  assert.match(filesApi, /50 \* 1024 \* 1024/);
  assert.match(cloudClient, /Authorization/);
  assert.match(cloudClient, /listCloudFiles/);
  assert.doesNotMatch(worker, /DayTogether|\/api\/state|\/api\/simulator|auth\/account|auth\/password|user_app_data|SUPABASE/);
});

test("the static fallback returns unknown paths to the single-page application", () => {
  assert.match(fallback, /window\.location\.replace\(["']\//);
  assert.doesNotMatch(fallback, /DayTogether|__route=/);
});

test("Phase 3 Explorer supports context menus, desktop shortcuts, keyboard actions, and safe folder operations", () => {
  for (const feature of [/onContextMenu/, /win7-context-menu/, /Send to Desktop/, /desktopShortcuts/, /useWindowsExplorerStore/, /initialEntryId/, /Delete Permanently/, /shiftKey/, /folderBytes/, /subtreeIds/, /Permanently delete the selected items/]) assert.match(explorer + desktop, feature);
  assert.match(desktop, /sortedDesktopShortcuts\.map/);
  assert.match(desktop, /WindowsExplorerProvider><Money102ResponsiveShell \/><\/WindowsExplorerProvider>/);
  assert.match(desktop, /mobileMode \? <MobileDocuments \/> : <Windows7Shell \/>/);
  assert.match(desktop, /matchMedia\("\(max-width: 760px\)"\)/);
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

test("Phase 5 uses the browser Office engine for legacy, modern and OpenDocument files", async () => {
  const packageJson = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  const officeSuite = await readFile(new URL("../src/OfficeSuite.tsx", import.meta.url), "utf8");
  assert.match(viewer, /import OfficeSuite from "\.\/OfficeSuite"/);
  assert.match(viewer, /<OfficeSuite entry=\{entry\} blob=\{blob\}/);
  assert.match(officeSuite, /import \{ DocViewer \} from "@p10node\/office-engine"/);
  assert.match(officeSuite, /<DocViewer[\s\S]*?editable[\s\S]*?allowSave[\s\S]*?onSave=/);
  assert.match(officeSuite, /onDirtyChange=/);
  assert.equal(packageJson.dependencies["@p10node/office-engine"], "0.19.0");
  assert.equal(packageJson.dependencies.fflate, "0.8.2");
  assert.match(viewer, /prepareOfficePreview\(blob, entry\.name\)/);
  for (const ext of ["doc", "dot", "docx", "docm", "dotx", "dotm", "xls", "xlt", "xlsx", "xlsm", "xltx", "xltm", "ppt", "pot", "pps", "pptx", "pptm", "potx", "potm", "ppsx", "ppsm", "odt", "ott", "fodt", "ods", "ots", "fods", "odp", "otp", "fodp", "rtf"]) {
    assert.ok(viewer.includes('"'+ext+'"'), "missing Office format "+ext);
  }
});


test("the mobile document hub shares the Windows Explorer store and supports uploads and previews", async () => {
  const mobile = await readFile(new URL("../src/MobileDocuments.tsx", import.meta.url), "utf8");
  assert.match(desktop, /import MobileDocuments from "\.\/MobileDocuments"/);
  assert.match(mobile, /useWindowsExplorerStore\(\)/);
  assert.match(mobile, /storeUploadedFile\(id, file\)/);
  assert.match(mobile, /<DocumentViewer key=\{preview\.id\} entry=\{preview\}/);
  assert.match(mobile, /m102-bottom-nav/);
  assert.match(mobile, /ค้นหาชื่อเอกสารหรือไฟล์/);
  assert.match(mobile, /คลังเอกสารส่วนกลางชุดเดียวกัน/);
  assert.match(mobile, /money102-signout/);
  assert.match(explorer, /listCloudFiles/);
  assert.match(explorer, /uploadCloudFile/);
  assert.match(explorer, /downloadCloudFile/);
});
