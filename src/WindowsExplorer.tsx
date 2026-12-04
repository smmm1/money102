import { createContext, useContext, useMemo, useRef, useState, useEffect, type Dispatch, type MouseEvent, type ReactNode, type SetStateAction } from "react"

export type Entry = { id: string; name: string; kind: "folder" | "file"; parentId: string | null; size: number; modified: string; deleted: boolean; content?: string; file?: File }
type ExplorerContextValue = {
  entries: Entry[]; setEntries: Dispatch<SetStateAction<Entry[]>>
  desktopShortcuts: string[]; setDesktopShortcuts: Dispatch<SetStateAction<string[]>>
  openDocument: (entry: Entry) => void; setOpenDocument: Dispatch<SetStateAction<(entry: Entry) => void>>
}
const ExplorerStore = createContext<ExplorerContextValue | null>(null)
const now = () => new Date().toLocaleDateString("th-TH")
const seed: Entry[] = [
  { id: "documents", name: "My Documents", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "pictures", name: "My Pictures", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "downloads", name: "Downloads", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "readme", name: "Welcome.txt", kind: "file", parentId: "documents", size: 126, modified: now(), deleted: false, content: "Welcome to Windows 2000 Web Desktop.\n\nThis is a temporary Phase 3 workspace. Files are not saved permanently." },

  { id: "notes", name: "Notes", kind: "folder", parentId: "documents", size: 0, modified: now(), deleted: false },
  { id: "sample-image", name: "Sample image.jpg", kind: "file", parentId: "pictures", size: 248000, modified: now(), deleted: false },
]
export function WindowsExplorerProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>(seed)
  const [desktopShortcuts, setDesktopShortcuts] = useState<string[]>([])
  const [openDocument, setOpenDocument] = useState<(entry: Entry) => void>(() => () => {})
  return <ExplorerStore.Provider value={{ entries, setEntries, desktopShortcuts, setDesktopShortcuts, openDocument, setOpenDocument }}>{children}</ExplorerStore.Provider>
}
export function useWindowsExplorerStore() {
  const store = useContext(ExplorerStore)
  if (!store) throw new Error("useWindowsExplorerStore must be used inside WindowsExplorerProvider")
  return store
}
function fileIcon(entry: Entry) {
  if (entry.kind === "folder") return "📁"
  const ext = entry.name.split(".").pop()?.toLowerCase()
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext || "")) return "🖼️"
  if (ext === "pdf") return "📕"
  if (["xls", "xlsx", "csv"].includes(ext || "")) return "📊"
  if (["doc", "docx", "txt"].includes(ext || "")) return "📄"
  return "📦"
}
function formatSize(bytes: number) {
  if (bytes === 0) return "0 bytes"
  if (bytes < 1024) return bytes + " bytes"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
  return (bytes / (1024 * 1024)).toFixed(1) + " MB"
}
export default function WindowsExplorer({ initialLocation = "computer", initialEntryId }: { initialLocation?: "computer" | "recycle"; initialEntryId?: string | null }) {
  const { entries, setEntries, desktopShortcuts, setDesktopShortcuts, openDocument } = useWindowsExplorerStore()
  const [location, setLocation] = useState<"computer" | "recycle">(initialLocation)
  const [folderId, setFolderId] = useState<string | null>(null)
  const [history, setHistory] = useState<Array<{ location: "computer" | "recycle"; folderId: string | null }>>([{ location: initialLocation, folderId: null }])
  const [historyIndex, setHistoryIndex] = useState(0)
  const [menuOpen, setMenuOpen] = useState<string | null>(null)
  const [showFolders, setShowFolders] = useState(true)
  const [showSearch, setShowSearch] = useState(false)
  const [selected, setSelected] = useState<string[]>([])
  const [lastSelected, setLastSelected] = useState<string | null>(null)
  const [query, setQuery] = useState("")
  const [view, setView] = useState<"details" | "icons">("details")
  const [clipboard, setClipboard] = useState<{ ids: string[]; cut: boolean } | null>(null)
  const [properties, setProperties] = useState<Entry | null>(null)
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; id: string | null } | null>(null)
  const [notice, setNotice] = useState("Temporary workspace — changes disappear after closing or refreshing.")
  const uploadRef = useRef<HTMLInputElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (!initialEntryId) return
    const target = entries.find(entry => entry.id === initialEntryId && !entry.deleted)
    if (!target) return
    setLocation("computer"); setFolderId(target.kind === "folder" ? target.id : target.parentId); setQuery(""); setSelected([target.id])
  }, [initialEntryId])
  const currentFolder = entries.find(entry => entry.id === folderId && entry.kind === "folder" && !entry.deleted)
  const visible = useMemo(() => {
    if (location === "recycle") return entries.filter(entry => entry.deleted && (!query.trim() || entry.name.toLowerCase().includes(query.trim().toLowerCase())))
    if (query.trim()) return entries.filter(entry => !entry.deleted && entry.name.toLowerCase().includes(query.trim().toLowerCase()))
    return entries.filter(entry => !entry.deleted && entry.parentId === folderId)
  }, [entries, folderId, location, query])
  const ancestors = useMemo(() => {
    const chain: Entry[] = []; let cursor = currentFolder
    while (cursor) { chain.unshift(cursor); cursor = entries.find(entry => entry.id === cursor?.parentId && entry.kind === "folder" && !entry.deleted) }
    return chain
  }, [currentFolder, entries])
  function navigate(id: string | null, nextLocation: "computer" | "recycle" = "computer", record = true) {
    setFolderId(id); setLocation(nextLocation); setQuery(""); setSelected([]); setContextMenu(null); setMenuOpen(null)
    if (record) { const next = { location: nextLocation, folderId: id }; setHistory(items => [...items.slice(0, historyIndex + 1), next]); setHistoryIndex(index => index + 1) }
  }
  function goBack() { if (historyIndex <= 0) return; const index = historyIndex - 1; const target = history[index]; setHistoryIndex(index); navigate(target.folderId, target.location, false) }
  function goForward() { if (historyIndex >= history.length - 1) return; const index = historyIndex + 1; const target = history[index]; setHistoryIndex(index); navigate(target.folderId, target.location, false) }
  function goUp() { if (location === "recycle") { navigate(null); return } if (folderId) navigate(currentFolder?.parentId ?? null) }
  function isDescendant(id: string, ancestorId: string): boolean {
    let cursor = entries.find(entry => entry.id === id)
    while (cursor?.parentId) { if (cursor.parentId === ancestorId) return true; cursor = entries.find(entry => entry.id === cursor?.parentId) }
    return false
  }
  function subtreeIds(id: string): string[] {
    return [id, ...entries.filter(entry => entry.parentId === id).flatMap(entry => subtreeIds(entry.id))]
  }
  function nameExists(name: string, parentId: string | null, except: string[] = []) {
    return entries.some(entry => !entry.deleted && !except.includes(entry.id) && entry.parentId === parentId && entry.name.toLocaleLowerCase() === name.toLocaleLowerCase())
  }
  function createFolder() {
    if (location !== "computer") return
    const value = window.prompt("Folder name")
    if (!value?.trim()) return
    const name = value.trim()
    if (nameExists(name, folderId)) { setNotice("An item with that name already exists in this folder."); return }
    setEntries(items => [...items, { id: crypto.randomUUID(), name, kind: "folder", parentId: folderId, size: 0, modified: now(), deleted: false }])
    setNotice("Folder created.")
  }
  function renameSelected() {
    if (selected.length !== 1) return
    const target = entries.find(entry => entry.id === selected[0] && !entry.deleted)
    if (!target) return
    const value = window.prompt("New name", target.name)
    if (!value?.trim()) return
    const name = value.trim()
    if (nameExists(name, target.parentId, [target.id])) { setNotice("Rename blocked: another item already uses that name."); return }
    setEntries(items => items.map(entry => entry.id === target.id ? { ...entry, name, modified: now() } : entry))
    setNotice("Item renamed.")
  }
  function deleteSelected() {
    const ids = [...new Set(selected.flatMap(subtreeIds))]
    if (!ids.length) return
    setEntries(items => items.map(entry => ids.includes(entry.id) ? { ...entry, deleted: true, modified: now() } : entry))
    setSelected([]); setNotice("Selected items and their contents moved to Recycle Bin.")
  }
  function restoreSelected() {
    const restoreIds = selected.flatMap(id => {
      const collected = subtreeIds(id)
      let cursor = entries.find(entry => entry.id === id)
      while (cursor?.parentId) {
        const parent = entries.find(entry => entry.id === cursor?.parentId)
        if (!parent?.deleted) break
        collected.push(...subtreeIds(parent.id))
        cursor = parent
      }
      return collected
    })
    const ids = [...new Set(restoreIds)]
    const restoreEntries = entries.filter(entry => ids.includes(entry.id))
    const collision = restoreEntries.some(entry => {
      const parent = entries.find(item => item.id === entry.parentId)
      return !ids.includes(entry.parentId || "") && nameExists(entry.name, entry.parentId, ids) && (!parent || !parent.deleted)
    })
    if (collision) { setNotice("Restore blocked: an item with the same name already exists in the original folder."); return }
    setEntries(items => items.map(entry => ids.includes(entry.id) ? { ...entry, deleted: false, modified: now() } : entry))
    setSelected([]); setNotice("Items restored with their folder structure.")
  }
  function permanentlyDelete() {
    if (!selected.length || !window.confirm("Permanently delete the selected items and all contents?")) return
    const ids = new Set(selected.flatMap(subtreeIds))
    setEntries(items => items.filter(entry => !ids.has(entry.id)))
    setSelected([]); setNotice("Items permanently deleted from this temporary session.")
  }
  function copySelected(cut = false) {
    const valid = selected.filter(id => entries.some(entry => entry.id === id && !entry.deleted))
    if (!valid.length) return
    setClipboard({ ids: valid, cut }); setNotice(cut ? "Cut: choose a destination and select Paste." : "Copied: choose a destination and select Paste.")
  }
  function cloneTree(entry: Entry, parentId: string | null): Entry[] {
    const clone = { ...entry, id: crypto.randomUUID(), parentId, deleted: false, modified: now() }
    const children = entries.filter(child => child.parentId === entry.id && !child.deleted)
    return [clone, ...children.flatMap(child => cloneTree(child, clone.id))]
  }
  function pasteItems() {
    if (!clipboard || location !== "computer") return
    const moving = entries.filter(entry => clipboard.ids.includes(entry.id) && !entry.deleted)
    if (!moving.length) { setClipboard(null); return }
    if (moving.some(entry => entry.id === folderId || (entry.kind === "folder" && isDescendant(folderId || "", entry.id)))) {
      setNotice("A folder cannot be moved or copied into itself or one of its descendants."); return
    }
    const excluded = clipboard.cut ? moving.map(entry => entry.id) : []
    if (moving.some(entry => nameExists(entry.name, folderId, excluded))) { setNotice("Paste blocked: the destination already contains an item with the same name."); return }
    if (clipboard.cut) {
      const ids = new Set(moving.flatMap(entry => subtreeIds(entry.id)))
      setEntries(items => items.map(entry => ids.has(entry.id) ? { ...entry, parentId: moving.some(root => root.id === entry.id) ? folderId : entry.parentId, modified: now() } : entry))
      setClipboard(null); setNotice("Items moved.")
    } else {
      const clones = moving.flatMap(entry => cloneTree(entry, folderId))
      setEntries(items => [...items, ...clones]); setNotice("Items copied.")
    }
    setSelected([])
  }
  function uploadFiles(files: FileList | null) {
    if (!files?.length || location !== "computer") return
    const usedNames = new Set(entries.filter(entry => !entry.deleted && entry.parentId === folderId).map(entry => entry.name.toLocaleLowerCase()))
    const added = Array.from(files).filter(file => { const key = file.name.toLocaleLowerCase(); if (usedNames.has(key)) return false; usedNames.add(key); return true }).map(file => ({
      id: crypto.randomUUID(), name: file.name, kind: "file" as const, parentId: folderId,
      size: file.size, modified: now(), deleted: false, file,
    }))
    setEntries(items => [...items, ...added])
    setNotice(added.length + " file(s) added to this temporary session." + (added.length < files.length ? " Duplicate names were skipped." : ""))
    if (uploadRef.current) uploadRef.current.value = ""
  }
  function downloadEntry(entry: Entry) {
    let blob: Blob | null = null
    if (entry.file) blob = entry.file
    else if (entry.content) blob = new Blob([entry.content], { type: "text/plain;charset=utf-8" })
    if (!blob) { setNotice("This sample item has no file content. Upload a file to test downloads."); return }
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = entry.name; anchor.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  function activate(entry: Entry) { if (entry.kind === "folder") navigate(entry.id); else openDocument(entry) }
  function selectEntry(event: MouseEvent, id: string) {
    if (event.shiftKey && lastSelected) {
      const a = visible.findIndex(item => item.id === lastSelected); const b = visible.findIndex(item => item.id === id)
      if (a >= 0 && b >= 0) setSelected(visible.slice(Math.min(a, b), Math.max(a, b) + 1).map(item => item.id))
      else setSelected([id])
    } else if (event.ctrlKey || event.metaKey) setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
    else setSelected([id])
    setLastSelected(id); setContextMenu(null)
  }
  function sendToDesktop() {
    const ids = selected.filter(id => entries.some(entry => entry.id === id && !entry.deleted))
    if (!ids.length) return
    setDesktopShortcuts(current => [...new Set([...current, ...ids])])
    setNotice(ids.length + " desktop shortcut(s) created.")
  }
  function showContextMenu(event: MouseEvent, id: string | null) {
    event.preventDefault()
    if (id && !selected.includes(id)) setSelected([id])
    setContextMenu({ x: Math.min(event.clientX, window.innerWidth - 190), y: Math.min(event.clientY, window.innerHeight - 250), id })
  }
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && ["INPUT", "TEXTAREA"].includes(target.tagName)) return
      if (event.key === "Escape") { setContextMenu(null); setProperties(null); return }
      if (event.key === "Delete") { event.preventDefault(); location === "recycle" ? permanentlyDelete() : deleteSelected() }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a") { event.preventDefault(); setSelected(visible.map(item => item.id)) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "c") { event.preventDefault(); copySelected(false) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "x") { event.preventDefault(); copySelected(true) }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "v") { event.preventDefault(); pasteItems() }
    }
    window.addEventListener("keydown", onKeyDown)
    return () => window.removeEventListener("keydown", onKeyDown)
  })
  const selectedEntry = selected.length === 1 ? entries.find(entry => entry.id === selected[0]) || null : null
  function renderFolderTree(parentId: string | null, depth = 0): ReactNode {
    return entries.filter(entry => entry.kind === "folder" && !entry.deleted && entry.parentId === parentId).map(entry => <div key={entry.id}>
      <button className={`w2k-tree-item ${folderId === entry.id && location === "computer" ? "is-current" : ""}`} style={{ paddingLeft: 8 + depth * 14 }} onClick={() => navigate(entry.id)}><span>📁</span>{entry.name}</button>
      {renderFolderTree(entry.id, depth + 1)}
    </div>)
  }
  function folderBytes(id: string): number {
    return entries.filter(entry => entry.parentId === id && !entry.deleted).reduce((sum, entry) => sum + (entry.kind === "folder" ? folderBytes(entry.id) : entry.size), 0)
  }
  return <div className="w2k-explorer" onClick={() => { if (contextMenu) setContextMenu(null); if (menuOpen) setMenuOpen(null) }} onContextMenu={event => { if (event.target === event.currentTarget) showContextMenu(event, null) }}>
    <nav className="w2k-explorer-menubar" aria-label="Explorer menu">{["File","Edit","View","Favorites","Tools","Help"].map(label => <div className="w2k-menu-wrap" key={label}><button aria-expanded={menuOpen === label} onClick={event => { event.stopPropagation(); setMenuOpen(current => current === label ? null : label) }}>{label}</button>{menuOpen === label && <div className="w2k-menu-popup" onClick={event => event.stopPropagation()}>{(label === "File" ? [{name:"New Folder",run:createFolder},{name:"Upload",run:()=>uploadRef.current?.click()},{name:"Rename",run:renameSelected},{name:"Delete",run:deleteSelected},{name:"Properties",run:()=>selectedEntry && setProperties(selectedEntry)}] : label === "Edit" ? [{name:"Cut",run:()=>copySelected(true)},{name:"Copy",run:()=>copySelected(false)},{name:"Paste",run:pasteItems},{name:"Select All",run:()=>setSelected(visible.map(item=>item.id))}] : label === "View" ? [{name:"Folders pane",run:()=>setShowFolders(value=>!value)},{name:"Details",run:()=>setView("details")},{name:"Icons",run:()=>setView("icons")},{name:"Refresh",run:()=>{setQuery("");setSelected([])}}] : label === "Favorites" ? [{name:"My Computer",run:()=>navigate(null)},{name:"Recycle Bin",run:()=>navigate(null,"recycle")}] : label === "Tools" ? [{name:"Folder Options",run:()=>setNotice("Folder options are not available in this web workspace.")}] : [{name:"About Windows 2000",run:()=>setNotice("Windows 2000 Web Desktop — browser-based Explorer.")}]).map(action => <button key={action.name} onClick={()=>{action.run();setMenuOpen(null)}}>{action.name}</button>)}</div>}</div>)}</nav>
    <div className="w2k-explorer-toolbar">
      <button disabled={historyIndex <= 0} onClick={goBack}>◀ Back</button><button disabled={historyIndex >= history.length - 1} onClick={goForward}>Forward ▶</button><button disabled={!folderId && location !== "recycle"} onClick={goUp}>Up</button><span className="w2k-toolbar-separator" />
      <button aria-pressed={showSearch} onClick={() => setShowSearch(value => !value)}>Search</button><button aria-pressed={showFolders} onClick={() => setShowFolders(value => !value)}>Folders</button><button className="w2k-view-toggle" onClick={() => setView(current => current === "details" ? "icons" : "details")}>Views ▾</button>
      <input ref={uploadRef} type="file" multiple hidden onChange={event => uploadFiles(event.target.files)} />
    </div>
    <div className="w2k-explorer-address"><b>Address</b><button onClick={() => navigate(null)}>My Computer</button>
      {ancestors.map(item => <span key={item.id}>› <button onClick={() => navigate(item.id)}>{item.name}</button></span>)}
      {location === "recycle" && <strong>Recycle Bin</strong>}
    </div>
    {(showSearch || query) && <div className="w2k-explorer-search-row">
      <label className="w2k-explorer-search">Search <input ref={searchRef} autoFocus value={query} onChange={event => setQuery(event.target.value)} placeholder="Search files and folders" /></label>
      <button onClick={() => { setQuery(""); setShowSearch(false) }}>Close</button>
    </div>}
    <div className="w2k-explorer-workspace">
      {showFolders && <aside className="w2k-folder-pane"><div className="w2k-folder-pane-title">Folders</div><button className={`w2k-tree-item ${location === "computer" && !folderId ? "is-current" : ""}`} onClick={() => navigate(null)}><span>🖥️</span>My Computer</button>{renderFolderTree(null)}<button className={`w2k-tree-item w2k-tree-recycle ${location === "recycle" ? "is-current" : ""}`} onClick={() => navigate(null, "recycle")}><span>🗑️</span>Recycle Bin</button></aside>}
      <div className="w2k-explorer-body" onContextMenu={event => { if (event.target === event.currentTarget) showContextMenu(event, null) }}>
      {location === "computer" && !folderId && !query.trim() && <div className="w2k-explorer-section">Files Stored on This Computer</div>}
      {visible.length === 0 ? <div className="w2k-explorer-empty"><span>{location === "recycle" ? "🗑️" : "📂"}</span><b>{query ? "No matching items" : location === "recycle" ? "Recycle Bin is empty" : "This folder is empty"}</b><small>{query ? "Try another search term." : "Create a folder or upload files to get started."}</small></div>
        : view === "details" ? <table className="w2k-file-table"><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Date Modified</th></tr></thead>
          <tbody>{visible.map(entry => <tr key={entry.id} className={selected.includes(entry.id) ? "is-selected" : ""} onClick={event => selectEntry(event, entry.id)} onDoubleClick={() => activate(entry)} onContextMenu={event => showContextMenu(event, entry.id)}>
            <td><span className="w2k-file-icon">{fileIcon(entry)}</span>{entry.name}</td><td>{entry.kind === "folder" ? "File folder" : "File"}</td><td>{entry.kind === "folder" ? formatSize(folderBytes(entry.id)) : formatSize(entry.size)}</td><td>{entry.modified}</td>
          </tr>)}</tbody></table>
        : <div className="w2k-file-icons">{visible.map(entry => <button key={entry.id} className={selected.includes(entry.id) ? "is-selected" : ""} onClick={event => selectEntry(event, entry.id)} onDoubleClick={() => activate(entry)} onContextMenu={event => showContextMenu(event, entry.id)}><span>{fileIcon(entry)}</span><small>{entry.name}</small></button>)}</div>}
    </div>
      </div>
    <div className="w2k-explorer-status">{selected.length ? selected.length + " item(s) selected" : visible.length + " object(s)"} <span>{notice}</span></div>
    {contextMenu && <div className="w2k-context-menu" style={{ left: contextMenu.x, top: contextMenu.y }} onClick={event => event.stopPropagation()}>
      {contextMenu.id ? <><button onClick={() => { const entry = entries.find(item => item.id === contextMenu.id); if (entry) activate(entry); setContextMenu(null) }}>Open</button>
        <button disabled={location === "recycle"} onClick={() => { copySelected(false); setContextMenu(null) }}>Copy</button><button disabled={location === "recycle"} onClick={() => { copySelected(true); setContextMenu(null) }}>Cut</button>
        <button disabled={location === "recycle"} onClick={() => { renameSelected(); setContextMenu(null) }}>Rename</button>
        {location === "recycle" ? <><button onClick={() => { restoreSelected(); setContextMenu(null) }}>Restore</button><button onClick={() => { permanentlyDelete(); setContextMenu(null) }}>Delete Permanently</button></> : <><button onClick={() => { deleteSelected(); setContextMenu(null) }}>Delete</button><button onClick={() => { sendToDesktop(); setContextMenu(null) }}>Send to Desktop</button></>}
        <button onClick={() => { const entry = entries.find(item => item.id === contextMenu.id); setProperties(entry || null); setContextMenu(null) }}>Properties</button></>
        : <><button disabled={location === "recycle"} onClick={() => { createFolder(); setContextMenu(null) }}>New Folder</button><button disabled={!clipboard || location === "recycle"} onClick={() => { pasteItems(); setContextMenu(null) }}>Paste</button></>}
    </div>}
    {properties && <div className="w2k-properties-backdrop" onClick={() => setProperties(null)}><section className="w2k-properties" onClick={event => event.stopPropagation()}>
      <header>{fileIcon(properties)} {properties.name} — Properties</header><div><b>Name:</b> {properties.name}</div><div><b>Type:</b> {properties.kind === "folder" ? "File folder" : "File"}</div>
      <div><b>Location:</b> {properties.parentId ? entries.find(entry => entry.id === properties.parentId)?.name || "My Computer" : "My Computer"}</div>
      <div><b>Size:</b> {formatSize(properties.kind === "folder" ? folderBytes(properties.id) : properties.size)}</div><div><b>Date modified:</b> {properties.modified}</div>
      <p>Temporary Phase 3 item. Persistent storage is a separate Phase 4 task.</p><button onClick={() => setProperties(null)}>OK</button>
    </section></div>}
  </div>
}
