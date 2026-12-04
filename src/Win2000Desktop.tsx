import { useEffect, useState, type PointerEvent } from "react"
import WindowsExplorer, { WindowsExplorerProvider, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import DocumentViewer from "./DocumentViewer"
import "./win2000.css"

type WindowItem = { id: string; title: string; icon: string; minimized: boolean; maximized: boolean; x: number; y: number; width: number; height: number }

function Win2000DesktopShell() {
  const { entries, desktopShortcuts, setOpenDocument } = useWindowsExplorerStore()
  const [shortcutTarget, setShortcutTarget] = useState<string | null>(null)
  const [windows, setWindows] = useState<WindowItem[]>([])
  const [active, setActive] = useState("")
  const [startOpen, setStartOpen] = useState(false)
  const [clock, setClock] = useState(new Date())
  const [pointerAction, setPointerAction] = useState<{ id: string; mode: "move" | "resize"; edge?: string; px: number; py: number; x: number; y: number; width: number; height: number } | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  function openWindow(id: string, title: string, icon: string) {
    setWindows(current => {
      const existing = current.find(item => item.id === id)
      if (existing) return current.map(item => item.id === id ? { ...item, minimized: false } : item)
      return [...current, { id, title, icon, minimized: false, maximized: false, x: 110 + current.length * 28, y: 65 + current.length * 24, width: 720, height: 500 }]
    })
    setActive(id)
    setStartOpen(false)
  }

  function patchWindow(id: string, patch: Partial<WindowItem>) {
    setWindows(current => current.map(item => item.id === id ? { ...item, ...patch } : item))
  }

  function closeWindow(id: string) {
    setWindows(current => current.filter(item => item.id !== id))
    if (active === id) setActive(windows.filter(item => item.id !== id).slice(-1)[0]?.id || "")
  }

  function beginPointer(event: PointerEvent<HTMLElement>, item: WindowItem, mode: "move" | "resize", edge?: string) {
    if (item.maximized || event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    setActive(item.id)
    setPointerAction({ id: item.id, mode, edge, px: event.clientX, py: event.clientY, x: item.x, y: item.y, width: item.width, height: item.height })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function movePointer(event: PointerEvent<HTMLElement>) {
    if (!pointerAction) return
    const dx = event.clientX - pointerAction.px
    const dy = event.clientY - pointerAction.py
    if (pointerAction.mode === "move") {
      patchWindow(pointerAction.id, { x: Math.max(0, Math.min(window.innerWidth - 180, pointerAction.x + dx)), y: Math.max(0, Math.min(window.innerHeight - 80, pointerAction.y + dy)) })
      return
    }
    const edge = pointerAction.edge || ""
    let { x, y, width, height } = pointerAction
    if (edge.includes("e")) width = Math.max(360, pointerAction.width + dx)
    if (edge.includes("s")) height = Math.max(240, pointerAction.height + dy)
    if (edge.includes("w")) { width = Math.max(360, pointerAction.width - dx); x = pointerAction.x + pointerAction.width - width }
    if (edge.includes("n")) { height = Math.max(240, pointerAction.height - dy); y = pointerAction.y + pointerAction.height - height }
    width = Math.min(width, window.innerWidth - x)
    height = Math.min(height, window.innerHeight - 34 - y)
    patchWindow(pointerAction.id, { x, y, width, height })
  }

  useEffect(() => { setOpenDocument(() => (entry: Entry) => openWindow(`document-${entry.id}`, entry.name, "📄")) }, [setOpenDocument])

  const dateText = new Intl.DateTimeFormat("th-TH", { dateStyle: "short" }).format(clock)
  const timeText = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit" }).format(clock)

  return <main className="w2k-desktop" onPointerMove={movePointer} onPointerUp={() => setPointerAction(null)} onPointerCancel={() => setPointerAction(null)} onClick={() => startOpen && setStartOpen(false)}>
    <div className="w2k-desktop-icons">
      <button className="w2k-icon" onDoubleClick={() => { setShortcutTarget(null); openWindow("computer", "My Computer", "🖥️") }} onClick={event => event.stopPropagation()}>
        <span className="w2k-icon-art">🖥️</span><span>My Computer</span>
      </button>
      <button className="w2k-icon" onDoubleClick={() => openWindow("recycle", "Recycle Bin", "🗑️")} onClick={event => event.stopPropagation()}>
        <span className="w2k-icon-art">🗑️</span><span>Recycle Bin</span>
      </button>
      {desktopShortcuts.map(id => {
        const entry = entries.find(item => item.id === id && !item.deleted)
        if (!entry) return null
        return <button key={id} className="w2k-icon" onClick={event => event.stopPropagation()} onDoubleClick={() => { setShortcutTarget(id); openWindow("computer", "My Computer", "🖥️") }}>
          <span className="w2k-icon-art">{entry.kind === "folder" ? "📁" : "🔗"}</span><span>{entry.name} - Shortcut</span>
        </button>
      })}
    </div>

    {windows.filter(item => !item.minimized).map(item => <section key={item.id} className={`w2k-window ${active === item.id ? "is-active" : ""} ${item.maximized ? "is-maximized" : ""}`} style={item.maximized ? undefined : { left: item.x, top: item.y, width: item.width, height: item.height, zIndex: item.id === active ? 50 : 10 + windows.findIndex(w => w.id === item.id) }} onPointerDown={() => setActive(item.id)} onClick={event => event.stopPropagation()}>
      <header className="w2k-titlebar" onPointerDown={event => beginPointer(event, item, "move")} onDoubleClick={() => patchWindow(item.id, { maximized: !item.maximized })}>
        <span className="w2k-title-icon">{item.icon}</span><strong>{item.title}</strong>
        <div className="w2k-window-controls">
          <button aria-label="Minimize" onPointerDown={event => event.stopPropagation()} onClick={() => patchWindow(item.id, { minimized: true })}>_</button>
          <button aria-label={item.maximized ? "Restore" : "Maximize"} onPointerDown={event => event.stopPropagation()} onClick={() => patchWindow(item.id, { maximized: !item.maximized })}>{item.maximized ? "❐" : "□"}</button>
          <button aria-label="Close" onPointerDown={event => event.stopPropagation()} onClick={() => closeWindow(item.id)}>×</button>
        </div>
      </header>
      <div className="w2k-menubar"><span>File</span><span>Edit</span><span>View</span><span>Favorites</span><span>Tools</span><span>Help</span></div>
      <div className="w2k-window-content">
        {item.id.startsWith("document-") ? <DocumentViewer entry={entries.find(entry => entry.id === item.id.slice("document-".length)) || null} /> : item.id === "about" ? <div className="w2k-empty-bin"><span>🪟</span><b>Microsoft Windows 2000</b><p>Windows 2000 Web Desktop</p><small>Browser-based desktop environment</small></div>
          : <WindowsExplorer key={item.id === "computer" ? `computer-${shortcutTarget || "root"}` : item.id} initialLocation={item.id === "recycle" ? "recycle" : "computer"} initialEntryId={item.id === "computer" ? shortcutTarget : null} />}
      </div>
      <footer className="w2k-statusbar">{item.id === "about" ? " " : "Windows Explorer"}</footer>
      {!item.maximized && ["n","s","e","w","ne","nw","se","sw"].map(edge => <div key={edge} className={`w2k-resize-handle handle-${edge}`} onPointerDown={event => beginPointer(event, item, "resize", edge)} />)}
    </section>)}
    {startOpen && <div className="w2k-start-menu" onClick={event => event.stopPropagation()}>
      <div className="w2k-start-banner"><b>Windows</b><span>2000</span></div>
      <div className="w2k-start-items">
        <button onClick={() => { setShortcutTarget(null); openWindow("computer", "My Computer", "🖥️") }}>🖥️ <span><b>My Computer</b><small>Browse your computer</small></span></button>
        <button onClick={() => openWindow("recycle", "Recycle Bin", "🗑️")}>🗑️ <span><b>Recycle Bin</b><small>Deleted items</small></span></button>
        <hr />
        <button onClick={() => openWindow("about", "About Windows", "ℹ️")}>ℹ️ <span><b>About Windows</b><small>Windows 2000 Web Desktop</small></span></button>
        <hr />
      </div>
    </div>}

    <footer className="w2k-taskbar" onClick={event => event.stopPropagation()}>
      <button className={`w2k-start-button ${startOpen ? "pressed" : ""}`} onClick={() => setStartOpen(value => !value)}><span>🪟</span><b>Start</b></button>
      <div className="w2k-taskbar-divider" />
      <div className="w2k-task-buttons">{windows.map(item => <button key={item.id} className={active === item.id && !item.minimized ? "selected" : ""} onClick={() => { if (active === item.id && !item.minimized) patchWindow(item.id, { minimized: true }); else { patchWindow(item.id, { minimized: false }); setActive(item.id) } }}>{item.icon} {item.title}</button>)}</div>
      <div className="w2k-tray"><span className="w2k-tray-status">🔊</span><span>{timeText}<small>{dateText}</small></span></div>
    </footer>
  </main>
}

export default function Win2000Desktop() {
  return <WindowsExplorerProvider><Win2000DesktopShell /></WindowsExplorerProvider>
}
