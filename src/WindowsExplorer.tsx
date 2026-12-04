import { createContext, useContext, useMemo, useRef, useState, type Dispatch, type MouseEvent, type ReactNode, type SetStateAction } from "react"

type Entry = {
  id: string
  name: string
  kind: "folder" | "file"
  parentId: string | null
  size: number
  modified: string
  deleted: boolean
  content?: string
  file?: File
}

const now = () => new Date().toLocaleDateString("th-TH")
const seed: Entry[] = [
  { id: "documents", name: "My Documents", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "pictures", name: "My Pictures", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "downloads", name: "Downloads", kind: "folder", parentId: null, size: 0, modified: now(), deleted: false },
  { id: "readme", name: "Welcome.txt", kind: "file", parentId: "documents", size: 126, modified: now(), deleted: false, content: "Welcome to Windows 2000 Web Desktop.\n\nThis is a Phase 3 Explorer prototype. Files are currently held in memory and are not saved permanently." },
  { id: "notes", name: "Notes", kind: "folder", parentId: "documents", size: 0, modified: now(), deleted: false },
  { id: "sample-image", name: "Sample image.jpg", kind: "file", parentId: "pictures", size: 248000, modified: now(), deleted: false },
]

const ExplorerStore = createContext<{ entries: Entry[]; setEntries: Dispatch<SetStateAction<Entry[]>> } | null>(null)

export function WindowsExplorerProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>(seed)
  return <ExplorerStore.Provider value={{ entries, setEntries }}>{children}</ExplorerStore.Provider>
}

function fileIcon(entry: Entry) {
  if (entry.kind === "folder") return "📁"
  const ext = entry.name.split(".").pop()?.toLowerCase()
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext || "")) return "🖼️"
  if (["pdf"].includes(ext || "")) return "📕"
  if (["xls", "xlsx", "csv"].includes(ext || "")) return "📊"
  if (["doc", "docx", "txt"].includes(ext || "")) return "📄"
  return "📦"
}

function formatSize(bytes: number) {
  if (!bytes) return "—"
  if (bytes < 1024) return bytes + " bytes"
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB"
  return (bytes / (1024 * 1024)).toFixed(1) + " MB"
}

export default function WindowsExplorer({ initialLocation = "computer" }: { initialLocation?: "computer" | "recycle" }) {
  const store = useContext(ExplorerStore)
  if (!store) throw new Error("WindowsExplorer must be rendered inside WindowsExplorerProvider")
  const { entries, setEntries } = store
  const [location, setLocation] = useState(initialLocation === "recycle" ? "recycle" : "computer")
  const [folderId, setFolderId] = useState<string | null>(null)
  const [selected, setSelected] = useState<string[]>([])
  const [query, setQuery] = useState("")
  const [view, setView] = useState<"details" | "icons">("details")
  const [clipboard, setClipboard] = useState<{ ids: string[]; cut: boolean } | null>(null)
  const [properties, setProperties] = useState<Entry | null>(null)
  const [notice, setNotice] = useState("This is a temporary workspace. Changes are not saved after closing or refreshing.")
  const uploadRef = useRef<HTMLInputElement>(null)

  const currentFolder = entries.find(entry => entry.id === folderId && entry.kind === "folder")
  const visible = useMemo(() => {
    if (location === "recycle") return entries.filter(entry => entry.deleted)
    if (query.trim()) return entries.filter(entry => !entry.deleted && entry.name.toLowerCase().includes(query.trim().toLowerCase()))
    return entries.filter(entry => !entry.deleted && entry.parentId === folderId)
  }, [entries, folderId, location, query])

  const ancestors = useMemo(() => {
    const chain: Entry[] = []
    let cursor = currentFolder
    while (cursor) {
      chain.unshift(cursor)
      cursor = entries.find(entry => entry.id === cursor?.parentId && entry.kind === "folder")
    }
    return chain
  }, [currentFolder, entries])

  function navigate(id: string | null, nextLocation: "computer" | "recycle" = "computer") {
    setFolderId(id)
    setLocation(nextLocation)
    setQuery("")
    setSelected([])
  }

  function createFolder() {
    const name = window.prompt("Folder name")
    if (!name?.trim()) return
    const clean = name.trim()
    if (entries.some(entry => !entry.deleted && entry.parentId === folderId && entry.name.toLowerCase() === clean.toLowerCase())) {
      setNotice("An item with that name already exists.")
      return
    }
    setEntries(items => [...items, { id: crypto.randomUUID(), name: clean, kind: "folder", parentId: folderId, size: 0, modified: now(), deleted: false }])
    setNotice("Folder created in this temporary workspace.")
  }

  function renameSelected() {
    if (selected.length !== 1) return
    const target = entries.find(entry => entry.id === selected[0])
    if (!target) return
    const name = window.prompt("New name", target.name)
    if (!name?.trim()) return
    setEntries(items => items.map(entry => entry.id === target.id ? { ...entry, name: name.trim(), modified: now() } : entry))
    setNotice("Item renamed.")
  }

  function deleteSelected() {
    if (!selected.length) return
    setEntries(items => items.map(entry => selected.includes(entry.id) ? { ...entry, deleted: true, modified: now() } : entry))
    setSelected([])
    setNotice("Moved to Recycle Bin. This action is temporary until persistent storage is added.")
  }

  function restoreSelected() {
    if (!selected.length) return
    setEntries(items => items.map(entry => selected.includes(entry.id) ? { ...entry, deleted: false, modified: now() } : entry))
    setSelected([])
    setNotice("Items restored to their original folders.")
  }

  function copySelected(cut = false) {
    if (!selected.length) return
    setClipboard({ ids: selected, cut })
    setNotice(cut ? "Ready to move. Choose a destination and click Paste." : "Copied. Choose a destination and click Paste.")
  }

  function cloneTree(entry: Entry, parentId: string | null): Entry[] {
    const clone = { ...entry, id: crypto.randomUUID(), parentId, deleted: false, modified: now() }
    const descendants = entries.filter(child => child.parentId === entry.id && !child.deleted)
    return [clone, ...descendants.flatMap(child => cloneTree(child, clone.id))]
  }

  function pasteItems() {
    if (!clipboard) return
    const moving = entries.filter(entry => clipboard.ids.includes(entry.id))
    if (moving.some(entry => entry.id === folderId || (entry.kind === "folder" && isInside(folderId, entry.id)))) {
      setNotice("A folder cannot be moved into itself.")
      return
    }
    const clones = moving.flatMap(entry => cloneTree(entry, folderId))
    setEntries(items => clipboard.cut
      ? items.map(entry => clipboard.ids.includes(entry.id) ? { ...entry, parentId: folderId, modified: now() } : entry)
      : [...items, ...clones])
    if (clipboard.cut) setClipboard(null)
    setNotice(clipboard.cut ? "Items moved." : "Items pasted as copies.")
    setSelected([])
  }

  function isInside(candidateId: string | null, ancestorId: string): boolean {
    let cursor = entries.find(entry => entry.id === candidateId)
    while (cursor) {
      if (cursor.id === ancestorId) return true
      cursor = entries.find(entry => entry.id === cursor?.parentId)
    }
    return false
  }

  function uploadFiles(files: FileList | null) {
    if (!files?.length) return
    const added = Array.from(files).map(file => ({
      id: crypto.randomUUID(), name: file.name, kind: "file" as const, parentId: folderId,
      size: file.size, modified: now(), deleted: false, file,
    }))
    setEntries(items => [...items, ...added])
    setNotice(added.length + " file(s) added to this temporary session. They are not uploaded to a server yet.")
    if (uploadRef.current) uploadRef.current.value = ""
  }

  function downloadEntry(entry: Entry) {
    if (entry.file) {
      const url = URL.createObjectURL(entry.file)
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = entry.name
      anchor.click()
      URL.revokeObjectURL(url)
    } else if (entry.content) {
      const url = URL.createObjectURL(new Blob([entry.content], { type: "text/plain;charset=utf-8" }))
      const anchor = document.createElement("a")
      anchor.href = url
      anchor.download = entry.name
      anchor.click()
      URL.revokeObjectURL(url)
    } else {
      setNotice("This sample item has no file content. Upload a real file to test download in this session.")
    }
  }

  function activate(entry: Entry) {
    if (entry.kind === "folder") navigate(entry.id)
    else downloadEntry(entry)
  }

  function selectEntry(event: MouseEvent, id: string) {
    if (event.ctrlKey || event.metaKey) setSelected(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id])
    else setSelected([id])
  }

  const selectedEntry = selected.length === 1 ? entries.find(entry => entry.id === selected[0]) : null

  return <div className="w2k-explorer">
    <div className="w2k-explorer-toolbar">
      <button onClick={() => navigate(null)}>My Computer</button>
      <button onClick={() => navigate(null, "recycle")}>Recycle Bin</button>
      <button onClick={createFolder}>New Folder</button>
      <button onClick={() => uploadRef.current?.click()}>Upload</button>
      <input ref={uploadRef} type="file" multiple hidden onChange={event => uploadFiles(event.target.files)} />
      <button disabled={!selected.length} onClick={() => copySelected(false)}>Copy</button>
      <button disabled={!selected.length} onClick={() => copySelected(true)}>Cut</button>
      <button disabled={!clipboard} onClick={pasteItems}>Paste</button>
      <button disabled={selected.length !== 1} onClick={renameSelected}>Rename</button>
      {location === "recycle"
        ? <button disabled={!selected.length} onClick={restoreSelected}>Restore</button>
        : <button disabled={!selected.length} onClick={deleteSelected}>Delete</button>}
      <button disabled={!selectedEntry} onClick={() => setProperties(selectedEntry ?? null)}>Properties</button>
      <button className="w2k-view-toggle" onClick={() => setView(current => current === "details" ? "icons" : "details")}>{view === "details" ? "Icons" : "Details"}</button>
    </div>
    <div className="w2k-explorer-address">
      <b>Address</b>
      <button onClick={() => navigate(null)}>My Computer</button>
      {ancestors.map(item => <span key={item.id}>› <button onClick={() => navigate(item.id)}>{item.name}</button></span>)}
      {location === "recycle" && <strong>Recycle Bin</strong>}
      <label className="w2k-explorer-search">Search <input value={query} onChange={event => setQuery(event.target.value)} placeholder="Search files and folders" /></label>
    </div>
    <div className="w2k-explorer-body">
      {location === "computer" && !folderId && !query.trim() && <div className="w2k-explorer-section">Files Stored on This Computer</div>}
      {visible.length === 0 ? <div className="w2k-explorer-empty"><span>{location === "recycle" ? "🗑️" : "📂"}</span><b>{query ? "No matching items" : location === "recycle" ? "Recycle Bin is empty" : "This folder is empty"}</b><small>{query ? "Try another search term." : "Create a folder or upload files to get started."}</small></div>
        : view === "details" ? <table className="w2k-file-table">
          <thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Date Modified</th></tr></thead>
          <tbody>{visible.map(entry => <tr key={entry.id} className={selected.includes(entry.id) ? "is-selected" : ""} onClick={event => selectEntry(event, entry.id)} onDoubleClick={() => activate(entry)}>
            <td><span className="w2k-file-icon">{fileIcon(entry)}</span>{entry.name}</td><td>{entry.kind === "folder" ? "File folder" : "File"}</td><td>{entry.kind === "folder" ? "—" : formatSize(entry.size)}</td><td>{entry.modified}</td>
          </tr>)}</tbody>
        </table> : <div className="w2k-file-icons">{visible.map(entry => <button key={entry.id} className={selected.includes(entry.id) ? "is-selected" : ""} onClick={event => selectEntry(event, entry.id)} onDoubleClick={() => activate(entry)}><span>{fileIcon(entry)}</span><small>{entry.name}</small></button>)}</div>}
    </div>
    <div className="w2k-explorer-status">{selected.length ? selected.length + " item(s) selected" : visible.length + " object(s)"} <span>{notice}</span></div>
    {properties && <div className="w2k-properties-backdrop" onClick={() => setProperties(null)}><section className="w2k-properties" onClick={event => event.stopPropagation()}>
      <header>{fileIcon(properties)} {properties.name} — Properties</header>
      <div><b>Name:</b> {properties.name}</div><div><b>Type:</b> {properties.kind === "folder" ? "File folder" : "File"}</div><div><b>Location:</b> {properties.parentId ? entries.find(entry => entry.id === properties.parentId)?.name || "My Computer" : "My Computer"}</div><div><b>Size:</b> {formatSize(properties.size)}</div><div><b>Date modified:</b> {properties.modified}</div>
      <p>Temporary Phase 3 item. Persistent storage will be connected in Phase 4.</p><button onClick={() => setProperties(null)}>OK</button>
    </section></div>}
  </div>
}
