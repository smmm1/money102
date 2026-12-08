import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");

test("Windows 7 Start menu supports program browsing, search and power choices", () => {
  assert.match(desktop, /Recently used programs/);
  assert.match(desktop, /All Programs/);
  assert.match(desktop, /Search programs and files/);
  assert.match(desktop, /Sleep/);
  assert.match(desktop, /Restart/);
  assert.match(desktop, /Shut down/);
  assert.match(desktop, /Resume Windows/);
});

test("Windows 7 taskbar supports persistent pins, previews and context actions", () => {
  assert.match(desktop, /money102-win7-pinned/);
  assert.match(desktop, /Pin to taskbar/);
  assert.match(desktop, /Unpin from taskbar/);
  assert.match(desktop, /win7-task-preview/);
  assert.match(desktop, /Switch to this window/);
  assert.match(desktop, /Close window/);
  assert.match(desktop, /Show the desktop/);
  assert.match(desktop, /Cascade windows/);
  assert.match(desktop, /Show windows stacked/);
  assert.match(desktop, /Show windows side by side/);
  assert.match(desktop, /event\.metaKey/);
  assert.match(css, /win7-task-preview/);
  assert.match(css, /win7-jump-list/);
  assert.match(css, /win7-power-screen/);
});

test("Windows 7 desktop context menu clicks are not captured by the desktop marquee handler", () => {
  const marqueeHandler = desktop.slice(desktop.indexOf("function beginDesktopMarquee"), desktop.indexOf("function moveDesktopMarquee"));
  assert.match(marqueeHandler, /target\.closest\("\.win7-desktop-context,/);
  assert.match(desktop, /className="win7-desktop-context"[^>]*onPointerDown=\{event => event\.stopPropagation\(\)\}[^>]*onPointerUp=\{event => event\.stopPropagation\(\)\}/);
  assert.match(desktop, /!target\.closest\("\.win7-desktop-context,\.win7-desktop-icons button/);
});

test("Windows 7 desktop context menu and taskbar properties are available", () => {
  assert.match(desktop, /Screen resolution/);
  assert.match(desktop, /Personalize/);
  assert.match(desktop, /Hide desktop icons/);
  assert.match(desktop, /Taskbar properties/);
  assert.match(desktop, /Auto-hide the taskbar/);
  assert.match(desktop, /Use small icons/);
  assert.match(desktop, /money102-win7-taskbar-autohide/);
  assert.match(css, /win7-desktop-context/);
  assert.match(css, /win7-taskbar-properties/);
});

test("Windows 7 Explorer persists folders, uploaded file data and desktop shortcuts", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /money102-win7-filesystem-v1/);
  assert.match(explorer, /money102-win7-shortcuts-v1/);
  assert.match(explorer, /localStorage\.setItem\(STORAGE_KEY/);
  assert.match(explorer, /localStorage\.setItem\(SHORTCUTS_KEY/);
  assert.match(explorer, /indexedDB\.open\(FILE_DB_NAME, 1\)/);
  assert.match(explorer, /storeUploadedFile\(id, file\)/);
  assert.match(explorer, /storageId: id, file/);
  assert.match(explorer, /entry\.content\?\.startsWith\("data:"\)/);
  assert.match(explorer, /saved in this browser/);
});

test("Windows 7 document viewer can edit text and decode persisted binary previews", async () => {
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  const shell = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(viewer, /onSave\?: \(entry: Entry, content: string\) => void/);
  assert.match(viewer, /header\.match/);
  assert.match(viewer, /Uint8Array\.from\(binary/);
  assert.match(viewer, /aria-label="Edit file contents"/);
  assert.match(viewer, /onClick=\{saveText\}/);
  assert.match(shell, /onSave=\{\(target, content\)/);
  assert.match(shell, /size: new Blob\(\[content\]\)\.size/);
});

test("Windows 7 Explorer can create editable text documents and empty Recycle Bin", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /function createTextFile\(\)/);
  assert.match(explorer, /New Text Document/);
  assert.match(explorer, /content: ""/);
  assert.match(explorer, /openDocument\(entry\)/);
  assert.match(explorer, /function emptyRecycleBin\(\)/);
  assert.match(explorer, /Permanently delete all items in the Recycle Bin/);
  assert.match(explorer, /Empty Recycle Bin/);
});

test("Windows 7 text documents support Save As without replacing the original", async () => {
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  const shell = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(viewer, /onSaveAs\?: \(entry: Entry, content: string, name: string\) => boolean/);
  assert.match(viewer, /function saveAsText\(\)/);
  assert.match(viewer, /Save As TXT…/);
  assert.match(shell, /onSaveAs=\{/);
  assert.match(shell, /A file with that name already exists in this folder/);
  assert.match(shell, /setEntries\(current => \[\.\.\.current, copy\]\)/);
  assert.match(shell, /return false;.*return true;/);
});

test("Windows 7 Explorer supports rubber-band selection in Details and icon views", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /function beginMarquee\(/);
  assert.match(explorer, /function updateMarquee\(/);
  assert.match(explorer, /function finishMarquee\(/);
  assert.match(explorer, /querySelectorAll<HTMLElement>\("\[data-entry-id\]"\)/);
  assert.match(explorer, /data-entry-id=\{entry\.id\}/);
  assert.match(explorer, /marqueeMovedRef\.current/);
  assert.match(explorer, /start\.additive \? \[\.\.\.new Set\(\[\.\.\.current, \.\.\.ids\]\)\] : ids/);
  assert.match(explorer, /win7-selection-marquee/);
  assert.match(css, /win7-selection-marquee/);
  assert.match(css, /win7-file-icons button\.is-selected/);
});

test("Windows 7 Explorer supports anchor-based range selection and keyboard navigation", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /const \[selectionAnchor, setSelectionAnchor\]/);
  assert.match(explorer, /event\.shiftKey && \(selectionAnchor \|\| lastSelected\)/);
  assert.match(explorer, /event\.key === "ArrowDown" \|\| event\.key === "ArrowUp"/);
  assert.match(explorer, /const range = sortedVisible\.slice\(Math\.min\(start, nextIndex\), Math\.max\(start, nextIndex\) \+ 1\)/);
  assert.match(explorer, /setSelectionAnchor\(null\)/);
});

test("Windows 7 Explorer supports inline rename with Enter and Escape", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /function startRename\(/);
  assert.match(explorer, /function commitRename\(/);
  assert.match(explorer, /function cancelRename\(/);
  assert.match(explorer, /aria-label="Rename item"/);
  assert.match(explorer, /event\.key==="Enter"[^}]*commitRename\(\)/);
  assert.match(explorer, /event\.key==="Escape"[^}]*cancelRename\(\)/);
  assert.match(explorer, /requestAnimationFrame\(\(\) => \{ renameInputRef\.current\?\.focus\(\)/);
  assert.match(explorer, /nameExists\(name, target\.parentId, \[target\.id\]\)/);
});

test("Windows 7 Explorer supports sortable Name, Date modified, Type and Size columns", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /function toggleSort\(/);
  assert.match(explorer, /function sortHeader\(/);
  assert.match(explorer, /sortBy === "name"/);
  assert.match(explorer, /sortBy === "modified"/);
  assert.match(explorer, /sortBy === "type"/);
  assert.match(explorer, /sortBy === "size"/);
  assert.match(explorer, /localeCompare\(b\.name, undefined, \{ numeric: true, sensitivity: "base" \}\)/);
  assert.match(explorer, /aria-sort=/);
  assert.match(explorer, /sortedVisible\.map\(entry/);
  assert.match(css, /win7-sort-header/);
});

test("Windows 7 Explorer Properties shows detailed file and folder information", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /useState<Entry\[\]\s*\|\s*null>/);
  assert.match(explorer, /entryLocation\(item\)/);
  assert.match(explorer, /toUpperCase\(\)/);
  assert.match(explorer, /folderBytes\(item\.id\)/);
  assert.match(explorer, /Contains:/);
  assert.match(explorer, /Date modified:/);
  assert.match(explorer, /properties\.length === 1/);
  assert.match(explorer, /Multiple locations/);
  assert.match(explorer, /Total size:/);
  assert.match(explorer, /setProperties\(selectedEntries\)/);
});

test("Windows 7 Explorer navigation tree can expand and collapse nested folders", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /const \[expandedFolders, setExpandedFolders\] = useState<Set<string>>/);
  assert.match(explorer, /aria-expanded=\{expanded\}/);
  assert.match(explorer, /Collapse \$\{entry\.name\}/);
  assert.match(explorer, /\{expanded && renderFolderTree\(entry\.id, depth \+ 1\)\}/);
  assert.match(explorer, /setExpandedFolders\(current => new Set\(\[\.\.\.current, \.\.\.ancestors\]\)\)/);
});

test("Windows 7 Explorer supports safe drag and drop moves between folders", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /function moveEntriesToFolder\(ids: string\[\], destinationId: string \| null\)/);
  assert.match(explorer, /A folder cannot be moved into itself or one of its descendants/);
  assert.match(explorer, /Move blocked: the destination already contains an item with the same name/);
  assert.match(explorer, /application\/x-win7-entry-ids/);
  assert.match(explorer, /onDragStart=\{event=>beginInternalDrag/);
  assert.match(explorer, /onDrop=\{event=>\{if\(!libraryFilter&&entry\.kind==="folder"\)dropInternalDrag/);
  assert.match(explorer, /onDrop=\{event=>\{if\(libraryFilter\).*dropInternalDrag\(event,folderId\)/);
});

test("Windows 7 Explorer Organize menu exposes clipboard and selection actions", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /name:"Cut",run:\(\)=>copySelected\(true\)/);
  assert.match(explorer, /name:"Copy",run:\(\)=>copySelected\(false\)/);
  assert.match(explorer, /name:"Paste",run:pasteItems/);
  assert.match(explorer, /name:"Select all",run:\(\)=>setSelected\(visible\.map/);
  assert.match(explorer, /event\.key === "F5"/);
  assert.match(explorer, /event\.altKey && event\.key === "ArrowRight"[^\n]*goForward\(\)/);
});

test("Windows 7 Explorer supports common keyboard shortcuts", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /event\.key === "F2"[^\n]*renameSelected\(\)/);
  assert.match(explorer, /event\.shiftKey && event\.key\.toLowerCase\(\) === "n"[^\n]*createFolder\(\)/);
  assert.match(explorer, /event\.key === "Backspace"[^\n]*goUp\(\)/);
  assert.match(explorer, /event\.key === "Enter"[^\n]*activate\(targetEntry\)/);
});

test("Windows 7 Explorer normalizes nested selections before copy and cut", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /const roots = valid\.filter\(id => !valid\.some\(otherId => otherId !== id && isDescendant\(id, otherId\)\)\)/);
  assert.match(explorer, /setClipboard\(\{ ids: roots, cut \}\)/);
  assert.match(explorer, /function cloneTree\(entry: Entry, parentId: string \| null\)/);
});

test("Windows 7 Explorer search covers all folders, file text and displays result locations", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /entry\.content\.toLowerCase\(\)\.includes\(query\.trim\(\)\.toLowerCase\(\)\)/);
  assert.match(explorer, /function entryLocation\(entry: Entry\)/);
  assert.match(explorer, /Search \$\{location === "recycle" \? "Recycle Bin" : libraryFilter \? libraryName\(libraryFilter\) : "Computer"\}/);
  assert.match(explorer, /win7-search-location/);
  assert.match(explorer, /<th>Folder<\/th>/);
});

test("Windows 7 Explorer supports additive Shift range selection and detailed selection status", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /event\.shiftKey && \(selectionAnchor \|\| lastSelected\)/);
  assert.match(explorer, /event\.ctrlKey \|\| event\.metaKey \? \[\.\.\.new Set\(\[\.\.\.current, \.\.\.range\]\)\] : range/);
  assert.match(explorer, /selectedEntries\.filter\(item => item\.kind === "folder"\)/);
  assert.match(explorer, /selectedEntries\.filter\(item => item\.kind === "file"\)/);
  assert.match(explorer, /Total size:/);
  assert.match(explorer, /win7-explorer-status-selection/);
  assert.match(css, /win7-explorer-status-selection/);
  assert.match(css, /@media\(max-width:620px\)/);
});


test("Windows 7 Explorer supports keyboard navigation, selection, and context menus", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /event\.key === "Home"/);
  assert.match(explorer, /event\.key === "End"/);
  assert.match(explorer, /keyboardCurrentId/);
  assert.match(explorer, /event\.key === "ContextMenu"/);
  assert.match(explorer, /event\.shiftKey && event\.key === "F10"/);
  assert.match(explorer, /event\.ctrlKey \|\| event\.metaKey \? \[\.\.\.new Set\(\[\.\.\.current, \.\.\.range\]\)\] : range/);
  assert.match(explorer, /aria-selected=\{selected\.includes\(entry\.id\)\}/);
  assert.match(explorer, /onFocus=\{\(\)=>setLastSelected\(entry\.id\)\}/);
  assert.match(css, /win7-file-table tbody tr:focus-visible/);
  assert.match(css, /win7-file-icons button:focus-visible/);
});


test("Windows 7 Explorer supports editable address paths and breadcrumb navigation", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /function beginAddressEdit\(/);
  assert.match(explorer, /function commitAddressEdit\(/);
  assert.match(explorer, /event\.key\.toLowerCase\(\) === "l"/);
  assert.match(explorer, /event\.altKey && event\.key\.toLowerCase\(\) === "d"/);
  assert.ok(explorer.includes("addressValue.split("));
  assert.match(explorer, /parts\[1\]\.toLocaleLowerCase\(\) === "recycle bin"/);
  assert.match(explorer, /onDoubleClick=\{beginAddressEdit\}/);
  assert.match(explorer, /aria-label="Enter folder path"/);
  assert.match(explorer, /onClick=\{\(\) => navigate\(item\.id\)\}/);
  assert.match(css, /win7-address-edit/);
});

test("Windows 7 Explorer navigation sections collapse and persist per browser", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /money102-win7-nav-sections-v1/);
  assert.match(explorer, /function toggleNavSection\(/);
  assert.match(explorer, /function renderNavSection\(/);
  assert.match(explorer, /aria-expanded=\{expanded\}/);
  assert.match(explorer, /renderNavSection\("Favorites", "favorites"/);
  assert.match(explorer, /renderNavSection\("Libraries", "libraries"/);
  assert.match(explorer, /renderNavSection\("Computer", "computer"/);
  assert.match(explorer, /renderNavSection\("Network", "network"/);
  assert.match(explorer, /aria-current=\{folderId === entry\.id/);
  assert.match(css, /win7-nav-section-chevron/);
  assert.match(css, /win7-nav-section h3>button:focus-visible/);
});

test("Windows 7 Libraries are virtual file-type views with source locations", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(explorer, /type LibraryKind = "documents" \| "pictures" \| "music" \| "videos"/);
  assert.match(explorer, /const libraryExtensions/);
  for (const kind of ["documents", "pictures", "music", "videos"]) {
    assert.ok(explorer.includes(`navigateLibrary("${kind}")`), `missing ${kind} library navigation`);
  }
  assert.match(explorer, /activeLibraryExtensions\.includes\(extension\)/);
  assert.match(explorer, /query\.trim\(\) \? entries\.filter\(entry => !entry\.deleted\)/);
  assert.ok(explorer.includes('["Computer", "Libraries", libraryName(libraryFilter)].join("\\\\")'));
  assert.match(explorer, /\(query\.trim\(\) \|\| libraryFilter\) && <td>\{entryLocation\(entry\)\}<\/td>/);
  assert.match(explorer, /if \(libraryFilter && cut\)/);
  assert.match(explorer, /if \(location !== "computer" \|\| libraryFilter\) return/);
  assert.match(explorer, /Supported files from across your folders appear here/);
  assert.match(explorer, /disabled=\{location==="recycle"\|\|!!libraryFilter\}/);
  assert.match(explorer, /navigate\(target\.folderId, target\.location, false, target\.libraryFilter \|\| null\)/);
});


test("Windows 7 Libraries can persist custom source folders and browse included descendants", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /money102-win7-libraries-v1/);
  assert.match(explorer, /useState<Partial<Record<LibraryKind, string\[\]>>>/);
  assert.match(explorer, /function isInLibrarySource\(entry: Entry\)/);
  assert.match(explorer, /sources\.includes\(parentId\)/);
  assert.match(explorer, /function openLibraryManager\(kind: LibraryKind \| null = libraryFilter, includeFolderId\?: string\)/);
  assert.match(explorer, /function saveLibraryFolders\(\)/);
  assert.match(explorer, /function renderLibraryFolderOptions\(parentId: string \| null/);
  assert.match(explorer, /Manage library…/);
  assert.match(explorer, /Files inside selected folders and their subfolders will appear here/);
  assert.match(explorer, /win7-library-folder-option/);
  assert.match(css, /win7-library-manager/);
  assert.match(css, /win7-library-folder-list/);
});


test("Windows 7 Libraries support custom names and adding folders from Explorer context menus", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /money102-win7-library-names-v1/);
  assert.match(explorer, /function libraryName\(kind: LibraryKind\)/);
  assert.match(explorer, /setLibraryNames\(current =>/);
  assert.match(explorer, /Library name<input value=\{libraryNameDraft\}/);
  assert.match(explorer, /Library type<select value=\{libraryManagerKind\}/);
  assert.match(explorer, /Include in library…/);
  assert.match(explorer, /openLibraryManager\(null,id \|\| undefined\)/);
  assert.match(explorer, /libraryName\("documents"\)/);
  assert.match(explorer, /libraryName\("pictures"\)/);
  assert.match(explorer, /libraryName\("music"\)/);
  assert.match(explorer, /libraryName\("videos"\)/);
  assert.match(css, /win7-library-name-field/);
});


test("Document viewer keeps uploaded video silent while retaining native playback", async () => {
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  assert.match(viewer, /const audio = \["mp3", "wav", "ogg", "oga", "m4a", "aac", "flac", "wma"\]/);
  assert.match(viewer, /const video = \["mp4", "webm", "mov", "avi", "mkv", "m4v", "mpeg", "mpg"\]/);
  assert.match(viewer, /<video controls muted playsInline preload="metadata" src=\{url\}/);
  assert.match(viewer, /browser codec support/);
  assert.match(viewer, /"svg"\]\.includes\(ext\)/);
});


test("Windows Explorer stores uploaded binary files in IndexedDB instead of LocalStorage data URLs", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(explorer, /money102-win7-files-v1/);
  assert.match(explorer, /indexedDB\.open\(FILE_DB_NAME, 1\)/);
  assert.match(explorer, /objectStore\(FILE_STORE_NAME\)\.put\(file, id\)/);
  assert.match(explorer, /readUploadedFile\(entry\.storageId!/);
  assert.match(explorer, /storageId: id, file/);
  assert.doesNotMatch(explorer.slice(explorer.indexOf("async function uploadFiles"), explorer.indexOf("async function downloadEntry")), /FileReader|readAsDataURL/);
  assert.match(desktop, /file: undefined, storageId: undefined/);
});


test("Windows 7 desktop context menu supports icon sizing and sorting shortcuts", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /money102-win7-desktop-icon-size/);
  assert.match(desktop, /money102-win7-desktop-sort/);
  assert.match(desktop, /desktopIconSize === size/);
  assert.match(desktop, /desktopSortBy === option\.id/);
  assert.match(desktop, /desktopSortBy === "size"/);
  assert.match(desktop, /desktopSortBy === "type"/);
  assert.match(desktop, /desktopSortBy === "modified"/);
  assert.match(desktop, /sortedDesktopShortcuts\.map\(entry/);
  assert.match(desktop, /aria-label="Desktop icon size"/);
  assert.match(css, /win7-desktop-icons\.icon-small/);
  assert.match(css, /win7-desktop-icons\.icon-large/);
  assert.match(css, /win7-context-label/);
  assert.match(css, /win7-desktop-context button\.is-selected/);
});


test("Windows 7 shell supports the Alt+Tab task switcher and activates on Alt release", async () => {
  const shell = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(shell, /event\.altKey && event\.key === "Tab"/);
  assert.match(shell, /event\.shiftKey \? -1 : 1/);
  assert.match(shell, /function handleShellKeyUp\(event: KeyboardEvent\)/);
  assert.match(shell, /event\.key !== "Alt" \|\| !altTabOpen/);
  assert.match(shell, /setActive\(target\.id\)/);
  assert.match(shell, /win7-alt-tab-list/);
  assert.match(shell, /aria-label="Switch windows"/);
  assert.match(css, /\.win7-alt-tab-list button\.selected/);
});



test("Windows 7 Explorer preloads all Office test fixtures into a ready-to-open folder", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const registryStart = explorer.indexOf("const OFFICE_FIXTURES = [");
  const registryEnd = explorer.indexOf("] as const", registryStart);
  assert.ok(registryStart >= 0 && registryEnd > registryStart, "Office fixture registry must exist in Explorer");
  const registry = explorer.slice(registryStart, registryEnd);
  const extensions = registry.split('{ ext: "').slice(1).map(part => part.split('"')[0]);
  assert.equal(extensions.length, 31, "all 31 Office samples must be preloaded");
  assert.equal(new Set(extensions).size, 31, "fixture extensions must be unique");
  for (const ext of ["doc", "docx", "docm", "dot", "dotx", "dotm", "xls", "xlsx", "xlsm", "xlt", "xltx", "xltm", "ppt", "pptx", "pptm", "pot", "potx", "potm", "pps", "ppsx", "ppsm", "rtf", "odt", "ott", "fodt", "ods", "ots", "fods", "odp", "otp", "fodp"]) {
    assert.ok(extensions.includes(ext), "missing bundled fixture ." + ext);
  }
  assert.match(explorer, /id: OFFICE_TEST_FOLDER_ID, name: "Office Test Lab"/);
  assert.match(explorer, /parentId: OFFICE_TEST_FOLDER_ID/);
  assert.match(explorer, /loadBundledOfficeFixtures\(\)/);
  assert.match(explorer, /storeUploadedFile\(storageId, file\)/);
  assert.match(explorer, /money102-win7-office-fixtures-v1/);
  assert.match(explorer, /setEntries\(current =>/);
});

test("Windows 7 routes spreadsheet files to the read-only table viewer while keeping Word and PowerPoint on Office Engine", async () => {
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const normalizer = await readFile(new URL("../src/office-normalize.js", import.meta.url), "utf8");
  const spreadsheetViewer = await readFile(new URL("../src/SpreadsheetViewer.tsx", import.meta.url), "utf8");
  const spreadsheetWorker = await readFile(new URL("../src/spreadsheet.worker.ts", import.meta.url), "utf8");
  const officeSuite = await readFile(new URL("../src/OfficeSuite.tsx", import.meta.url), "utf8");
  assert.match(viewer, /const spreadsheet = csv \|\| \["xlsx", "xls", "xlsm", "xlsb"/);
  assert.match(viewer, /const basicOffice = \["docx", "pptx"\]/);
  assert.match(viewer, /: spreadsheet \? <SpreadsheetViewer entry=\{entry\} blob=\{blob\}/);
  assert.match(viewer, /const office = \["doc", "dot", "docx", "docm", "dotx", "dotm", "ppt"/);
  assert.doesNotMatch(viewer.match(/const office = \[([^\]]+)\]/)?.[1] || "", /"xls[xmb]?"/);
  assert.match(spreadsheetViewer, /<table className="w2k-spreadsheet-table"/);
  assert.match(spreadsheetViewer, /w2k-spreadsheet-table-scroll/);
  assert.match(spreadsheetViewer, /Download original/);
  assert.match(spreadsheetWorker, /XLSX\.read/);
  assert.match(spreadsheetWorker, /MAX_PREVIEW_CELLS = 100_000/);
  assert.match(viewer, /<OfficeSuite entry=\{entry\} blob=\{blob\}/);
  assert.match(officeSuite, /<DocViewer[\s\S]*?editable[\s\S]*?allowSave/);
  assert.match(normalizer, /embedded VBA macro code is removed/);
  for (const ext of ["doc", "xls", "ppt", "rtf", "odp"]) assert.ok(explorer.includes('"'+ext+'"'), "missing "+ext+" in Documents library");
});

test("Launching Word, Excel and PowerPoint creates a fresh blank Office file", () => {
  assert.match(desktop, /const OFFICE_NEW_FILE = \{/);
  assert.match(desktop, /sample\.docx\.b64/);
  assert.match(desktop, /sample\.xlsx\.b64/);
  assert.match(desktop, /sample\.pptx\.b64/);
  assert.match(desktop, /async function createNewOfficeDocument\(/);
  assert.match(desktop, /await createBlankOfficeFile\(kind, filename\)/);
  assert.match(desktop, /parentId: "documents"/);
  assert.match(desktop, /openDocument\(entry\)/);
  const launcher = desktop.slice(desktop.indexOf("function openApp"), desktop.indexOf("function togglePin"));
  assert.match(launcher, /createNewOfficeDocument\(id as keyof typeof OFFICE_NEW_FILE\)/);
  assert.doesNotMatch(launcher, /office-fixture-entry-/);
  assert.match(desktop, /<w:body><w:p\/>/);
  assert.match(desktop, /<sheetData><\/sheetData>/);
  assert.match(desktop, /const blankTree =/);
});


test("Windows 7 document viewer previews PDF, still images, animated images and browser-playable media without requiring download", async () => {
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(viewer, /previewMime: Record<string, string>/);
  assert.match(viewer, /pdf: "application\/pdf"/);
  assert.match(viewer, /new Blob\(\[blob\], \{ type: expected \}\)/);
  assert.match(viewer, /<iframe className="w2k-document-pdf" src=\{url\}/);
  assert.match(viewer, /<img src=\{url\} alt=\{entry.name\}/);
  assert.match(viewer, /<video controls muted playsInline preload="metadata" src=\{url\}/);
  assert.match(viewer, /"gif"/);
  assert.match(viewer, /"webp"/);
  assert.match(viewer, /"avif"/);
  assert.match(viewer, /"apng"/);
  assert.match(explorer, /pictures: \[.*"apng".*\]/);
  assert.match(viewer, /function download\(\)/);
});

test("Windows 7 includes a working media viewer app and bundled PDF/image samples", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/MediaViewerApp.tsx", import.meta.url), "utf8");
  assert.match(explorer, /function samplePdfDataUrl\(\)/);
  assert.match(explorer, /Sample PDF\.pdf/);
  assert.match(explorer, /Sample landscape\.svg/);
  assert.match(explorer, /Animated sample\.svg/);
  assert.match(desktop, /id: "media-viewer", title: "Media & Photo Viewer"/);
  assert.match(desktop, /<MediaViewerApp entries=\{entries\}/);
  assert.match(app, /Windows Media & Photo Viewer/);
  assert.match(app, /mediaTypes/);
  assert.match(app, /<DocumentViewer key=\{selected.id\} entry=\{selected\}/);
  assert.match(viewer, /imageZoom/);
  assert.match(viewer, /imageRotation/);
  assert.match(viewer, /w2k-document-pdf/);
  assert.match(viewer, /<img src=\{url\}/);
});

test("Windows 7 media test library includes animated GIF and playable MP4 examples", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const viewer = await readFile(new URL("../src/DocumentViewer.tsx", import.meta.url), "utf8");
  const app = await readFile(new URL("../src/MediaViewerApp.tsx", import.meta.url), "utf8");
  assert.match(explorer, /data:image\/gif;base64,/);
  assert.match(explorer, /data:video\/mp4;base64,/);
  assert.match(explorer, /Animated GIF sample\.gif/);
  assert.match(explorer, /Sample video\.mp4/);
  assert.match(viewer, /"gif"/);
  assert.match(viewer, /mp4: "video\/mp4"/);
  assert.match(app, /mediaTypes/);
});

test("Windows 7 Explorer context menus provide media actions, refresh, sorting and additional view modes", async () => {
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(explorer, /"details" \| "icons" \| "list" \| "tiles"/);
  assert.match(explorer, /setView\("list"\)/);
  assert.match(explorer, /setView\("tiles"\)/);
  assert.match(explorer, /setSortBy\("modified"\)/);
  assert.match(explorer, /setSortBy\("size"\)/);
  assert.match(explorer, /setNotice\("Opening " \+ entry\.name \+ " in the media player\."/);
  assert.match(explorer, /setNotice\("Previewing " \+ entry\.name/);
  assert.match(explorer, />▶ Play<\/button>/);
  assert.match(explorer, />Preview<\/button>/);
  assert.match(explorer, />Refresh<\/button>/);
  assert.match(css, /\.win7-file-icons\.is-list/);
  assert.match(css, /\.win7-file-icons\.is-tiles/);
});

test("Windows 7 desktop exposes persistent icon arrangement and grid preferences", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /money102-win7-auto-arrange/);
  assert.match(desktop, /money102-win7-align-grid/);
  assert.match(desktop, /Auto arrange icons/);
  assert.match(desktop, /Align icons to grid/);
  assert.match(desktop, /aria-checked={desktopAutoArrange}/);
  assert.match(desktop, /aria-checked={desktopAlignGrid}/);
  assert.match(desktop, /if \(!desktopAutoArrange\) return 0/);
  assert.match(desktop, /desktopIconStyle\(id: string, index: number\)/);
  assert.match(css, /\.win7-desktop-icons\.align-grid/);
  assert.match(css, /\.win7-desktop-icons\.free-layout/);
});

test("Windows 7 desktop supports manual shortcut ordering and desktop clock/calendar gadgets", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /beginDesktopIconDrag\(/);
  assert.match(desktop, /moveDesktopIcon\(/);
  assert.match(desktop, /setDesktopIconPositions\(current =>/);
  assert.match(desktop, /money102-win7-icon-positions/);
  assert.match(desktop, /setGadgetPickerOpen\(true\)/);
  assert.match(desktop, /money102-win7-clock-gadget/);
  assert.match(desktop, /money102-win7-calendar-gadget/);
  assert.match(desktop, /Desktop Gadgets/);
  assert.match(desktop, /win7-gadget-calendar-grid/);
  assert.match(css, /\.win7-desktop-gadgets/);
  assert.match(css, /\.win7-gadget-picker/);
  assert.match(css, /\.win7-desktop-icons\.free-layout>button\{touch-action:none/);
});

test("Windows 7 desktop sorting restores auto-arrange and display reports the live viewport", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const controlPanel = await readFile(new URL("../src/Windows7ControlPanel.tsx", import.meta.url), "utf8");
  assert.match(desktop, /setDesktopAutoArrange\(true\)/);
  assert.match(desktop, /money102-win7-auto-arrange/);
  assert.match(desktop, /onPointerDown=\{event=>beginDesktopIconDrag/);
  assert.match(controlPanel, /window\.innerWidth/);
  assert.match(controlPanel, /window\.innerHeight/);
  assert.match(controlPanel, /Screen resolution/);
  assert.match(controlPanel, /cannot change your physical monitor resolution/);
});

test("Windows 7 desktop separates blank-area and item context menus", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(desktop, /target\.closest\("\.win7-desktop-icons button"\)/);
  assert.match(desktop, /\.win7-desktop-gadgets,\.win7-window,\.win7-properties-backdrop/);
  assert.match(desktop, /setDesktopShortcutMenu\(null\); setDesktopShortcutSelected\(null\)/);
  assert.match(desktop, /showShortcutContext\(e, entry\.id\)/);
  assert.match(desktop, /showShortcutContext\(event,"system:computer"\)/);
  assert.match(desktop, /role="menu" aria-label=\{contextEntry/);
  assert.match(desktop, /Open with/);
  assert.match(desktop, /window\.prompt\("Rename"/);
  assert.match(desktop, /deleteDesktopShortcuts\(desktopSelection\.includes\(contextEntry\.id\)/);
});

test("Windows 7 item context menus close on outside click and remain within the viewport", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /if \(desktopShortcutMenu\) setDesktopShortcutMenu\(null\)/);
  assert.match(desktop, /type MouseEvent/);
  assert.match(css, /\.win7-shortcut-context\{max-height:min\(420px,calc\(100vh - 56px\)\);overflow-y:auto/);
});


test("Windows 7 desktop supports persistent free-position icon dragging and optional grid snapping", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(desktop, /money102-win7-icon-positions/);
  assert.match(desktop, /function desktopIconStyle\(/);
  assert.match(desktop, /function beginDesktopIconDrag\(/);
  assert.match(desktop, /function moveDesktopIcon\(/);
  assert.match(desktop, /for \(const id of desktopIconDrag\.ids\)/);
  assert.match(desktop, /if \(desktopAlignGrid\)/);
  assert.match(desktop, /onPointerDown=\{event => beginDesktopIconDrag/);
  assert.match(desktop, /moveDesktopIcon\(event\)/);
  assert.match(desktop, /event.key === "F2"/);
  assert.match(desktop, /event.key === "Enter"/);
  assert.match(desktop, /ArrowUp/);
  assert.match(desktop, /event.key === "F5"/);
});


test("Windows 7 desktop context menu can create folders and text documents as desktop shortcuts", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(desktop, /function createDesktopShortcut\(kind: "folder" \| "file"\)/);
  assert.match(desktop, /createDesktopShortcut\("folder"\)/);
  assert.match(desktop, /createDesktopShortcut\("file"\)/);
  assert.match(desktop, /parentId: "documents"/);
  assert.match(desktop, /setDesktopShortcuts\(current => current\.includes\(entry\.id\)/);
  assert.match(desktop, />Text Document<\/button>/);
});


test("Windows 7 desktop shortcut Properties opens a details dialog", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(desktop, /setDesktopPropertiesEntry\(contextEntry\)/);
  assert.match(desktop, /win7-desktop-properties/);
  assert.match(desktop, /Date modified:/);
  assert.match(desktop, /desktopEntryLocation\(desktopPropertiesEntry\)/);
});


test("Windows 7 desktop has distinct automatic-flow and manual-position layout modes", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /desktopIconDidDragRef/);
  assert.match(desktop, /startX: event\.clientX, startY: event\.clientY/);
  assert.match(desktop, /Math\.hypot\(event\.clientX - desktopIconDrag\.startX/);
  assert.match(css, /\.win7-desktop-icons\.auto-arrange\{[\s\S]*?grid-auto-flow:column/);
  assert.match(css, /\.win7-desktop-icons\.manual-order\{[\s\S]*?width:calc\(100% - 20px\)/);
  assert.match(css, /\.win7-desktop-icons\.manual-order>button\{position:absolute\}/);
});

test("Windows 7 desktop folders open directly in their own Explorer window", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(desktop, /openApp\("folder-" \+ entry\.id\)/);
  assert.match(desktop, /item\.id\.startsWith\("folder-"\) \? <WindowsExplorer key=\{item\.id\} initialEntryId=\{item\.id\.slice\(7\)\}/);
  assert.match(explorer, /if \(!initialEntryId\) return/);
  assert.match(explorer, /setFolderId\(target\.kind === "folder" \? target\.id : target\.parentId\)/);
});

test("Windows 7 desktop Date modified sorting compares actual date values", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(desktop, /const modifiedTime = \(value: string\)/);
  assert.match(desktop, /rawYear > 2400 \? rawYear - 543 : rawYear/);
  assert.match(desktop, /modifiedTime\(b\.modified\) - modifiedTime\(a\.modified\)/);
});


test("Windows 7 system icon menus expose Computer properties and Recycle Bin empty action", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const controlPanel = await readFile(new URL("../src/Windows7ControlPanel.tsx", import.meta.url), "utf8");
  const explorer = await readFile(new URL("../src/WindowsExplorer.tsx", import.meta.url), "utf8");
  assert.match(desktop, /contextSystemId === "computer".*openApp\("system"\)/);
  assert.match(desktop, /contextSystemId === "recycle".*Empty Recycle Bin/);
  assert.match(desktop, /async function emptyDesktopRecycleBin\(\)/);
  assert.match(desktop, /removeUploadedFile\(entry\.storageId!/);
  assert.match(desktop, /item\.id === "system" \? "system"/);
  assert.match(controlPanel, /initialPage\?: "home" \| "appearance" \| "display" \| "system"/);
  assert.match(explorer, /export async function removeUploadedFile/);
});


test("Windows 7 desktop gadgets are movable, persist their positions and render an analog clock", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /money102-win7-gadget-positions/);
  assert.match(desktop, /function beginGadgetDrag\(/);
  assert.match(desktop, /function moveGadget\(/);
  assert.match(desktop, /onPointerDown=\{event=>beginGadgetDrag\(event,"clock"\)\}/);
  assert.match(desktop, /onPointerDown=\{event=>beginGadgetDrag\(event,"calendar"\)\}/);
  assert.match(desktop, /aria-label="Analog clock"/);
  assert.match(desktop, /clock\.getSeconds\(\)\*6/);
  assert.match(css, /\.win7-gadget-drag-handle\{[\s\S]*?cursor:grab/);
  assert.match(css, /\.win7-desktop-gadgets\{position:absolute;inset:0;right:auto;top:0;display:block/);
});


test("Windows 7 desktop supports Ctrl/Shift multi-selection and deleting selected file groups", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  assert.match(desktop, /const \[desktopSelection, setDesktopSelection\] = useState<string\[\]>\(\[\]\)/);
  assert.match(desktop, /function selectDesktopIcon\(/);
  assert.match(desktop, /desktopSelectionAnchor/);
  assert.match(desktop, /event\.ctrlKey \|\| event\.metaKey/);
  assert.match(desktop, /event\.shiftKey && \(desktopSelectionAnchor \|\| desktopShortcutSelected\)/);
  assert.match(desktop, /event\.key\.toLowerCase\(\) === "a"/);
  assert.match(desktop, /function deleteDesktopShortcuts\(shortcutIds: string\[\]\)/);
  assert.match(desktop, /deleteDesktopShortcuts\(desktopSelection\.length \? desktopSelection/);
  assert.match(desktop, /desktopSelection\.includes\(entry\.id\)/);
});


test("Windows 7 desktop supports drag-marquee selection of multiple icons", async () => {
  const desktop = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const css = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(desktop, /function beginDesktopMarquee\(/);
  assert.match(desktop, /function moveDesktopMarquee\(/);
  assert.match(desktop, /querySelectorAll<HTMLButtonElement>\("\[data-desktop-id\]"\)/);
  assert.match(desktop, /setDesktopSelection\(selected\)/);
  assert.match(desktop, /win7-desktop-selection-marquee/);
  assert.match(css, /\.win7-desktop-selection-marquee\{position:fixed/);
});


test("Windows 7 desktop icon surface spans the desktop so free-positioned icons can move horizontally", () => {
  assert.match(css, /\.win7-desktop-icons\{position:absolute;inset:12px 0 48px 10px/);
  assert.match(desktop, /const maxX = Math\.max\(0, \(desktopIconsRef\.current\?\.clientWidth \|\| window\.innerWidth - 20\) - 88\)/);
  assert.match(desktop, /event\.currentTarget\.setPointerCapture\(event\.pointerId\)/);
});


test("Windows 7 desktop moves a multi-selected icon group while preserving relative positions", () => {
  assert.match(desktop, /ids = desktopSelection\.includes\(id\) && desktopSelection\.length > 1 \? desktopSelection : \[id\]/);
  assert.match(desktop, /origins = Object\.fromEntries\(ids\.map\(selectedId/);
  assert.match(desktop, /for \(const id of desktopIconDrag\.ids\)/);
  assert.match(desktop, /const dx = x - primary\.x/);
  assert.match(desktop, /const dy = y - primary\.y/);
});


test("Align to grid uses the selected icon size and clamps positions to the desktop surface", () => {
  assert.match(desktop, /const rowHeight = desktopIconSize === "small" \? 76 : desktopIconSize === "large" \? 108 : 92/);
  assert.match(desktop, /Math\.round\(pos\.y\/rowHeight\)\*rowHeight/);
  assert.match(desktop, /Math\.min\(maxY,Math\.round\(pos\.y\/rowHeight\)\*rowHeight\)/);
});


test("Windows 7 Personalization can preview, load and persist a custom desktop wallpaper", async () => {
  const controlPanel = await readFile(new URL("../src/Windows7ControlPanel.tsx", import.meta.url), "utf8");
  const desktopSource = await readFile(new URL("../src/Windows7Desktop.tsx", import.meta.url), "utf8");
  const cssSource = await readFile(new URL("../src/win7.css", import.meta.url), "utf8");
  assert.match(controlPanel, /wallpaper: "default" \| "aurora" \| "solid" \| "custom"/);
  assert.match(controlPanel, /accept="image\/png,image\/jpeg,image\/webp,image\/gif,image\/bmp"/);
  assert.match(controlPanel, /file\.size > 1500 \* 1024/);
  assert.match(controlPanel, /reader\.readAsDataURL\(file\)/);
  assert.match(controlPanel, /customWallpaper: reader\.result/);
  assert.match(desktopSource, /appearance\.wallpaper === "custom" && appearance\.customWallpaper/);
  assert.match(cssSource, /\.win7-wallpaper-browse\{/);
});


test("Windows 7 desktop item Properties reports the actual nested parent path", () => {
  const desktopSource = desktop;
  assert.match(desktopSource, /function desktopEntryLocation\(entry: Entry\)/);
  assert.match(desktopSource, /if \(parentId === "documents"\) \{ segments\.unshift\("Documents"\); break \}/);
  assert.match(desktopSource, /segments\.unshift\(parent\.name\)/);
  assert.match(desktopSource, /desktopEntryLocation\(desktopPropertiesEntry\)/);
  assert.doesNotMatch(desktopSource, /<b>Location:<\/b><span>Computer\\Documents<\/span>/);
});


test("Windows 7 desktop Recycle Bin icon changes when deleted entries exist", () => {
  assert.match(desktop, /full=\{entries\.some\(entry => entry\.deleted\)\}/);
  assert.match(desktop, /full \? "#b5e4f2" : "#d8edf5"/);
});
