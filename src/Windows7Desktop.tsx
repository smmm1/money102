import { useEffect, useRef, useState, type PointerEvent, type CSSProperties, type MouseEvent } from "react"
import { createPortal } from "react-dom"
import WindowsExplorer, { WindowsExplorerProvider, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import DocumentViewer from "./DocumentViewer"
import MediaViewerApp from "./MediaViewerApp"
import { getUploadedFile, removeUploadedFile, storeUploadedFile } from "./WindowsExplorer"
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate"
import Windows7ControlPanel, { type Win7Appearance } from "./Windows7ControlPanel"
import Windows7Utilities from "./Windows7Utilities"
import MobileDocuments from "./MobileDocuments"
import "./win7.css"


type IconKind = "computer" | "folder" | "control" | "notepad" | "calculator" | "paint" | "sticky" | "recycle" | "document" | "shield" | "network" | "sound" | "programs" | "user" | "picture" | "clock" | "access" | "printer" | "help" | "search" | "word" | "excel" | "powerpoint"
function Win7Icon({ kind, size = 32, full = false }: { kind: IconKind; size?: number; full?: boolean }) {
  const common = { width: size, height: size, viewBox: "0 0 48 48", role: "img" as const, "aria-hidden": true as const }
  if (kind === "word" || kind === "excel" || kind === "powerpoint") { const color = kind === "word" ? "#185abd" : kind === "excel" ? "#16834a" : "#c65327"; const mark = kind === "word" ? "W" : kind === "excel" ? "X" : "P"; return <svg {...common}><rect x="8" y="3" width="29" height="41" rx="3" fill="#fff" stroke="#9aaab8" strokeWidth="1.5"/><path d="M29 3v10h8" fill="#e7eef4" stroke="#9aaab8"/><rect x="3" y="15" width="23" height="22" rx="3" fill={color}/><text x="14.5" y="30" textAnchor="middle" fontSize="14" fontWeight="800" fill="#fff">{mark}</text><path d="M29 23h5M29 29h5M29 35h5" stroke={color} strokeWidth="1.5"/></svg> }
  if (kind === "computer") return <svg {...common}><defs><linearGradient id="monitor" x2="0" y2="1"><stop stopColor="#f7fdff"/><stop offset=".45" stopColor="#8dc5e7"/><stop offset="1" stopColor="#286a9e"/></linearGradient></defs><rect x="4" y="5" width="40" height="29" rx="3" fill="#647f91" stroke="#e8f7ff" strokeWidth="2"/><rect x="7" y="8" width="34" height="23" rx="1" fill="url(#monitor)"/><path d="M20 35h8l2 6h-12z" fill="#a9bac5" stroke="#536b7a"/><rect x="13" y="41" width="22" height="3" rx="1.5" fill="#647e90"/></svg>
  if (kind === "folder") return <svg {...common}><defs><linearGradient id="folder" x2="0" y2="1"><stop stopColor="#fff5b2"/><stop offset=".35" stopColor="#f5cf54"/><stop offset="1" stopColor="#c88b22"/></linearGradient></defs><path d="M3 12a3 3 0 0 1 3-3h13l5 5h18a3 3 0 0 1 3 3v21a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3z" fill="url(#folder)" stroke="#a66c19" strokeWidth="1.5"/><path d="M4 19h40l-4 18H7z" fill="#ffe78b" opacity=".75"/></svg>
  if (kind === "recycle") return <svg {...common}><path d="M16 8h16l3 5H13z" fill="#b8c9d2" stroke="#657d89"/><path d="M13 14h22l-2 27H15z" fill={full ? "#b5e4f2" : "#d8edf5"} stroke="#6d96a8" strokeWidth="1.5"/>{full && <path d="M17 16h14l-1 8H18z" fill="#79b9d3" opacity=".85"/>}<path d="M19 20l5-3 3 5-3 2-2-3-3 1zm12 3l4 7-5 3-2-3 2-1-2-3zm-12 9h8v4h-8z" fill="#319c73"/></svg>
  if (kind === "control") return <svg {...common}><path d="M24 3l18 7v12c0 11-7 18-18 23C13 40 6 33 6 22V10z" fill="#d9e9f2" stroke="#547d96" strokeWidth="2"/><path d="M24 7l14 5v10c0 8-5 14-14 18z" fill="#4b9bd0"/><path d="M15 24l6 6 13-14" fill="none" stroke="#fff" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/></svg>
  if (kind === "notepad" || kind === "document") return <svg {...common}><path d="M10 4h20l9 9v31H10z" fill="#fff" stroke="#6b8799" strokeWidth="1.5"/><path d="M30 4v10h9" fill="#cde7f5" stroke="#6b8799"/><path d="M16 21h17M16 27h17M16 33h17M16 39h13" stroke="#4c92bd" strokeWidth="2"/></svg>
  if (kind === "calculator") return <svg {...common}><rect x="7" y="3" width="34" height="42" rx="4" fill="#d9e8ef" stroke="#607f91" strokeWidth="2"/><rect x="12" y="8" width="24" height="9" rx="1" fill="#eff9e5" stroke="#8a9f9d"/>{[0,1,2,3].map(row=>[0,1,2].map(col=><rect key={row+"-"+col} x={12+col*9} y={21+row*6} width="6" height="4" rx="1" fill="#7195aa"/>))}</svg>
  if (kind === "paint") return <svg {...common}><path d="M24 4C12 4 4 12 4 23c0 9 7 16 16 16h4c3 0 4-3 2-5-2-3 0-6 4-6h4c7 0 10-5 8-11C40 9 33 4 24 4z" fill="#f3d47a" stroke="#9c793d" strokeWidth="1.5"/><circle cx="14" cy="18" r="3" fill="#df6557"/><circle cx="23" cy="12" r="3" fill="#69a6d1"/><circle cx="33" cy="17" r="3" fill="#78b56c"/></svg>
  if (kind === "sticky") return <svg {...common}><path d="M7 5h34v29L29 44H7z" fill="#fff18a" stroke="#c5a94a" strokeWidth="1.5"/><path d="M29 34h12L29 44z" fill="#f1d45e"/><path d="M13 14h22M13 21h19M13 28h14" stroke="#b49c45" strokeWidth="1.5"/></svg>
  if (kind === "user") return <svg {...common}><circle cx="24" cy="15" r="9" fill="#e4bd8d" stroke="#8b694c"/><path d="M7 43c1-11 7-17 17-17s16 6 17 17z" fill="#5b91b5" stroke="#416c8b" strokeWidth="2"/></svg>
  if (kind === "network") return <svg {...common}><circle cx="24" cy="24" r="18" fill="#78b8dc" stroke="#39769b" strokeWidth="2"/><path d="M6 24h36M24 6c9 10 9 26 0 36M24 6c-9 10-9 26 0 36M9 14h30M9 34h30" stroke="#eafaff" strokeWidth="2" fill="none"/></svg>
  if (kind === "sound") return <svg {...common}><path d="M5 19h9l12-10v30L14 29H5z" fill="#75afd0" stroke="#3f708c" strokeWidth="2"/><path d="M31 17q10 7 0 14M35 11q16 13 0 26" fill="none" stroke="#3c8fbd" strokeWidth="3" strokeLinecap="round"/></svg>
  if (kind === "picture") return <svg {...common}><rect x="4" y="6" width="40" height="36" rx="3" fill="#eaf5fa" stroke="#65899e" strokeWidth="2"/><circle cx="16" cy="17" r="5" fill="#f0c95e"/><path d="M7 37l12-13 8 8 6-7 9 12z" fill="#65a77b" stroke="#4e8b68"/></svg>
  if (kind === "clock") return <svg {...common}><circle cx="24" cy="24" r="19" fill="#f5fbff" stroke="#64869b" strokeWidth="2"/><path d="M24 10v14l10 6" stroke="#367da7" strokeWidth="3" fill="none" strokeLinecap="round"/></svg>
  if (kind === "printer") return <svg {...common}><path d="M12 5h24v12H12z" fill="#d9e5ec" stroke="#617e8f"/><rect x="6" y="16" width="36" height="19" rx="3" fill="#8daaba" stroke="#4e6f81"/><path d="M12 29h24v14H12z" fill="#fff" stroke="#617e8f"/><path d="M17 34h14M17 38h14" stroke="#6c99b0"/></svg>
  if (kind === "shield") return <svg {...common}><path d="M24 3l18 7v12c0 11-7 18-18 23C13 40 6 33 6 22V10z" fill="#e8f5fc" stroke="#547d96" strokeWidth="2"/><path d="M24 7v34c9-5 14-11 14-19V12z" fill="#4a9bca"/><path d="M16 24l6 6 12-14" fill="none" stroke="#fff" strokeWidth="3"/></svg>
  return <svg {...common}><circle cx="24" cy="24" r="18" fill="#d7ebf5" stroke="#63859a" strokeWidth="2"/><path d="M24 13v13l9 5" fill="none" stroke="#397da4" strokeWidth="3"/></svg>
}

type Win = { id: string; title: string; icon: string; minimized: boolean; maximized: boolean; x: number; y: number; width: number; height: number }

const OFFICE_NEW_FILE = {
  word: { ext: "docx", source: "sample.docx.b64", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", base: "Document" },
  excel: { ext: "xlsx", source: "sample.xlsx.b64", mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", base: "Workbook" },
  powerpoint: { ext: "pptx", source: "sample.pptx.b64", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation", base: "Presentation" },
} as const

async function createBlankOfficeFile(kind: keyof typeof OFFICE_NEW_FILE, filename: string): Promise<File> {
  const spec = OFFICE_NEW_FILE[kind]
  const response = await fetch("/file-test-fixtures/base64/" + spec.source)
  if (!response.ok) throw new Error("Could not create a new " + kind + " file. Please try again.")
  const encoded = (await response.text()).trim()
  const binary = atob(encoded)
  const source = Uint8Array.from(binary, char => char.charCodeAt(0))
  const archive = unzipSync(source)
  const read = (path: string) => archive[path] ? strFromU8(archive[path]) : ""
  const write = (path: string, xml: string) => { archive[path] = strToU8(xml) }

  if (kind === "word") {
    const xml = read("word/document.xml")
    if (!xml) throw new Error("The blank Word template is unavailable.")
    const body = xml.match(/<w:body(?:\s[^>]*)?>[\s\S]*?<\/w:body>/)?.[0]
    if (!body) throw new Error("The Word template has no document body.")
    const section = body.match(/<w:sectPr(?:\s[^>]*)?\/>|<w:sectPr(?:\s[^>]*)?>[\s\S]*?<\/w:sectPr>/)?.[0] || ""
    write("word/document.xml", xml.replace(body, "<w:body><w:p/>" + section + "</w:body>"))
  } else if (kind === "excel") {
    const sheets = Object.keys(archive).filter(path => /^xl\/worksheets\/sheet\d+\.xml$/.test(path))
    if (!sheets.length) throw new Error("The blank Excel template is unavailable.")
    for (const path of sheets) {
      const xml = read(path)
      write(path, xml.replace(/<sheetData(?:\s[^>]*)?>[\s\S]*?<\/sheetData>/, "<sheetData></sheetData>"))
    }
  } else {
    const slides = Object.keys(archive).filter(path => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    if (!slides.length) throw new Error("The blank PowerPoint template is unavailable.")
    for (const path of slides) {
      const xml = read(path)
      const blankTree = '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree>'
      write(path, xml.replace(/<p:spTree>[\s\S]*?<\/p:spTree>/, blankTree))
    }
  }

  const packed = zipSync(archive, { level: 6 })
  return new File([packed.buffer.slice(packed.byteOffset, packed.byteOffset + packed.byteLength) as ArrayBuffer], filename, { type: spec.mime, lastModified: Date.now() })
}

const apps = [
  { id: "computer", title: "Computer", icon: "computer", group: "System" },
  { id: "system", title: "System", icon: "computer", group: "System" },
  { id: "documents", title: "Documents", icon: "folder", group: "System" },
  { id: "control", title: "Control Panel", icon: "control", group: "System" },
  { id: "personalization", title: "Personalization", icon: "picture", group: "Control Panel" },
  { id: "display", title: "Display", icon: "picture", group: "Control Panel" },
  { id: "notepad", title: "Notepad", icon: "notepad", group: "Accessories" },
  { id: "calculator", title: "Calculator", icon: "calculator", group: "Accessories" },
  { id: "paint", title: "Paint", icon: "paint", group: "Accessories" },
  { id: "media-viewer", title: "Media & Photo Viewer", icon: "picture", group: "Accessories" },
  { id: "sticky", title: "Sticky Notes", icon: "sticky", group: "Accessories" },
  { id: "word", title: "Word", icon: "word", group: "Office" },
  { id: "excel", title: "Excel", icon: "excel", group: "Office" },
  { id: "powerpoint", title: "PowerPoint", icon: "powerpoint", group: "Office" },
  { id: "run", title: "Run…", icon: "search", group: "System Tools" },
  { id: "cmd", title: "Command Prompt", icon: "programs", group: "System Tools" },
  { id: "taskmgr", title: "Task Manager", icon: "computer", group: "System Tools" },
  { id: "action-center", title: "Action Center", icon: "shield", group: "System Tools" },
  { id: "backup", title: "Backup and Restore", icon: "folder", group: "System Tools" },
  { id: "system-restore", title: "System Restore", icon: "clock", group: "System Tools" },
  { id: "update", title: "Windows Update", icon: "shield", group: "System Tools" },
  { id: "firewall", title: "Windows Firewall", icon: "shield", group: "System Tools" },
  { id: "device-manager", title: "Device Manager", icon: "computer", group: "Administrative Tools" },
  { id: "disk-management", title: "Disk Management", icon: "computer", group: "Administrative Tools" },
  { id: "event-viewer", title: "Event Viewer", icon: "document", group: "Administrative Tools" },
  { id: "help", title: "Help and Support", icon: "help", group: "System Tools" },
  { id: "wordpad", title: "WordPad", icon: "notepad", group: "Accessories" },
  { id: "snipping", title: "Snipping Tool", icon: "paint", group: "Accessories" },
  { id: "recycle", title: "Recycle Bin", icon: "recycle", group: "System" },
]
function Windows7Shell() {
  const { entries, setEntries, desktopShortcuts, setDesktopShortcuts, openDocument, setOpenDocument } = useWindowsExplorerStore()
  const [windows, setWindows] = useState<Win[]>([])
  const [active, setActive] = useState("")
  const [altTabOpen, setAltTabOpen] = useState(false)
  const [altTabWindowId, setAltTabWindowId] = useState("")
  const [startOpen, setStartOpen] = useState(false)
  const [startQuery, setStartQuery] = useState("")
  const [clock, setClock] = useState(new Date())
  const [showDesktop, setShowDesktop] = useState(false)
  const [desktopMenu, setDesktopMenu] = useState<{x:number;y:number} | null>(null)
  const [desktopShortcutMenu, setDesktopShortcutMenu] = useState<{x:number;y:number;id:string} | null>(null)
  const [desktopShortcutSelected, setDesktopShortcutSelected] = useState<string | null>(null)
  const [desktopSelection, setDesktopSelection] = useState<string[]>([])
  const [desktopSelectionAnchor, setDesktopSelectionAnchor] = useState<string | null>(null)
  const [desktopMarquee, setDesktopMarquee] = useState<{ x1: number; y1: number; x2: number; y2: number } | null>(null)
  const desktopMarqueeDidDragRef = useRef(false)
  const [desktopPropertiesEntry, setDesktopPropertiesEntry] = useState<Entry | null>(null)
  const [desktopIconsVisible, setDesktopIconsVisible] = useState(() => localStorage.getItem("money102-win7-desktop-icons") !== "false")
  const [desktopAutoArrange, setDesktopAutoArrange] = useState(() => localStorage.getItem("money102-win7-auto-arrange") !== "false")
  const [desktopAlignGrid, setDesktopAlignGrid] = useState(() => localStorage.getItem("money102-win7-align-grid") !== "false")
  const [desktopIconPositions, setDesktopIconPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    try {
      const saved = localStorage.getItem("money102-win7-icon-positions")
      const parsed = saved ? JSON.parse(saved) : {}
      return parsed && typeof parsed === "object" ? parsed : {}
    } catch { return {} }
  })
  const [desktopIconDrag, setDesktopIconDrag] = useState<{ id: string; ids: string[]; origins: Record<string, { x: number; y: number }>; offsetX: number; offsetY: number; startX: number; startY: number } | null>(null)
  const desktopIconDidDragRef = useRef(false)
  const desktopIconsRef = useRef<HTMLDivElement>(null)
  const [gadgetPickerOpen, setGadgetPickerOpen] = useState(false)
  const [gadgetPositions, setGadgetPositions] = useState<Record<string, { x: number; y: number }>>(() => {
    try { const saved = localStorage.getItem("money102-win7-gadget-positions"); const parsed = saved ? JSON.parse(saved) : {}; return parsed && typeof parsed === "object" ? parsed : {} } catch { return {} }
  })
  const [gadgetDrag, setGadgetDrag] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null)
  const [clockGadgetVisible, setClockGadgetVisible] = useState(() => localStorage.getItem("money102-win7-clock-gadget") === "true")
  const [calendarGadgetVisible, setCalendarGadgetVisible] = useState(() => localStorage.getItem("money102-win7-calendar-gadget") === "true")
  const [clockGadgetStyle, setClockGadgetStyle] = useState(() => localStorage.getItem("money102-win7-clock-gadget-style") || "analog")
  const [calendarGadgetStyle, setCalendarGadgetStyle] = useState(() => localStorage.getItem("money102-win7-calendar-gadget-style") || "month")
  const [desktopIconSize, setDesktopIconSize] = useState<"small" | "medium" | "large">(() => {
    const saved = localStorage.getItem("money102-win7-desktop-icon-size")
    return saved === "small" || saved === "large" ? saved : "medium"
  })
  const [desktopSortBy, setDesktopSortBy] = useState<"name" | "size" | "type" | "modified">(() => {
    const saved = localStorage.getItem("money102-win7-desktop-sort")
    return saved === "size" || saved === "type" || saved === "modified" ? saved : "name"
  })
  const [taskbarProperties, setTaskbarProperties] = useState(false)
  const [taskbarLocked, setTaskbarLocked] = useState(() => localStorage.getItem("money102-win7-taskbar-locked") !== "false")
  const [taskbarAutoHide, setTaskbarAutoHide] = useState(() => localStorage.getItem("money102-win7-taskbar-autohide") === "true")
  const [taskbarSmallIcons, setTaskbarSmallIcons] = useState(() => localStorage.getItem("money102-win7-taskbar-small") === "true")
  const [taskbarPosition, setTaskbarPosition] = useState<"bottom" | "top" | "left" | "right">(() => {
    const saved = localStorage.getItem("money102-win7-taskbar-position")
    return saved === "top" || saved === "left" || saved === "right" ? saved : "bottom"
  })
  const [appearance, setAppearance] = useState<Win7Appearance>(() => {
    const fallback: Win7Appearance = { theme: "aero", wallpaper: "default", accent: "blue", glass: 24 }
    try {
      const saved = localStorage.getItem("money102-win7-appearance")
      return saved ? { ...fallback, ...JSON.parse(saved) } : fallback
    } catch { return fallback }
  })
  const [pinnedApps, setPinnedApps] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem("money102-win7-pinned")
      const parsed = saved ? JSON.parse(saved) : null
      return Array.isArray(parsed) ? parsed.filter((id): id is string => apps.some(app => app.id === id)) : ["computer", "documents", "paint", "notepad"]
    } catch { return ["computer", "documents", "paint", "notepad"] }
  })
  const [taskbarHover, setTaskbarHover] = useState<string | null>(null)
  const [taskbarPreviewHtml, setTaskbarPreviewHtml] = useState<Record<string, string>>({})
  const [taskbarDraft, setTaskbarDraft] = useState({ locked: taskbarLocked, autoHide: taskbarAutoHide, smallIcons: taskbarSmallIcons, position: taskbarPosition })
  const taskbarDragRef = useRef<number | null>(null)
  const [jumpList, setJumpList] = useState<string | null>(null)
  const [jumpPosition, setJumpPosition] = useState({x:8,y:8})
  function showJumpList(event: MouseEvent, id: string) { event.preventDefault(); setJumpPosition({x:Math.max(8,Math.min(event.clientX,window.innerWidth-240)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-220))}); setJumpList(id) }
  const [allPrograms, setAllPrograms] = useState(false)
  const [powerMenu, setPowerMenu] = useState(false)
  const [powerState, setPowerState] = useState<"running" | "sleep" | "shutdown">("running")
  const [drag, setDrag] = useState<{ id: string; mode: "move" | "resize"; edges?: string; px: number; py: number; x: number; y: number; width: number; height: number } | null>(null)
  const [notes, setNotes] = useState(() => localStorage.getItem("money102-win7-sticky-notes") || "Type your note here...")
  const [notepad, setNotepad] = useState(() => localStorage.getItem("money102-win7-notepad") || "")
  const [calc, setCalc] = useState("0")
  const [paintColor, setPaintColor] = useState("#1d4ed8")
  const [paintDrawing, setPaintDrawing] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const pendingOfficeTitles = useRef<Record<string, string>>({})

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])
  useEffect(() => {
    if (!taskbarHover) { setTaskbarPreviewHtml({}); return }
    const matching = windows.filter(item => item.id === taskbarHover || item.id.startsWith(taskbarHover + "-") || ((taskbarHover === "word" || taskbarHover === "excel" || taskbarHover === "powerpoint") && item.icon === taskbarHover))
    const next: Record<string, string> = {}
    for (const item of matching) {
      const source = document.querySelector<HTMLElement>(`[data-window-id="${CSS.escape(item.id)}"]`)
      if (!source) continue
      const rect = source.getBoundingClientRect()
      if (!rect.width || !rect.height) continue
      const clone = source.cloneNode(true) as HTMLElement
      clone.removeAttribute("data-window-id")
      clone.classList.remove("active", "maximized")
      clone.style.position = "absolute"
      clone.style.left = "0"
      clone.style.top = "0"
      clone.style.width = `${rect.width}px`
      clone.style.height = `${rect.height}px`
      clone.style.transform = `scale(${190 / rect.width})`
      clone.style.transformOrigin = "top left"
      clone.style.pointerEvents = "none"
      clone.style.zIndex = "1"
      clone.querySelectorAll<HTMLElement>("button,input,textarea,select,[contenteditable=true]").forEach(control => control.setAttribute("tabindex", "-1"))
      next[item.id] = clone.outerHTML
    }
    setTaskbarPreviewHtml(next)
  }, [taskbarHover, windows, showDesktop])
  useEffect(() => {
    try { localStorage.setItem("money102-win7-icon-positions", JSON.stringify(desktopIconPositions)) } catch {}
  }, [desktopIconPositions])
  useEffect(() => {
    try { localStorage.setItem("money102-win7-gadget-positions", JSON.stringify(gadgetPositions)) } catch {}
  }, [gadgetPositions])
  useEffect(() => {
    function handleDesktopKeys(event: KeyboardEvent) {
      const target = event.target as HTMLElement | null
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.isContentEditable)) return
      const ids = ["system:computer", "system:documents", "system:recycle", ...desktopShortcuts.filter(id => entries.some(entry => entry.id === id && !entry.deleted))]
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "a" && !target?.closest(".win7-window")) { event.preventDefault(); setDesktopSelection(ids); setDesktopShortcutSelected(ids[0] || null); setDesktopSelectionAnchor(ids[0] || null); return }
      const selectedIndex = desktopShortcutSelected ? ids.indexOf(desktopShortcutSelected) : -1
      if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(event.key)) {
        if (!desktopIconsVisible || !ids.length) return
        event.preventDefault()
        if (selectedIndex < 0) { setDesktopShortcutSelected(ids[0]); setDesktopSelection([ids[0]]); setDesktopSelectionAnchor(ids[0]); return }
        const rowHeight = desktopIconSize === "small" ? 76 : desktopIconSize === "large" ? 108 : 92
        const rows = Math.max(1, Math.floor((window.innerHeight - 100) / rowHeight))
        const point = (id: string, index: number) => {
          const saved = desktopIconPositions[id]
          return !desktopAutoArrange && saved ? saved : { x: Math.floor(index / rows) * 92, y: (index % rows) * rowHeight }
        }
        const current = point(ids[selectedIndex], selectedIndex)
        const direction = event.key === "ArrowUp" ? "up" : event.key === "ArrowDown" ? "down" : event.key === "ArrowLeft" ? "left" : "right"
        const candidates = ids.map((id, index) => ({ id, index, position: point(id, index) })).filter(item => {
          if (item.index === selectedIndex) return false
          if (direction === "up") return item.position.y < current.y
          if (direction === "down") return item.position.y > current.y
          if (direction === "left") return item.position.x < current.x
          return item.position.x > current.x
        }).sort((a, b) => {
          const score = (position: {x:number;y:number}) => direction === "up" || direction === "down"
            ? Math.abs(position.y-current.y) + Math.abs(position.x-current.x)*2
            : Math.abs(position.x-current.x) + Math.abs(position.y-current.y)*2
          return score(a.position)-score(b.position)
        })
        if (candidates[0]) { setDesktopShortcutSelected(candidates[0].id); setDesktopSelection([candidates[0].id]); setDesktopSelectionAnchor(candidates[0].id) }
        return
      }
      if (event.key === "Delete" && (desktopSelection.length || desktopShortcutSelected)) {
        event.preventDefault()
        deleteDesktopShortcuts(desktopSelection.length ? desktopSelection : [desktopShortcutSelected!])
        return
      }
      if (event.key === "F2" && desktopShortcutSelected && !desktopShortcutSelected.startsWith("system:")) {
        const entry = entries.find(item => item.id === desktopShortcutSelected && !item.deleted)
        if (!entry) return
        event.preventDefault()
        const name = window.prompt(entry.kind === "folder" ? "Rename folder" : "Rename", entry.name)
        if (name?.trim() && !entries.some(item => item.id !== entry.id && !item.deleted && item.parentId === entry.parentId && item.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase())) {
          setEntries(current => current.map(item => item.id === entry.id ? { ...item, name: name.trim(), modified: new Date().toLocaleDateString("th-TH") } : item))
        }
        return
      }
      if (event.key === "Enter" && desktopShortcutSelected) {
        event.preventDefault()
        if (desktopShortcutSelected === "system:computer") openApp("computer")
        else if (desktopShortcutSelected === "system:recycle") openApp("recycle")
        else if (desktopShortcutSelected === "system:documents") openApp("documents")
        else {
          const entry = entries.find(item => item.id === desktopShortcutSelected && !item.deleted)
          if (entry?.kind === "file") openDocument(entry)
          else if (entry) openApp("folder-" + entry.id)
        }
      }
      if (event.key === "F5") {
        setDesktopShortcutSelected(null)
        setDesktopShortcutMenu(null)
        setDesktopMenu(null)
      }
    }
    window.addEventListener("keydown", handleDesktopKeys)
    return () => window.removeEventListener("keydown", handleDesktopKeys)
  }, [desktopShortcutSelected, desktopSelection, desktopShortcuts, desktopIconsVisible, desktopIconSize, desktopIconPositions, desktopAutoArrange, entries, openDocument])

  function desktopIconStyle(id: string, index: number): CSSProperties | undefined {
    if (desktopAutoArrange) return undefined
    const saved = desktopIconPositions[id]
    const rowHeight = desktopIconSize === "small" ? 76 : desktopIconSize === "large" ? 108 : 92
    const rows = Math.max(1, Math.floor((window.innerHeight - 100) / rowHeight))
    const maxX = Math.max(0, (desktopIconsRef.current?.clientWidth || window.innerWidth - 20) - 88)
    const maxY = Math.max(0, (desktopIconsRef.current?.clientHeight || window.innerHeight - 60) - 82)
    const x = Math.max(0, Math.min(maxX, saved?.x ?? Math.floor(index / rows) * 92))
    const y = Math.max(0, Math.min(maxY, saved?.y ?? (index % rows) * rowHeight))
    return { position: "absolute", left: x, top: y }
  }
  function beginDesktopIconDrag(event: PointerEvent<HTMLButtonElement>, id: string, index: number) {
    if (event.button !== 0) return
    const container = desktopIconsRef.current
    if (!container) return
    const rect = container.getBoundingClientRect()
    const orderedIds = ["system:computer", "system:documents", "system:recycle", ...sortedDesktopShortcuts.map(entry => entry.id)]
    const ids = desktopSelection.includes(id) && desktopSelection.length > 1 ? desktopSelection : [id]
    const rowHeight = desktopIconSize === "small" ? 76 : desktopIconSize === "large" ? 108 : 92
    const rows = Math.max(1, Math.floor((window.innerHeight - 100) / rowHeight))
    const maxX = Math.max(0, rect.width - 88)
    const maxY = Math.max(0, rect.height - 82)
    const origins = Object.fromEntries(ids.map(selectedId => {
      const selectedIndex = orderedIds.indexOf(selectedId)
      const saved = desktopIconPositions[selectedId]
      const x = Math.max(0, Math.min(maxX, saved?.x ?? Math.floor(Math.max(0, selectedIndex) / rows) * 92))
      const y = Math.max(0, Math.min(maxY, saved?.y ?? (Math.max(0, selectedIndex) % rows) * rowHeight))
      return [selectedId, { x, y }]
    }))
    const origin = origins[id] || { x: 0, y: 0 }
    setDesktopIconPositions(current => ({ ...current, ...origins }))
    setDesktopSelection(ids)
    setDesktopSelectionAnchor(ids[0] || id)
    desktopIconDidDragRef.current = false
    setDesktopIconDrag({ id, ids, origins, offsetX: event.clientX - rect.left - origin.x, offsetY: event.clientY - rect.top - origin.y, startX: event.clientX, startY: event.clientY })
    setDesktopShortcutSelected(id)
    setDesktopShortcutMenu(null)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function beginGadgetDrag(event: PointerEvent<HTMLElement>, id: string) {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    const rect = event.currentTarget.closest("section")?.getBoundingClientRect()
    if (!rect) return
    setGadgetDrag({ id, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top })
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveGadget(event: PointerEvent<HTMLElement>) {
    if (!gadgetDrag) return
    const desktop = event.currentTarget.getBoundingClientRect()
    const gadget = desktopIconsRef.current?.parentElement?.querySelector<HTMLElement>(`.win7-gadget-${gadgetDrag.id}`)
    const width = gadget?.offsetWidth || 172
    const height = gadget?.offsetHeight || (gadgetDrag.id === "clock" ? 205 : 235)
    const x = Math.max(0, Math.min(desktop.width - width, event.clientX - desktop.left - gadgetDrag.offsetX))
    const y = Math.max(0, Math.min(desktop.height - height - 48, event.clientY - desktop.top - gadgetDrag.offsetY))
    setGadgetPositions(current => ({ ...current, [gadgetDrag.id]: { x, y } }))
  }
  function beginDesktopMarquee(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0) return
    const target = event.target
    if (target instanceof Element && target.closest(".win7-desktop-context,.win7-desktop-icons button,.win7-window,.win7-taskbar,.win7-start,.win7-desktop-gadgets,.win7-gadget-picker")) return
    event.preventDefault()
    desktopMarqueeDidDragRef.current = false
    setDesktopMarquee({ x1: event.clientX, y1: event.clientY, x2: event.clientX, y2: event.clientY })
    setDesktopShortcutMenu(null)
    setDesktopMenu(null)
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function moveDesktopMarquee(event: PointerEvent<HTMLElement>) {
    if (!desktopMarquee) return
    if (Math.hypot(event.clientX-desktopMarquee.x1,event.clientY-desktopMarquee.y1)>4) desktopMarqueeDidDragRef.current = true
    const box = { left: Math.min(desktopMarquee.x1,event.clientX), right: Math.max(desktopMarquee.x1,event.clientX), top: Math.min(desktopMarquee.y1,event.clientY), bottom: Math.max(desktopMarquee.y1,event.clientY) }
    setDesktopMarquee({ ...desktopMarquee, x2: event.clientX, y2: event.clientY })
    if (!desktopMarqueeDidDragRef.current) return
    const buttons = desktopIconsRef.current?.querySelectorAll<HTMLButtonElement>("[data-desktop-id]") || []
    const selected = Array.from(buttons).filter(button => {
      const rect = button.getBoundingClientRect()
      return rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top
    }).map(button => button.dataset.desktopId).filter((id): id is string => !!id)
    setDesktopSelection(selected)
    setDesktopShortcutSelected(selected[selected.length-1] || null)
    setDesktopSelectionAnchor(selected[0] || null)
  }
  function moveDesktopIcon(event: PointerEvent<HTMLElement>) {
    if (!desktopIconDrag) return
    const rect = desktopIconsRef.current?.getBoundingClientRect()
    if (!rect) return
    const maxX = Math.max(0, rect.width - 88)
    const maxY = Math.max(0, rect.height - 82)
    const isMoving = Math.hypot(event.clientX - desktopIconDrag.startX, event.clientY - desktopIconDrag.startY) > 4
    if (isMoving) desktopIconDidDragRef.current = true
    if (isMoving && desktopAutoArrange) {
      setDesktopAutoArrange(false)
      setDesktopAlignGrid(false)
      try { localStorage.setItem("money102-win7-auto-arrange", "false"); localStorage.setItem("money102-win7-align-grid", "false") } catch {}
    }
    const primary = desktopIconDrag.origins[desktopIconDrag.id]
    if (!primary) return
    let x = Math.max(0, Math.min(maxX, event.clientX - rect.left - desktopIconDrag.offsetX))
    let y = Math.max(0, Math.min(maxY, event.clientY - rect.top - desktopIconDrag.offsetY))
    if (desktopAlignGrid) {
      if (!isMoving || !desktopAutoArrange) {
        const rowHeight = desktopIconSize === "small" ? 76 : desktopIconSize === "large" ? 108 : 92
        x = Math.round(x / 92) * 92
        y = Math.round(y / rowHeight) * rowHeight
        x = Math.min(maxX, x); y = Math.min(maxY, y)
      }
    }
    const dx = x - primary.x
    const dy = y - primary.y
    setDesktopIconPositions(current => {
      const next = { ...current }
      for (const id of desktopIconDrag.ids) {
        const origin = desktopIconDrag.origins[id]
        if (!origin) continue
        next[id] = { x: Math.max(0, Math.min(maxX, origin.x + dx)), y: Math.max(0, Math.min(maxY, origin.y + dy)) }
      }
      return next
    })
  }
  function openApp(id: string, forceNew = false) {
    const officeExtensions: Record<string, string> = { word: "docx", excel: "xlsx", powerpoint: "pptx" }
    const officeExtension = officeExtensions[id]
    if (officeExtension) {
      const existingOffice = !forceNew ? [...windows].reverse().find(item => item.icon === id) : undefined
      if (existingOffice) activateWindow(existingOffice.id)
      else void createNewOfficeDocument(id as keyof typeof OFFICE_NEW_FILE)
      setStartOpen(false)
      setAllPrograms(false)
      setStartQuery("")
      return
    }
    const documentId = id.startsWith("document-") ? id.slice(9) : ""
    const folderId = id.startsWith("folder-") ? id.slice(7) : ""
    const documentEntry = documentId ? entries.find(entry => entry.id === documentId) : undefined
    const folderEntry = folderId ? entries.find(entry => entry.id === folderId && entry.kind === "folder" && !entry.deleted) : undefined
    const documentExt = documentEntry?.name.split(".").pop()?.toLowerCase()
    const documentIcon = documentExt === "docx" || documentExt === "doc" ? "word" : documentExt === "xlsx" || documentExt === "xls" ? "excel" : documentExt === "pptx" || documentExt === "ppt" ? "powerpoint" : "document"
    const app = apps.find(item => item.id === id) || { id, title: documentEntry?.name || folderEntry?.name || pendingOfficeTitles.current[documentId] || id, icon: folderEntry ? "folder" : documentIcon }
    const existing = !forceNew ? [...windows].reverse().find(item => item.id === id || item.id.startsWith(id + "-")) : undefined
    if (existing) {
      setWindows(current => current.map(item => item.id === existing.id ? { ...item, minimized: false } : item))
      setActive(existing.id)
    } else {
      const instanceId = forceNew ? `${id}-${crypto.randomUUID()}` : id
      setWindows(current => {
        const offset = current.length * 26
        return [...current, { id: instanceId, title: app.title, icon: app.icon, minimized: false, maximized: false, x: 105 + offset, y: 54 + offset, width: 820, height: 560 }]
      })
      setActive(instanceId)
    }
    setStartOpen(false)
    setStartQuery("")
    setAllPrograms(false)
    setShowDesktop(false)
    setJumpList(null)
    setTaskbarHover(null)
    setPowerMenu(false)
  }
  async function createNewOfficeDocument(kind: keyof typeof OFFICE_NEW_FILE) {
    const spec = OFFICE_NEW_FILE[kind]
    const existingNames = new Set(entries.filter(entry => !entry.deleted && entry.parentId === "documents").map(entry => entry.name.toLocaleLowerCase()))
    let number = 1
    let filename = spec.base + " " + number + "." + spec.ext
    while (existingNames.has(filename.toLocaleLowerCase())) {
      number++
      filename = spec.base + " " + number + "." + spec.ext
    }
    try {
      const file = await createBlankOfficeFile(kind, filename)
      const id = crypto.randomUUID()
      const storageId = "office-new-" + id
      await storeUploadedFile(storageId, file)
      const entry: Entry = { id, name: filename, kind: "file", parentId: "documents", size: file.size, modified: new Date().toLocaleDateString("th-TH"), deleted: false, storageId, file }
      pendingOfficeTitles.current[id] = filename
      setEntries(current => [...current, entry])
      openDocument(entry)
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "Could not create a new Office file.")
    }
  }
  function beginTaskbarDrag(event: PointerEvent<HTMLDivElement>) {
    event.preventDefault()
    event.stopPropagation()
    if (taskbarLocked || event.button !== 0) return
    taskbarDragRef.current = event.pointerId
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function finishTaskbarDrag(event: PointerEvent<HTMLElement>) {
    if (taskbarDragRef.current === null) return
    const distances = [
      { position: "left" as const, distance: event.clientX },
      { position: "right" as const, distance: window.innerWidth - event.clientX },
      { position: "top" as const, distance: event.clientY },
      { position: "bottom" as const, distance: window.innerHeight - event.clientY },
    ]
    distances.sort((a, b) => a.distance - b.distance)
    const position = distances[0].position
    setTaskbarPosition(position)
    localStorage.setItem("money102-win7-taskbar-position", position)
    taskbarDragRef.current = null
  }
  function openTaskbarProperties() {
    setTaskbarDraft({ locked: taskbarLocked, autoHide: taskbarAutoHide, smallIcons: taskbarSmallIcons, position: taskbarPosition })
    setTaskbarProperties(true)
  }
  function applyTaskbarProperties() {
    setTaskbarLocked(taskbarDraft.locked)
    setTaskbarAutoHide(taskbarDraft.autoHide)
    setTaskbarSmallIcons(taskbarDraft.smallIcons)
    setTaskbarPosition(taskbarDraft.position)
    localStorage.setItem("money102-win7-taskbar-locked", String(taskbarDraft.locked))
    localStorage.setItem("money102-win7-taskbar-autohide", String(taskbarDraft.autoHide))
    localStorage.setItem("money102-win7-taskbar-small", String(taskbarDraft.smallIcons))
    localStorage.setItem("money102-win7-taskbar-position", taskbarDraft.position)
    setTaskbarProperties(false)
  }
  function togglePin(id: string) {
    setPinnedApps(current => {
      const next = current.includes(id) ? current.filter(item => item !== id) : [...current, id]
      try { localStorage.setItem("money102-win7-pinned", JSON.stringify(next)) } catch {}
      return next
    })
    setJumpList(null)
  }
  function launchPower(action: "sleep" | "shutdown" | "restart") {
    setPowerMenu(false)
    setStartOpen(false)
    if (action === "restart") {
      setWindows([])
      setActive("")
      setShowDesktop(false)
      setPowerState("running")
    } else {
      setPowerState(action)
    }
  }
  function patch(id: string, values: Partial<Win>) { setWindows(current => current.map(item => item.id === id ? { ...item, ...values } : item)) }
  function activateWindow(id: string) {
    setWindows(current => current.map(item => item.id === id ? { ...item, minimized: false } : item))
    setActive(id)
    setShowDesktop(false)
    setTaskbarHover(null)
    setJumpList(null)
  }
  function toggleTaskWindow(id: string) {
    const target = windows.find(item => item.id === id)
    if (!target) return
    if (active === id && !target.minimized && !showDesktop) {
      const next = [...windows].reverse().find(item => item.id !== id && !item.minimized)
      patch(id, { minimized: true })
      setActive(next?.id || "")
    } else activateWindow(id)
  }
  function clickPinnedApp(id: string) {
    const officeApp = id === "word" || id === "excel" || id === "powerpoint"
    const matching = windows.filter(item => item.id === id || item.id.startsWith(id + "-") || (officeApp && item.icon === id))
    const target = matching.find(item => item.id === active) || matching[matching.length - 1]
    if (target) toggleTaskWindow(target.id)
    else openApp(id)
  }
  function close(id: string) {
    const remaining = windows.filter(item => item.id !== id)
    setWindows(remaining)
    if (active === id) setActive([...remaining].reverse().find(item => !item.minimized)?.id || "")
    setTaskbarHover(null)
  }
  function desktopSubtreeIds(id: string): Set<string> {
    const ids = new Set<string>([id])
    const visit = (parentId: string) => entries.filter(entry => entry.parentId === parentId).forEach(entry => { if (!ids.has(entry.id)) { ids.add(entry.id); if (entry.kind === "folder") visit(entry.id) } })
    visit(id)
    return ids
  }
  function desktopEntryLocation(entry: Entry) {
    const segments: string[] = []
    let parentId = entry.parentId
    const visited = new Set<string>()
    while (parentId && !visited.has(parentId)) {
      visited.add(parentId)
      if (parentId === "documents") { segments.unshift("Documents"); break }
      const parent = entries.find(item => item.id === parentId && !item.deleted)
      if (!parent) break
      segments.unshift(parent.name)
      parentId = parent.parentId
    }
    return "Computer\\" + (segments.join("\\") || "Documents")
  }
  function deleteDesktopShortcuts(shortcutIds: string[]) {
    const validIds = shortcutIds.filter(id => !id.startsWith("system:") && entries.some(entry => entry.id === id && !entry.deleted))
    const ids = new Set(validIds.flatMap(id => [...desktopSubtreeIds(id)]))
    if (!ids.size) return
    setEntries(current => current.map(entry => ids.has(entry.id) ? { ...entry, deleted: true, modified: new Date().toLocaleDateString("th-TH") } : entry))
    setDesktopShortcuts(current => current.filter(shortcut => !ids.has(shortcut)))
    setDesktopShortcutSelected(null)
    setDesktopSelection([])
    setDesktopSelectionAnchor(null)
    setDesktopShortcutMenu(null)
  }
  function deleteDesktopShortcut(id: string) { deleteDesktopShortcuts([id]) }
  function createDesktopShortcut(kind: "folder" | "file") {
    const base = kind === "folder" ? "New Folder" : "New Text Document.txt"
    const name = window.prompt(kind === "folder" ? "Folder name" : "Text document name", base)
    if (!name?.trim()) return
    const cleanName = name.trim()
    if (entries.some(entry => !entry.deleted && entry.parentId === "documents" && entry.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) {
      window.alert("An item with that name already exists in Documents.")
      return
    }
    const entry: Entry = {
      id: crypto.randomUUID(), name: cleanName, kind, parentId: "documents", size: 0,
      modified: new Date().toLocaleDateString("th-TH"), deleted: false,
      ...(kind === "file" ? { content: "" } : {})
    }
    setEntries(current => [...current, entry])
    setDesktopShortcuts(current => current.includes(entry.id) ? current : [...current, entry.id])
    setDesktopShortcutSelected(entry.id)
    setDesktopMenu(null)
  }
  async function emptyDesktopRecycleBin() {
    const deleted = entries.filter(entry => entry.deleted)
    if (!deleted.length) { window.alert("Recycle Bin is already empty."); setDesktopShortcutMenu(null); return }
    if (!window.confirm("Permanently delete all items in the Recycle Bin? This cannot be undone.")) return
    const stored = deleted.filter(entry => entry.kind === "file" && entry.storageId)
    const results = await Promise.allSettled(stored.map(entry => removeUploadedFile(entry.storageId!)))
    setEntries(current => current.filter(entry => !entry.deleted))
    setDesktopShortcuts(current => current.filter(id => entries.some(entry => entry.id === id && !entry.deleted)))
    setDesktopShortcutMenu(null)
    if (results.some(result => result.status === "rejected")) window.alert("Recycle Bin emptied. Some stored file data could not be cleared.")
  }
  function removeDesktopShortcut(id: string) {
    setDesktopShortcuts(current => current.filter(shortcut => shortcut !== id))
    setDesktopShortcutSelected(null)
    setDesktopShortcutMenu(null)
  }
  function beginMove(event: PointerEvent<HTMLElement>, item: Win) {
    if (item.maximized || event.button !== 0) return
    event.preventDefault()
    setActive(item.id)
    setDrag({ id: item.id, mode: "move", px: event.clientX, py: event.clientY, x: item.x, y: item.y, width: item.width, height: item.height })
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function beginResize(event: PointerEvent<HTMLElement>, item: Win, edges: string) {
    if (item.maximized || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    setActive(item.id)
    setDrag({ id: item.id, mode: "resize", edges, px: event.clientX, py: event.clientY, x: item.x, y: item.y, width: item.width, height: item.height })
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLElement>) {
    if (!drag) return
    const dx = event.clientX - drag.px
    const dy = event.clientY - drag.py
    if (drag.mode === "move") {
      patch(drag.id, { x: Math.max(-40, Math.min(window.innerWidth - 160, drag.x + dx)), y: Math.max(0, Math.min(window.innerHeight - 90, drag.y + dy)) })
      return
    }
    const edges = drag.edges || ""
    let { x, y, width, height } = drag
    if (edges.includes("e")) width = Math.max(360, drag.width + dx)
    if (edges.includes("s")) height = Math.max(240, drag.height + dy)
    if (edges.includes("w")) { width = Math.max(360, drag.width - dx); x = drag.x + drag.width - width }
    if (edges.includes("n")) { height = Math.max(240, drag.height - dy); y = drag.y + drag.height - height }
    x = Math.max(0, Math.min(x, window.innerWidth - 180))
    y = Math.max(0, Math.min(y, window.innerHeight - 80))
    width = Math.min(width, window.innerWidth - x)
    height = Math.min(height, window.innerHeight - 40 - y)
    patch(drag.id, { x, y, width: Math.max(360, width), height: Math.max(240, height) })
  }
  function finishMove(event: PointerEvent<HTMLElement>) {
    if (!drag) return
    if (drag.mode === "move") {
      const edge = 18
      const x = event.clientX
      const y = event.clientY
      if (y <= edge) {
        patch(drag.id, { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight - 40, maximized: true })
      } else if (x <= edge) {
        patch(drag.id, { x: 0, y: 0, width: Math.floor(window.innerWidth / 2), height: window.innerHeight - 40, maximized: false })
      } else if (x >= window.innerWidth - edge) {
        patch(drag.id, { x: Math.floor(window.innerWidth / 2), y: 0, width: Math.ceil(window.innerWidth / 2), height: window.innerHeight - 40, maximized: false })
      }
    }
    setDrag(null)
  }

  function draw(event: PointerEvent<HTMLCanvasElement>) {
    if (!paintDrawing) return
    const canvas = canvasRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const rect = canvas.getBoundingClientRect()
    ctx.lineWidth = 3
    ctx.lineCap = "round"
    ctx.strokeStyle = paintColor
    ctx.lineTo((event.clientX - rect.left) * (canvas.width / rect.width), (event.clientY - rect.top) * (canvas.height / rect.height))
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo((event.clientX - rect.left) * (canvas.width / rect.width), (event.clientY - rect.top) * (canvas.height / rect.height))
  }
  useEffect(() => { setOpenDocument(() => (entry: Entry) => openApp("document-" + entry.id)) }, [setOpenDocument, windows, entries])
  useEffect(() => {
    function handleShellKeys(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (jumpList) { setJumpList(null); return }
        if (powerMenu) { setPowerMenu(false); return }
        if (startOpen) { setStartOpen(false); setAllPrograms(false); return }
      }
      if (event.key === "Meta" || (event.key === "Escape" && powerState !== "running")) return
      if (event.key === "F4" && event.altKey && active) { event.preventDefault(); close(active); return }
      if (event.key === "t" && event.metaKey) {
        event.preventDefault()
        setTaskbarHover(windows.find(item => !item.minimized)?.id || null)
        return
      }
      if (event.metaKey && /^[1-9]$/.test(event.key)) {
        event.preventDefault()
        const index = Number(event.key) - 1
        const id = pinnedApps[index]
        if (id) openApp(id)
        return
      }
      if (event.altKey && event.key === "Tab" && windows.length > 0) {
        event.preventDefault()
        const currentId = altTabOpen ? altTabWindowId : active
        const currentIndex = windows.findIndex(item => item.id === currentId)
        const direction = event.shiftKey ? -1 : 1
        const nextIndex = currentIndex < 0
          ? (direction > 0 ? 0 : windows.length - 1)
          : (currentIndex + direction + windows.length) % windows.length
        setAltTabWindowId(windows[nextIndex].id)
        setAltTabOpen(true)
        return
      }
    }
    function handleShellKeyUp(event: KeyboardEvent) {
      if (event.key !== "Alt" || !altTabOpen) return
      const target = windows.find(item => item.id === altTabWindowId)
      if (target) {
        setActive(target.id)
        patch(target.id, { minimized: false })
        setShowDesktop(false)
      }
      setAltTabOpen(false)
      setAltTabWindowId("")
    }
    window.addEventListener("keydown", handleShellKeys)
    window.addEventListener("keyup", handleShellKeyUp)
    return () => {
      window.removeEventListener("keydown", handleShellKeys)
      window.removeEventListener("keyup", handleShellKeyUp)
    }
  }, [active, startOpen, windows, jumpList, powerMenu, powerState, pinnedApps, altTabOpen, altTabWindowId])

  const dateText = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(clock)
  const timeText = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit" }).format(clock)
  const calendarFirstWeekday = new Date(clock.getFullYear(), clock.getMonth(), 1).getDay()
  const calendarDayCount = new Date(clock.getFullYear(), clock.getMonth() + 1, 0).getDate()
  const calendarUpcoming = Array.from({ length: 5 }, (_, index) => new Date(clock.getFullYear(), clock.getMonth(), clock.getDate() + index))
  const calendarMonthTitle = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" }).format(clock)
  const calendarMonthGrid = <div className="win7-gadget-calendar-grid">{["S", "M", "T", "W", "T", "F", "S"].map((day, index) => <span key={day + index} className="weekday">{day}</span>)}{Array.from({ length: calendarFirstWeekday }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: calendarDayCount }, (_, index) => index + 1).map(day => <span key={day} className={day === clock.getDate() ? "today" : ""}>{day}</span>)}</div>
  const filteredApps = apps.filter(app => (app.title + " " + app.group).toLowerCase().includes(startQuery.toLowerCase()))
  const sortedDesktopShortcuts = desktopShortcuts
    .map(id => entries.find(item => item.id === id && !item.deleted))
    .filter((entry): entry is Entry => !!entry)
    .sort((a, b) => {
      if (!desktopAutoArrange) return 0
      if (desktopSortBy === "size") return b.size - a.size || a.name.localeCompare(b.name)
      if (desktopSortBy === "type") {
        const typeOf = (entry: Entry) => entry.kind === "folder" ? "folder" : entry.name.split(".").pop()?.toLowerCase() || "file"
        return typeOf(a).localeCompare(typeOf(b)) || a.name.localeCompare(b.name)
      }
      if (desktopSortBy === "modified") {
        const modifiedTime = (value: string) => { const parts = value.split(/[/.\\-]/).map(Number); if (parts.length >= 3 && parts.every(Number.isFinite)) { const [day, month, rawYear] = parts; return new Date(rawYear > 2400 ? rawYear - 543 : rawYear, month - 1, day).getTime() } return Date.parse(value) || 0 }
        return modifiedTime(b.modified) - modifiedTime(a.modified) || a.name.localeCompare(b.name)
      }
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
    })

  const contextEntry = desktopShortcutMenu ? entries.find(entry => entry.id === desktopShortcutMenu.id && !entry.deleted) : undefined
  const contextSystemId = desktopShortcutMenu?.id.startsWith("system:") ? desktopShortcutMenu.id.slice(7) : null
  function selectDesktopIcon(event: MouseEvent<HTMLButtonElement>, id: string) {
    const orderedIds = ["system:computer", "system:documents", "system:recycle", ...sortedDesktopShortcuts.map(entry => entry.id)]
    if (event.ctrlKey || event.metaKey) {
      const next = desktopSelection.includes(id) ? desktopSelection.filter(item => item !== id) : [...desktopSelection, id]
      setDesktopSelection(next)
      setDesktopShortcutSelected(next.includes(id) ? id : next[next.length - 1] || null)
      if (!desktopSelectionAnchor) setDesktopSelectionAnchor(id)
      return
    }
    if (event.shiftKey && (desktopSelectionAnchor || desktopShortcutSelected)) {
      const start = orderedIds.indexOf(desktopSelectionAnchor || desktopShortcutSelected!)
      const end = orderedIds.indexOf(id)
      if (start >= 0 && end >= 0) setDesktopSelection(orderedIds.slice(Math.min(start,end),Math.max(start,end)+1))
      else setDesktopSelection([id])
      setDesktopShortcutSelected(id)
      return
    }
    setDesktopSelection([id])
    setDesktopShortcutSelected(id)
  }
  const showShortcutContext = (event: MouseEvent<HTMLElement>, id: string) => {
    event.preventDefault(); event.stopPropagation()
    setDesktopMenu(null)
    if (!desktopSelection.includes(id)) { setDesktopSelection([id]); setDesktopSelectionAnchor(id) }
    setDesktopShortcutSelected(id)
    setDesktopShortcutMenu({x:Math.max(8,Math.min(event.clientX,window.innerWidth-232)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-340)),id})
  }
  return <main className="win7-desktop" data-theme={appearance.theme || "aero"} data-taskbar-position={taskbarPosition} onContextMenu={event => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest(".win7-desktop-context,.win7-gadget-picker,.win7-gadget-picker-backdrop,.win7-desktop-gadgets,.win7-window,.win7-properties-backdrop,.win7-taskbar,.win7-start,.win7-alt-tab")) return
    if (target.closest(".win7-desktop-icons button")) return
    event.preventDefault(); setDesktopShortcutMenu(null); setDesktopShortcutSelected(null)
    setDesktopMenu({x:Math.max(8,Math.min(event.clientX,window.innerWidth-250)),y:Math.max(8,Math.min(event.clientY,window.innerHeight-360))})
    setStartOpen(false); setJumpList(null)
  }} style={{
    "--win7-glass-blur": String(appearance.glass) + "px",
    "--win7-accent": appearance.accent === "teal" ? "#319b9b" : appearance.accent === "silver" ? "#8498a7" : "#4b9bc3",
    backgroundImage: appearance.wallpaper === "default"
      ? 'url("/wallpapers/windows-7-aero.jpg")'
      : appearance.wallpaper === "aurora"
        ? "radial-gradient(ellipse at 50% 50%,#c5f2fa 0%,#56b7df 30%,#17669f 68%,#092d59 100%)"
        : appearance.wallpaper === "custom" && appearance.customWallpaper
          ? `url("${appearance.customWallpaper}")`
          : "linear-gradient(135deg,#174c7a,#287eaf 52%,#0b315f)",
    backgroundSize: appearance.wallpaper === "custom" ? "cover" : "cover",
    backgroundPosition: "center",
  } as CSSProperties} onPointerDown={beginDesktopMarquee} onPointerMove={event => { move(event); moveDesktopIcon(event); moveGadget(event); moveDesktopMarquee(event); const target = event.target; if (taskbarHover && target instanceof Element && !target.closest(".win7-pinned,.win7-task-buttons,.win7-task-preview")) setTaskbarHover(null) }} onPointerUp={event => { finishTaskbarDrag(event); finishMove(event); setDesktopIconDrag(null); setGadgetDrag(null); setDesktopMarquee(null) }} onPointerCancel={() => { taskbarDragRef.current = null; setDrag(null); setDesktopIconDrag(null); setGadgetDrag(null); setDesktopMarquee(null) }} onClick={event => { const target = event.target; if (target instanceof Element && target.closest(".win7-desktop-context")) return; if (desktopMarqueeDidDragRef.current) desktopMarqueeDidDragRef.current = false; else if (!(target instanceof Element) || !target.closest(".win7-desktop-context,.win7-desktop-icons button,.win7-window,.win7-taskbar,.win7-start,.win7-desktop-gadgets,.win7-gadget-picker")) { setDesktopSelection([]); setDesktopShortcutSelected(null); setDesktopSelectionAnchor(null) }; if (startOpen) setStartOpen(false); if (desktopMenu) setDesktopMenu(null); if (desktopShortcutMenu) setDesktopShortcutMenu(null) }}>
    <div className="win7-wallpaper-glow" />
    {desktopMarquee && desktopMarqueeDidDragRef.current && <div className="win7-desktop-selection-marquee" style={{left:Math.min(desktopMarquee.x1,desktopMarquee.x2),top:Math.min(desktopMarquee.y1,desktopMarquee.y2),width:Math.abs(desktopMarquee.x2-desktopMarquee.x1),height:Math.abs(desktopMarquee.y2-desktopMarquee.y1)}} />}
    {altTabOpen && <div className="win7-alt-tab" role="dialog" aria-label="Switch windows" onClick={event => event.stopPropagation()}>
      <div className="win7-alt-tab-list">
        {windows.map(item => <button key={item.id} className={altTabWindowId === item.id ? "selected" : ""} aria-pressed={altTabWindowId === item.id} onClick={() => { setActive(item.id); patch(item.id, { minimized: false }); setShowDesktop(false); setAltTabOpen(false); setAltTabWindowId("") }}>
          <Win7Icon kind={item.icon as IconKind} size={38} />
          <span>{item.title}</span>
        </button>)}
      </div>
    </div>}
    <div ref={desktopIconsRef} className={`win7-desktop-icons icon-${desktopIconSize} ${desktopIconsVisible ? "" : "icons-hidden"} ${desktopAlignGrid ? "align-grid" : "free-layout"} ${desktopAutoArrange ? "auto-arrange" : "manual-order"}`}>
      <button data-desktop-id="system:computer" className={desktopShortcutSelected === "system:computer" || desktopSelection.includes("system:computer") ? "is-selected" : ""} style={desktopIconStyle("system:computer",0)} onPointerDown={event => beginDesktopIconDrag(event,"system:computer",0)} onContextMenu={event => showShortcutContext(event,"system:computer")} onClick={event => {event.stopPropagation();if(desktopIconDidDragRef.current){event.preventDefault();desktopIconDidDragRef.current=false;return};selectDesktopIcon(event,"system:computer");setDesktopShortcutMenu(null)}} onDoubleClick={e => { e.stopPropagation(); openApp("computer") }}><span><Win7Icon kind="computer" size={38} /></span>Computer</button>
      <button data-desktop-id="system:documents" className={desktopShortcutSelected === "system:documents" || desktopSelection.includes("system:documents") ? "is-selected" : ""} style={desktopIconStyle("system:documents",1)} onPointerDown={event => beginDesktopIconDrag(event,"system:documents",1)} onContextMenu={event => showShortcutContext(event,"system:documents")} onClick={event => {event.stopPropagation();if(desktopIconDidDragRef.current){event.preventDefault();desktopIconDidDragRef.current=false;return};selectDesktopIcon(event,"system:documents");setDesktopShortcutMenu(null)}} onDoubleClick={e => { e.stopPropagation(); openApp("documents") }}><span><Win7Icon kind="folder" size={38} /></span>Documents</button>
      <button data-desktop-id="system:recycle" className={desktopShortcutSelected === "system:recycle" || desktopSelection.includes("system:recycle") ? "is-selected" : ""} style={desktopIconStyle("system:recycle",2)} onPointerDown={event => beginDesktopIconDrag(event,"system:recycle",2)} onContextMenu={event => showShortcutContext(event,"system:recycle")} onClick={event => {event.stopPropagation();if(desktopIconDidDragRef.current){event.preventDefault();desktopIconDidDragRef.current=false;return};selectDesktopIcon(event,"system:recycle");setDesktopShortcutMenu(null)}} onDoubleClick={e => { e.stopPropagation(); openApp("recycle") }}><span><Win7Icon kind="recycle" size={38} full={entries.some(entry => entry.deleted)} /></span>Recycle Bin</button>
      {sortedDesktopShortcuts.map(entry => {
        const ext = entry.name.includes(".") ? entry.name.split(".").pop()?.toLowerCase() || "" : ""
        const app = ["doc","dot","docx","docm","dotx","dotm","odt","ott","fodt","rtf"].includes(ext) ? "word" : ["xls","xlt","xlsx","xlsm","xltx","xltm","ods","ots","fods","csv","tsv"].includes(ext) ? "excel" : ["ppt","pot","pps","pptx","pptm","potx","potm","ppsx","ppsm","odp","otp","fodp"].includes(ext) ? "powerpoint" : ext === "pdf" ? "pdf" : "generic"
        const mark = app === "word" ? "W" : app === "excel" ? "X" : app === "powerpoint" ? "P" : app === "pdf" ? "PDF" : entry.kind === "folder" ? "" : ext.slice(0,3).toUpperCase() || "FILE"
        return <button key={entry.id} data-desktop-id={entry.id} style={desktopIconStyle(entry.id,sortedDesktopShortcuts.findIndex(item=>item.id===entry.id)+3)} onPointerDown={event=>beginDesktopIconDrag(event,entry.id,sortedDesktopShortcuts.findIndex(item=>item.id===entry.id)+3)} className={desktopShortcutSelected === entry.id || desktopSelection.includes(entry.id) ? "is-selected" : ""} onClick={e => { e.stopPropagation(); if (desktopIconDidDragRef.current) { e.preventDefault(); desktopIconDidDragRef.current = false; return }; selectDesktopIcon(e,entry.id); setDesktopShortcutMenu(null) }} onDoubleClick={e => { e.stopPropagation(); if (entry.kind === "file") openDocument(entry); else openApp("folder-" + entry.id) }} onContextMenu={e => showShortcutContext(e, entry.id)} title={entry.name} aria-label={entry.name}><span>{entry.kind === "folder" ? <Win7Icon kind="folder" size={38} /> : <span className={`win7-desktop-file-badge win7-desktop-file-badge-${app}`}><b>{mark}</b></span>}</span>{entry.name}</button>
      })}
    </div>

    {windows.filter(item => !item.minimized && !showDesktop).map(item => <section key={item.id} data-window-id={item.id} className={`win7-window ${active === item.id ? "active" : ""} ${item.maximized ? "maximized" : ""}`} style={item.maximized ? undefined : { left: item.x, top: item.y, width: item.width, height: item.height, zIndex: active === item.id ? 60 : 20 + windows.findIndex(w => w.id === item.id) }} onPointerDown={() => setActive(item.id)} onClick={e => e.stopPropagation()}>
      <header className="win7-titlebar" onPointerDown={e => beginMove(e, item)} onDoubleClick={() => patch(item.id, { maximized: !item.maximized })}>
        <span className="win7-title-icon"><Win7Icon kind={item.icon as IconKind} size={18} /></span><strong>{item.title}</strong>
        <div className="win7-controls">
          <button aria-label="Minimize" onPointerDown={e => e.stopPropagation()} onClick={() => patch(item.id, { minimized: true })}>—</button>
          <button aria-label={item.maximized ? "Restore" : "Maximize"} onPointerDown={e => e.stopPropagation()} onClick={() => patch(item.id, { maximized: !item.maximized })}>{item.maximized ? "❐" : "□"}</button>
          <button className="close" aria-label="Close" onPointerDown={e => e.stopPropagation()} onClick={() => close(item.id)}>×</button>
        </div>
      </header>
      <div className="win7-window-body">
        {item.id === "media-viewer" ? <MediaViewerApp entries={entries} onOpen={entry => openDocument(entry)} />
          : item.id === "computer" || item.id === "documents" || item.id === "recycle"
          ? <WindowsExplorer key={item.id} initialLocation={item.id === "recycle" ? "recycle" : "computer"} />
          : item.id.startsWith("folder-") ? <WindowsExplorer key={item.id} initialEntryId={item.id.slice(7)} />
          : item.id.startsWith("document-")
            ? <DocumentViewer entry={entries.find(entry => entry.id === item.id.slice(9)) || null} onSave={(target, content) => { setEntries(current => current.map(entry => entry.id === target.id ? { ...entry, content, file: undefined, storageId: undefined, size: new Blob([content]).size, modified: new Date().toLocaleDateString("th-TH") } : entry)) }} onSaveAs={(target, content, name) => { const cleanName = name.trim(); if (!cleanName) return false; const collision = entries.some(entry => !entry.deleted && entry.parentId === target.parentId && entry.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase()); if (collision) { window.alert("A file with that name already exists in this folder."); return false; } const copy: Entry = { id: crypto.randomUUID(), name: cleanName, kind: "file", parentId: target.parentId, size: new Blob([content]).size, modified: new Date().toLocaleDateString("th-TH"), deleted: false, content }; setEntries(current => [...current, copy]); openApp("document-" + copy.id); return true; }} onSaveOffice={async (target, file) => { const storageId = target.storageId || "office-edited-" + target.id; await storeUploadedFile(storageId, file); setEntries(current => current.map(item => item.id === target.id ? { ...item, name: file.name, file, storageId, content: undefined, size: file.size, modified: new Date().toLocaleDateString("th-TH") } : item)); }} />
          : item.id === "control" || item.id === "personalization" || item.id === "display" || item.id === "system"
              ? <Windows7ControlPanel appearance={appearance} onAppearanceChange={next => { setAppearance(next); try { localStorage.setItem("money102-win7-appearance", JSON.stringify(next)) } catch {} }} initialPage={item.id === "personalization" ? "appearance" : item.id === "display" ? "display" : item.id === "system" ? "system" : "home"} />
              : ["run","cmd","taskmgr","action-center","backup","system-restore","update","firewall","device-manager","disk-management","event-viewer","help","snipping"].includes(item.id)
                ? <Windows7Utilities appId={item.id} entries={entries} setEntries={setEntries} desktopShortcuts={desktopShortcuts} setDesktopShortcuts={setDesktopShortcuts} windows={windows} onLaunch={openApp} onEndTask={close} />
              : item.id === "wordpad"
                ? <div className="win7-editor"><div className="win7-app-menu">File　 Edit　 View　 Insert　 Format　 Help</div><div className="win7-wordpad-ribbon"><button onClick={() => document.execCommand("bold")}>B</button><button onClick={() => document.execCommand("italic")}>I</button><button onClick={() => document.execCommand("underline")}>U</button><select aria-label="Font size" defaultValue="16" onChange={event => { document.execCommand("fontSize", false, "7"); const editor = document.querySelector(".win7-wordpad-content font[size='7']"); if (editor instanceof HTMLElement) editor.style.fontSize = `${event.target.value}px` }}><option value="12">12</option><option value="16">16</option><option value="20">20</option><option value="24">24</option></select></div><div className="win7-wordpad-content" contentEditable suppressContentEditableWarning role="textbox" aria-label="WordPad document" /></div>
              : item.id === "notepad"
                ? <div className="win7-editor"><div className="win7-app-menu"><button onClick={() => {const blob=new Blob([notepad],{type:"text/plain"});const url=URL.createObjectURL(blob);const anchor=document.createElement("a");anchor.href=url;anchor.download="Untitled.txt";anchor.click();window.setTimeout(()=>URL.revokeObjectURL(url),1000)}}>Save as…</button>　 Edit　 Format　 View　 Help</div><textarea value={notepad} onChange={e => {setNotepad(e.target.value);localStorage.setItem("money102-win7-notepad",e.target.value)}} placeholder="Start typing..." /></div>
                : item.id === "calculator"
                  ? <div className="win7-calculator"><div className="calc-display">{calc}</div><div className="calc-keys">{["％","CE","C","⌫","7","8","9","÷","4","5","6","×","1","2","3","−","±","0",".","+","="].map(key => <button key={key} onClick={() => setCalc(value => key === "C" || key === "CE" ? "0" : key === "=" ? (() => { try { return String(Function("return (" + value.split("×").join("*").split("÷").join("/") + ")")()) } catch { return "Error" } })() : value === "0" || value === "Error" ? key : value + key)}>{key}</button>)}</div></div>
                  : item.id === "sticky"
                    ? <div className="win7-sticky"><textarea value={notes} onChange={e => {setNotes(e.target.value);localStorage.setItem("money102-win7-sticky-notes",e.target.value)}} /></div>
                    : item.id === "paint"
                      ? <div className="win7-paint"><div className="win7-app-menu">File　 Edit　 View　 Image　 Colors　 Help <span>{["#1d4ed8","#dc2626","#16a34a","#111827","#f59e0b"].map(color => <button key={color} style={{ background: color }} onClick={() => setPaintColor(color)} aria-label={color} />)}<button onClick={() => { const ctx = canvasRef.current?.getContext("2d"); ctx?.clearRect(0,0,canvasRef.current?.width || 0,canvasRef.current?.height || 0) }}>Clear</button></span></div><canvas ref={canvasRef} width={900} height={520} onPointerDown={e => { setPaintDrawing(true); const ctx = canvasRef.current?.getContext("2d"); if (ctx) { const r = e.currentTarget.getBoundingClientRect(); ctx.beginPath(); ctx.moveTo((e.clientX-r.left)*900/r.width,(e.clientY-r.top)*520/r.height) } }} onPointerMove={draw} onPointerUp={() => setPaintDrawing(false)} /></div>
                      : <div className="win7-about"><span><Win7Icon kind="computer" size={64} /></span><h2>Windows 7</h2><p>Web Desktop Experience</p><small>Browser-based recreation</small></div>}
      </div>
      {!item.maximized && ["n", "s", "e", "w", "ne", "nw", "se", "sw"].map(edge => <div key={edge} className={`win7-resize-handle handle-${edge}`} onPointerDown={event => beginResize(event, item, edge)} />)}
    </section>)}

    {desktopShortcutMenu && <div className="win7-desktop-context win7-shortcut-context" style={{left:desktopShortcutMenu.x,top:desktopShortcutMenu.y}} role="menu" aria-label={contextEntry ? contextEntry.name : "Desktop item"} onClick={event => event.stopPropagation()}>
      <button role="menuitem" onClick={() => { if (contextEntry?.kind === "file") openDocument(contextEntry); else if (contextEntry?.kind === "folder") openApp("folder-" + contextEntry.id); else openApp(contextSystemId === "computer" ? "computer" : contextSystemId === "recycle" ? "recycle" : "documents"); setDesktopShortcutMenu(null) }}>Open</button>
      {contextEntry?.kind === "file" && <>
        <button role="menuitem" onClick={() => { openDocument(contextEntry); setDesktopShortcutMenu(null) }}>Preview</button>
        {["mp3","wav","ogg","m4a","mp4","webm","mov","mkv"].includes(contextEntry.name.split(".").pop()?.toLowerCase() || "") && <button role="menuitem" onClick={() => { openDocument(contextEntry); setDesktopShortcutMenu(null) }}>Play</button>}
        <div className="win7-context-divider" /><span className="win7-context-label">Open with</span>
        <button role="menuitem" onClick={() => { openDocument(contextEntry); setDesktopShortcutMenu(null) }}>Default viewer</button>
        <div className="win7-context-divider" />
        <button role="menuitem" onClick={() => { const name=window.prompt("Rename",contextEntry.name); if(name?.trim()) setEntries(current=>current.map(item=>item.id===contextEntry.id?{...item,name:name.trim(),modified:new Date().toLocaleDateString("th-TH")}:item)); setDesktopShortcutMenu(null) }}>Rename</button>
        <button role="menuitem" onClick={() => deleteDesktopShortcuts(desktopSelection.includes(contextEntry.id) && desktopSelection.length > 1 ? desktopSelection : [contextEntry.id])}>Delete</button>
      </>}
      {contextEntry?.kind === "folder" && <>
        <button role="menuitem" onClick={() => { openApp("folder-" + contextEntry.id); setDesktopShortcutMenu(null) }}>Open folder</button>
        <div className="win7-context-divider" />
        <button role="menuitem" onClick={() => { const name=window.prompt("Rename folder",contextEntry.name); if(name?.trim()) setEntries(current=>current.map(item=>item.id===contextEntry.id?{...item,name:name.trim(),modified:new Date().toLocaleDateString("th-TH")}:item)); setDesktopShortcutMenu(null) }}>Rename</button>
        <button role="menuitem" onClick={() => deleteDesktopShortcuts(desktopSelection.includes(contextEntry.id) && desktopSelection.length > 1 ? desktopSelection : [contextEntry.id])}>Delete</button>
      </>}
      {contextEntry && <button role="menuitem" onClick={() => { setDesktopPropertiesEntry(contextEntry); setDesktopShortcutMenu(null) }}>Properties</button>}
      {contextSystemId && <><button role="menuitem" onClick={() => { openApp(contextSystemId==="computer"?"computer":contextSystemId==="recycle"?"recycle":"documents"); setDesktopShortcutMenu(null) }}>Explore</button>{contextSystemId === "computer" && <button role="menuitem" onClick={() => { openApp("system"); setDesktopShortcutMenu(null) }}>Properties</button>}{contextSystemId === "recycle" && <button role="menuitem" onClick={() => void emptyDesktopRecycleBin()}>Empty Recycle Bin</button>}</>}
      <div className="win7-context-divider" />
      {contextEntry && <button role="menuitem" onClick={() => removeDesktopShortcut(contextEntry.id)}>Remove from desktop</button>}
    </div>}
    {desktopPropertiesEntry && <div className="win7-properties-backdrop" onClick={() => setDesktopPropertiesEntry(null)}><section className="win7-properties win7-desktop-properties" role="dialog" aria-modal="true" aria-labelledby="win7-desktop-properties-title" onClick={event => event.stopPropagation()}>
      <header id="win7-desktop-properties-title"><Win7Icon kind={desktopPropertiesEntry.kind === "folder" ? "folder" : "document"} size={25} />{desktopPropertiesEntry.name} — Properties</header>
      <div className="win7-properties-section"><b>General</b>
        <div><b>Name:</b><span>{desktopPropertiesEntry.name}</span></div>
        <div><b>Type:</b><span>{desktopPropertiesEntry.kind === "folder" ? "File folder" : (desktopPropertiesEntry.name.split(".").pop() || "File").toUpperCase() + " File"}</span></div>
        <div><b>Location:</b><span>{desktopEntryLocation(desktopPropertiesEntry)}</span></div>
        <div><b>Size:</b><span>{desktopPropertiesEntry.kind === "folder" ? entries.filter(entry => !entry.deleted && entry.parentId === desktopPropertiesEntry.id).length + " items" : desktopPropertiesEntry.size.toLocaleString("en-US") + " bytes"}</span></div>
        <div><b>Date modified:</b><span>{desktopPropertiesEntry.modified}</span></div>
      </div>
      <p>Changes to this item are saved in this browser workspace.</p>
      <footer><button onClick={() => setDesktopPropertiesEntry(null)}>OK</button></footer>
    </section></div>}
    {desktopMenu && createPortal(<div className="win7-desktop-context" style={{left:desktopMenu.x,top:desktopMenu.y}} onPointerDown={event => event.stopPropagation()} onPointerUp={event => event.stopPropagation()} onPointerMove={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
      <button onClick={() => { setClock(new Date()); setDesktopShortcutSelected(null); setDesktopShortcutMenu(null); setDesktopMenu(null) }}>Refresh</button>
      <div className="win7-context-divider" />
      <span className="win7-context-label">New</span>
      <button onClick={() => createDesktopShortcut("folder")}>Folder</button>
      <button onClick={() => createDesktopShortcut("file")}>Text Document</button>
      <div className="win7-context-divider" />
      <span className="win7-context-label">View</span>
      <div className="win7-context-options" role="group" aria-label="Desktop icon size">
        {(["large", "medium", "small"] as const).map(size => <button key={size} className={desktopIconSize === size ? "is-selected" : ""} aria-pressed={desktopIconSize === size} onClick={() => { setDesktopIconSize(size); try { localStorage.setItem("money102-win7-desktop-icon-size", size) } catch {} setDesktopMenu(null) }}>{size[0].toUpperCase() + size.slice(1)} icons</button>)}
      </div>
      <div className="win7-context-divider" />
      <button role="menuitemcheckbox" aria-checked={desktopAutoArrange} onClick={() => { const next = !desktopAutoArrange; setDesktopAutoArrange(next); try { localStorage.setItem("money102-win7-auto-arrange", String(next)) } catch {} setDesktopMenu(null) }}>{desktopAutoArrange ? "✓ " : ""}Auto arrange icons</button>
      <button role="menuitemcheckbox" aria-checked={desktopAlignGrid} onClick={() => { const next = !desktopAlignGrid; setDesktopAlignGrid(next); try { localStorage.setItem("money102-win7-align-grid", String(next)) } catch {}; if (next) { const rowHeight = desktopIconSize === "small" ? 76 : desktopIconSize === "large" ? 108 : 92; const maxX = Math.max(0, (desktopIconsRef.current?.clientWidth || window.innerWidth - 20) - 88); const maxY = Math.max(0, (desktopIconsRef.current?.clientHeight || window.innerHeight - 60) - 82); setDesktopIconPositions(current => Object.fromEntries(Object.entries(current).map(([id,pos]) => [id,{x:Math.max(0,Math.min(maxX,Math.round(pos.x/92)*92)),y:Math.max(0,Math.min(maxY,Math.round(pos.y/rowHeight)*rowHeight))}]))); } setDesktopMenu(null) }}>{desktopAlignGrid ? "✓ " : ""}Align icons to grid</button>
      <div className="win7-context-divider" />
      <span className="win7-context-label">Sort by</span>
      {([{id:"name",label:"Name"},{id:"size",label:"Size"},{id:"type",label:"Item type"},{id:"modified",label:"Date modified"}] as const).map(option => <button key={option.id} className={desktopSortBy === option.id ? "is-selected" : ""} aria-pressed={desktopSortBy === option.id} onClick={() => { setDesktopSortBy(option.id); setDesktopAutoArrange(true); try { localStorage.setItem("money102-win7-desktop-sort", option.id); localStorage.setItem("money102-win7-auto-arrange", "true") } catch {} setDesktopMenu(null) }}>{option.label}</button>)}
      <div className="win7-context-divider" />
      <button onClick={() => { const next=!desktopIconsVisible; setDesktopIconsVisible(next); try { localStorage.setItem("money102-win7-desktop-icons",String(next)) } catch {} setDesktopMenu(null) }}>{desktopIconsVisible ? "Hide desktop icons" : "Show desktop icons"}</button>
      <div className="win7-context-divider" />
      <button onClick={() => { openApp("display"); setDesktopMenu(null) }}>Screen resolution</button>
      <button onClick={() => { openApp("personalization"); setDesktopMenu(null) }}>Personalize</button>
      <button onClick={() => { setGadgetPickerOpen(true); setDesktopMenu(null) }}>Gadgets</button>
    </div>, document.body)}
    {gadgetPickerOpen && <div className="win7-gadget-picker-backdrop" onClick={() => setGadgetPickerOpen(false)}><section className="win7-gadget-picker" role="dialog" aria-modal="true" aria-label="Desktop Gadgets" onClick={event => event.stopPropagation()}><header><b>Desktop Gadgets</b><button aria-label="Close" onClick={() => setGadgetPickerOpen(false)}>×</button></header><p>Add useful mini-apps to your desktop. Gadgets are saved in this browser.</p><label><input type="checkbox" checked={clockGadgetVisible} onChange={event => { setClockGadgetVisible(event.target.checked); localStorage.setItem("money102-win7-clock-gadget", String(event.target.checked)) }} /> Clock</label><label className="win7-gadget-style-row"><span>Clock style</span><select value={clockGadgetStyle} onChange={event => { setClockGadgetStyle(event.target.value); localStorage.setItem("money102-win7-clock-gadget-style", event.target.value) }}><option value="analog">Analog</option><option value="digital">Digital</option><option value="minimal">Minimal</option><option value="neon">Neon</option><option value="flip">Flip clock</option></select></label><label><input type="checkbox" checked={calendarGadgetVisible} onChange={event => { setCalendarGadgetVisible(event.target.checked); localStorage.setItem("money102-win7-calendar-gadget", String(event.target.checked)) }} /> Calendar</label><label className="win7-gadget-style-row"><span>Calendar style</span><select value={calendarGadgetStyle} onChange={event => { setCalendarGadgetStyle(event.target.value); localStorage.setItem("money102-win7-calendar-gadget-style", event.target.value) }}><option value="month">Month grid</option><option value="agenda">Agenda</option><option value="compact">Compact date</option><option value="cards">Day cards</option><option value="year">Year overview</option></select></label><footer><button onClick={() => setGadgetPickerOpen(false)}>Close</button></footer></section></div>}
    {(clockGadgetVisible || calendarGadgetVisible) && <aside className="win7-desktop-gadgets" aria-label="Desktop gadgets">{clockGadgetVisible && <section className={`win7-gadget-clock gadget-clock-${clockGadgetStyle}`} style={{position:"absolute",left:gadgetPositions.clock?.x ?? Math.max(8,window.innerWidth-190),top:gadgetPositions.clock?.y ?? 18}}><div className="win7-gadget-drag-handle" onPointerDown={event=>beginGadgetDrag(event,"clock")}>Clock</div>{clockGadgetStyle === "analog" ? <><div className="win7-gadget-face"><svg viewBox="0 0 100 100" role="img" aria-label="Analog clock"><circle cx="50" cy="50" r="47" fill="none" stroke="#7f9baa" strokeWidth="1.5"/>{Array.from({length:12},(_,index)=><line key={index} x1="50" y1="8" x2="50" y2={index%3===0?16:12} stroke="#52778c" strokeWidth={index%3===0?2:1} transform={`rotate(${index*30} 50 50)`}/>)}<line x1="50" y1="50" x2="50" y2="28" stroke="#244b62" strokeWidth="4" strokeLinecap="round" transform={`rotate(${(clock.getHours()%12)*30+clock.getMinutes()*.5} 50 50)`}/><line x1="50" y1="50" x2="50" y2="17" stroke="#367da7" strokeWidth="2.6" strokeLinecap="round" transform={`rotate(${clock.getMinutes()*6} 50 50)`}/><line x1="50" y1="55" x2="50" y2="12" stroke="#d14c45" strokeWidth="1" strokeLinecap="round" transform={`rotate(${clock.getSeconds()*6} 50 50)`}/><circle cx="50" cy="50" r="3" fill="#244b62"/></svg></div><b>{new Intl.DateTimeFormat(undefined,{weekday:"long"}).format(clock)}</b></> : clockGadgetStyle === "digital" ? <><strong>{clock.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",second:"2-digit"})}</strong><small>{new Intl.DateTimeFormat(undefined,{dateStyle:"full"}).format(clock)}</small></> : clockGadgetStyle === "minimal" ? <><strong>{clock.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit"})}</strong><small>{new Intl.DateTimeFormat(undefined,{weekday:"short",month:"short",day:"numeric"}).format(clock)}</small></> : clockGadgetStyle === "neon" ? <><strong>{clock.toLocaleTimeString(undefined,{hour:"2-digit",minute:"2-digit",second:"2-digit",hour12:false})}</strong><small>{new Intl.DateTimeFormat(undefined,{weekday:"long",month:"long",day:"numeric"}).format(clock)}</small></> : <><div className="win7-flip-clock"><span>{String(clock.getHours()).padStart(2,"0")}</span><i>:</i><span>{String(clock.getMinutes()).padStart(2,"0")}</span></div><small>{new Intl.DateTimeFormat(undefined,{dateStyle:"full"}).format(clock)}</small></>}</section>}{calendarGadgetVisible && <section className={`win7-gadget-calendar gadget-calendar-${calendarGadgetStyle}`} style={{position:"absolute",left:gadgetPositions.calendar?.x ?? Math.max(8,window.innerWidth-190),top:gadgetPositions.calendar?.y ?? 220}}><div className="win7-gadget-drag-handle" onPointerDown={event=>beginGadgetDrag(event,"calendar")}>Calendar</div><b>{calendarMonthTitle}</b>{calendarGadgetStyle === "month" ? calendarMonthGrid : calendarGadgetStyle === "agenda" ? <div className="win7-gadget-agenda">{calendarUpcoming.map(day=><div key={day.toISOString()} className={day.getDate()===clock.getDate()?"today":""}><b>{new Intl.DateTimeFormat(undefined,{weekday:"short"}).format(day)}</b><span>{new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric"}).format(day)}</span></div>)}</div> : calendarGadgetStyle === "compact" ? <div className="win7-gadget-compact-date"><strong>{clock.getDate()}</strong><span>{new Intl.DateTimeFormat(undefined,{weekday:"long"}).format(clock)}</span><small>{new Intl.DateTimeFormat(undefined,{month:"long",year:"numeric"}).format(clock)}</small></div> : calendarGadgetStyle === "cards" ? <div className="win7-gadget-day-cards">{Array.from({length:calendarDayCount},(_,index)=>index+1).map(day=><span key={day} className={day===clock.getDate()?"today":""}>{day}</span>)}</div> : <div className="win7-gadget-year-grid">{Array.from({length:12},(_,month)=><span key={month} className={month===clock.getMonth()?"current":""}>{new Intl.DateTimeFormat(undefined,{month:"short"}).format(new Date(clock.getFullYear(),month,1))}</span>)}</div>}</section>}</aside>}
    {startOpen && <div className="win7-start" onClick={e => e.stopPropagation()}>
      <div className="win7-start-user"><div className="win7-user-avatar"><Win7Icon kind="user" size={30} /></div><b>Guest</b></div>
      <div className="win7-start-columns">
        <div className="win7-start-programs">
          {!allPrograms ? <>
            <div className="win7-start-section-label">Recently used programs</div>
            {(startQuery ? filteredApps : [...apps].sort((a,b) => windows.findIndex(w => w.id === b.id) - windows.findIndex(w => w.id === a.id)).slice(0,6)).map(app => <button key={app.id} onClick={() => openApp(app.id)} onContextMenu={e => { e.preventDefault(); setJumpList(app.id) }}><span><Win7Icon kind={app.icon as IconKind} size={27} /></span><div><b>{app.title}</b><small>{app.group}</small></div></button>)}
            {startQuery && filteredApps.length === 0 && <p>No programs found</p>}
            <button className="all-programs" onClick={() => { setAllPrograms(true); setStartQuery("") }}>All Programs　›</button>
          </> : <>
            <button className="all-programs back" onClick={() => setAllPrograms(false)}>‹　Back</button>
            <div className="win7-start-section-label">Programs</div>
            {apps.filter(app => !startQuery || (app.title + " " + app.group).toLowerCase().includes(startQuery.toLowerCase())).map(app => <button key={app.id} onClick={() => openApp(app.id)}><span><Win7Icon kind={app.icon as IconKind} size={27} /></span><div><b>{app.title}</b><small>{app.group}</small></div></button>)}
          </>}
        </div>
        <div className="win7-start-links">
          {[{name:"Documents",id:"documents",icon:"folder"},{name:"Pictures",id:"media-viewer",icon:"picture"},{name:"Music",id:"media-viewer",icon:"sticky"},{name:"Computer",id:"computer",icon:"computer"},{name:"Control Panel",id:"control",icon:"control"},{name:"Devices and Printers",id:"device-manager",icon:"printer"},{name:"Default Programs",id:"control",icon:"programs"},{name:"Help and Support",id:"help",icon:"help"}].map(link => <button key={link.name} onClick={() => openApp(link.id)}><Win7Icon kind={link.icon as IconKind} size={20} />　{link.name}</button>)}
          <div className="win7-power-area"><button className="shutdown" onClick={() => setPowerMenu(value => !value)}>⏻　Shut down <span>▾</span></button>
            {powerMenu && <div className="win7-power-menu">
              <button onClick={() => launchPower("sleep")}>Sleep</button>
              <button onClick={() => launchPower("restart")}>Restart</button>
              <button onClick={() => launchPower("shutdown")}>Shut down</button>
              <button onClick={() => { setPowerMenu(false); setStartOpen(false) }}>Cancel</button>
            </div>}
          </div>
        </div>
      </div>
      <div className="win7-start-search"><span><Win7Icon kind="search" size={17} /></span><input ref={searchRef} value={startQuery} onChange={e => { setStartQuery(e.target.value); setAllPrograms(true) }} onKeyDown={e => { if (e.key === "Enter" && filteredApps[0]) openApp(filteredApps[0].id) }} placeholder="Search programs and files" autoFocus /></div>
    </div>}

    <footer className={`win7-taskbar position-${taskbarPosition} ${taskbarAutoHide ? "auto-hide" : ""} ${taskbarSmallIcons ? "small-icons" : ""}`} onClick={e => e.stopPropagation()} onContextMenu={e => { if (e.target === e.currentTarget) { e.preventDefault(); setJumpList("taskbar") } }}>
      <button className={`win7-start-orb ${startOpen ? "pressed" : ""}`} aria-label="Start" onClick={() => { setStartOpen(value => !value); setAllPrograms(false); setPowerMenu(false) }}><span>⊞</span></button>
      <div className="win7-taskbar-grip" title={taskbarLocked ? "Taskbar locked" : "Drag to move taskbar"} aria-label={taskbarLocked ? "Taskbar locked" : "Drag to move taskbar"} onPointerDown={beginTaskbarDrag} />
      <div className="win7-pinned">{pinnedApps.map(id => { const app = apps.find(item => item.id === id); const officeApp = id === "word" || id === "excel" || id === "powerpoint"; const running = windows.some(item => item.id === id || item.id.startsWith(id + "-") || (officeApp && item.icon === id)); const selected = active === id || active.startsWith(id + "-") || (officeApp && windows.some(item => item.id === active && item.icon === id)); return app ? <button key={app.id} className={`${selected ? "selected" : ""} ${running ? "running" : ""}`} title={app.title} aria-label={`${app.title}${running ? ", running" : ""}`} aria-pressed={selected} onMouseEnter={() => setTaskbarHover(app.id)} onContextMenu={e => showJumpList(e,app.id)} onClick={() => clickPinnedApp(app.id)}><Win7Icon kind={app.icon as IconKind} size={25} /></button> : null })}</div>
      <div className="win7-task-buttons">{windows.map(item => <button key={item.id} title={item.title} aria-label={`${item.title}${item.minimized ? ", minimized" : active === item.id ? ", active" : ", open"}`} aria-pressed={active === item.id && !item.minimized} className={`${active === item.id && !item.minimized ? "selected" : ""} ${item.minimized ? "minimized" : "running"}`} onMouseEnter={() => setTaskbarHover(item.id)} onContextMenu={e => showJumpList(e,item.id)} onClick={() => toggleTaskWindow(item.id)}><Win7Icon kind={item.icon as IconKind} size={21} /><span>{item.title}</span></button>)}</div>
      <div className="win7-tray"><span>⌃</span><span><Win7Icon kind="sound" size={17} /></span><span><Win7Icon kind="network" size={17} /></span><div>{timeText}<small>{dateText}</small></div></div>
      <button className="win7-show-desktop" title="Show desktop" onClick={() => setShowDesktop(value => !value)} />
    </footer>
    {taskbarHover && !jumpList && !startOpen && <div className="win7-task-preview" onMouseEnter={() => setTaskbarHover(taskbarHover)} onMouseLeave={() => setTaskbarHover(null)}>
      {windows.filter(item => item.id === taskbarHover || item.id.startsWith(taskbarHover + "-") || ((taskbarHover === "word" || taskbarHover === "excel" || taskbarHover === "powerpoint") && item.icon === taskbarHover)).map(item => <div className="win7-preview-card" key={item.id}>
        <div className="win7-preview-title"><Win7Icon kind={item.icon as IconKind} size={17}/><span>{item.title}</span><button aria-label="Close window" onClick={() => { close(item.id); setTaskbarHover(null) }}>×</button></div>
        <div className="win7-preview-snapshot" aria-label={`Preview of ${item.title}`}><div dangerouslySetInnerHTML={{ __html: taskbarPreviewHtml[item.id] || "" }} />{!taskbarPreviewHtml[item.id] && <div className="win7-preview-fallback"><Win7Icon kind={item.icon as IconKind} size={34}/><b>{item.title}</b><small>{item.minimized ? "Minimized window" : "Open window"}</small></div>}</div>
        <button className="win7-preview-activate" onClick={() => activateWindow(item.id)}>Switch to this window</button>
      </div>)}
    </div>}
    {jumpList && <div className="win7-jump-list" style={{position:"fixed",left:jumpPosition.x,top:jumpPosition.y,bottom:"auto"}} onClick={e => e.stopPropagation()}>
      {jumpList === "taskbar" ? <>
        <button onClick={() => { setWindows(current => current.map((item,index) => ({...item,minimized:false,maximized:false,x:70+index*28,y:35+index*28,width:Math.min(900,window.innerWidth-90-index*28),height:Math.min(600,window.innerHeight-75-index*28)}))); setShowDesktop(false); setJumpList(null) }}>Cascade windows</button>
        <button onClick={() => { const height=(window.innerHeight-40)/Math.max(1,windows.length); setWindows(current => current.map((item,index) => ({...item,minimized:false,maximized:false,x:0,y:Math.round(index*height),width:window.innerWidth,height:Math.max(240,Math.round(height))}))); setShowDesktop(false); setJumpList(null) }}>Show windows stacked</button>
        <button onClick={() => { const width=window.innerWidth/Math.max(1,windows.length); setWindows(current => current.map((item,index) => ({...item,minimized:false,maximized:false,x:Math.round(index*width),y:0,width:Math.max(360,Math.round(width)),height:window.innerHeight-40}))); setShowDesktop(false); setJumpList(null) }}>Show windows side by side</button>
        <button onClick={() => { setShowDesktop(true); setJumpList(null) }}>Show the desktop</button>
        <button onClick={() => { openTaskbarProperties(); setJumpList(null) }}>Taskbar properties</button>
      </> : <>
        <div className="win7-jump-heading">{apps.find(app => app.id === jumpList)?.title || windows.find(item => item.id === jumpList)?.title || jumpList}</div>
        <button onClick={() => { openApp(jumpList); setJumpList(null) }}>Open</button>
        {apps.some(app => app.id === jumpList) && <button onClick={() => {openApp(jumpList,true);setJumpList(null)}}>Open a new window</button>}
        {windows.filter(item => item.id === jumpList || item.id.startsWith(jumpList + "-") || ((jumpList === "word" || jumpList === "excel" || jumpList === "powerpoint") && item.icon === jumpList)).map(item => <button key={item.id} onClick={() => {patch(item.id,{minimized:false});setActive(item.id);setShowDesktop(false);setJumpList(null)}}>Switch to {item.title}</button>)}
        {windows.some(item => item.id === jumpList) && <button onClick={() => { close(jumpList); setJumpList(null) }}>Close window</button>}
        {apps.some(app => app.id === jumpList) && <button onClick={() => togglePin(jumpList)}>{pinnedApps.includes(jumpList) ? "Unpin from taskbar" : "Pin to taskbar"}</button>}
      </>}
    </div>}
    {taskbarProperties && <div className="win7-taskbar-properties-backdrop" onClick={() => setTaskbarProperties(false)}><section className="win7-taskbar-properties" onClick={event => event.stopPropagation()}><header><b>Taskbar and Start Menu Properties</b><button aria-label="Close" onClick={() => setTaskbarProperties(false)}>×</button></header><div className="win7-taskbar-properties-body"><label><input type="checkbox" checked={taskbarDraft.locked} onChange={event => setTaskbarDraft(current => ({ ...current, locked: event.target.checked }))}/> Lock the taskbar</label><label><input type="checkbox" checked={taskbarDraft.autoHide} onChange={event => setTaskbarDraft(current => ({ ...current, autoHide: event.target.checked }))}/> Auto-hide the taskbar</label><label><input type="checkbox" checked={taskbarDraft.smallIcons} onChange={event => setTaskbarDraft(current => ({ ...current, smallIcons: event.target.checked }))}/> Use small icons</label><label className="win7-taskbar-location"><span>Taskbar location on screen</span><select value={taskbarDraft.position} onChange={event => setTaskbarDraft(current => ({ ...current, position: event.target.value as "bottom" | "top" | "left" | "right" }))}><option value="bottom">Bottom</option><option value="top">Top</option><option value="left">Left</option><option value="right">Right</option></select></label><p>Taskbar preferences are saved in this browser.</p></div><footer><button onClick={applyTaskbarProperties}>OK</button><button onClick={() => setTaskbarProperties(false)}>Cancel</button></footer></section></div>}
    {powerState !== "running" && <div className="win7-power-screen">
      <div className="win7-power-screen-card"><Win7Icon kind="computer" size={58}/><h2>{powerState === "sleep" ? "Sleeping" : "Shutting down"}</h2><p>{powerState === "sleep" ? "This desktop is in sleep mode." : "It is now safe to close this browser tab."}</p><button onClick={() => setPowerState("running")}>Resume Windows</button></div>
    </div>}
  </main>
}
function Money102ResponsiveShell() {
  const [mobileMode, setMobileMode] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 760px)").matches)

  useEffect(() => {
    const media = window.matchMedia("(max-width: 760px)")
    const update = () => setMobileMode(media.matches)
    update()
    media.addEventListener("change", update)
    return () => media.removeEventListener("change", update)
  }, [])

  return mobileMode ? <MobileDocuments /> : <Windows7Shell />
}

export default function Windows7Desktop() {
  return <WindowsExplorerProvider><Money102ResponsiveShell /></WindowsExplorerProvider>
}

