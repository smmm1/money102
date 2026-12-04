import { useEffect, useState, type PointerEvent, type ReactNode } from "react"
import "./win2000.css"

type WindowItem = { id: string; title: string; icon: string; minimized: boolean; maximized: boolean; x: number; y: number }

export default function Win2000Desktop({ email, onSignOut, nexusContent }: { email: string; onSignOut: () => void; nexusContent: ReactNode }) {
  const [windows, setWindows] = useState<WindowItem[]>([])
  const [active, setActive] = useState("")
  const [startOpen, setStartOpen] = useState(false)
  const [clock, setClock] = useState(new Date())
  const [drag, setDrag] = useState<{ id: string; px: number; py: number; x: number; y: number } | null>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  function openWindow(id: string, title: string, icon: string) {
    setWindows(current => {
      const existing = current.find(item => item.id === id)
      if (existing) return current.map(item => item.id === id ? { ...item, minimized: false } : item)
      return [...current, { id, title, icon, minimized: false, maximized: id === "nexus", x: 110 + current.length * 28, y: 65 + current.length * 24 }]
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

  function beginDrag(event: PointerEvent<HTMLElement>, item: WindowItem) {
    if (item.maximized || event.button !== 0) return
    setActive(item.id)
    setDrag({ id: item.id, px: event.clientX, py: event.clientY, x: item.x, y: item.y })
    event.currentTarget.setPointerCapture(event.pointerId)
  }

  function moveDrag(event: PointerEvent<HTMLElement>) {
    if (!drag) return
    patchWindow(drag.id, { x: Math.max(0, drag.x + event.clientX - drag.px), y: Math.max(0, drag.y + event.clientY - drag.py) })
  }

  const dateText = new Intl.DateTimeFormat("th-TH", { dateStyle: "short" }).format(clock)
  const timeText = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit" }).format(clock)

  return <main className="w2k-desktop" onPointerMove={moveDrag} onPointerUp={() => setDrag(null)} onPointerCancel={() => setDrag(null)} onClick={() => startOpen && setStartOpen(false)}>
    <div className="w2k-desktop-icons">
      <button className="w2k-icon" onDoubleClick={() => openWindow("computer", "My Computer", "🖥️")} onClick={event => event.stopPropagation()}>
        <span className="w2k-icon-art">🖥️</span><span>My Computer</span>
      </button>
      <button className="w2k-icon" onDoubleClick={() => openWindow("nexus", "NEXUS", "🌐")} onClick={event => event.stopPropagation()}>
        <span className="w2k-icon-art">🌐</span><span>NEXUS</span>
      </button>
      <button className="w2k-icon" onDoubleClick={() => openWindow("recycle", "Recycle Bin", "🗑️")} onClick={event => event.stopPropagation()}>
        <span className="w2k-icon-art">🗑️</span><span>Recycle Bin</span>
      </button>
    </div>

    {windows.filter(item => !item.minimized).map(item => <section key={item.id} className={`w2k-window ${active === item.id ? "is-active" : ""} ${item.maximized ? "is-maximized" : ""}`} style={item.maximized ? undefined : { left: item.x, top: item.y, zIndex: item.id === active ? 50 : 10 + windows.findIndex(w => w.id === item.id) }} onPointerDown={() => setActive(item.id)} onClick={event => event.stopPropagation()}>
      <header className="w2k-titlebar" onPointerDown={event => beginDrag(event, item)}>
        <span className="w2k-title-icon">{item.icon}</span><strong>{item.title}</strong>
        <div className="w2k-window-controls">
          <button aria-label="Minimize" onPointerDown={event => event.stopPropagation()} onClick={() => patchWindow(item.id, { minimized: true })}>_</button>
          <button aria-label={item.maximized ? "Restore" : "Maximize"} onPointerDown={event => event.stopPropagation()} onClick={() => patchWindow(item.id, { maximized: !item.maximized })}>{item.maximized ? "❐" : "□"}</button>
          <button aria-label="Close" onPointerDown={event => event.stopPropagation()} onClick={() => closeWindow(item.id)}>×</button>
        </div>
      </header>
      <div className="w2k-menubar"><span>File</span><span>Edit</span><span>View</span><span>Favorites</span><span>Tools</span><span>Help</span></div>
      <div className="w2k-window-content">
        {item.id === "nexus" ? <div className="w2k-nexus-content">{nexusContent}</div> : item.id === "about" ? <div className="w2k-empty-bin"><span>🪟</span><b>Microsoft Windows 2000</b><p>Windows 2000 Web Desktop</p><small>Browser-based desktop environment</small></div> : item.id === "computer" ? <>
          <div className="w2k-addressbar"><b>Address</b><span>My Computer</span></div>
          <h3>Files Stored on This Computer</h3>
          <div className="w2k-drive-grid">
            <div><span>💾</span><b>Personal Documents (D:)</b><small>Document storage — coming in Phase 4</small></div>
            <div><span>📁</span><b>My Documents</b><small>Your personal files</small></div>
          </div>
          <h3>System Tasks</h3><p className="w2k-muted">The desktop shell is ready. File browsing and server-backed storage will be added in the next phases.</p>
        </> : <><div className="w2k-addressbar"><b>Address</b><span>Recycle Bin</span></div><div className="w2k-empty-bin"><span>🗑️</span><p>The Recycle Bin is empty.</p><small>Deleted files will appear here when file management is implemented.</small></div></>}
      </div>
      <footer className="w2k-statusbar">{item.id === "computer" ? "2 objects" : item.id === "about" ? " " : item.id === "nexus" ? "NEXUS" : "0 objects"}</footer>
    </section>)}

    {startOpen && <div className="w2k-start-menu" onClick={event => event.stopPropagation()}>
      <div className="w2k-start-banner"><b>Windows</b><span>2000</span></div>
      <div className="w2k-start-items">
        <button onClick={() => openWindow("computer", "My Computer", "🖥️")}>🖥️ <span><b>My Computer</b><small>Browse your computer</small></span></button>
        <button onClick={() => openWindow("nexus", "NEXUS", "🌐")}>🌐 <span><b>NEXUS</b><small>Open your application</small></span></button>
        <button onClick={() => openWindow("recycle", "Recycle Bin", "🗑️")}>🗑️ <span><b>Recycle Bin</b><small>Deleted items</small></span></button>
        <hr />
        <button onClick={() => openWindow("about", "About Windows", "ℹ️")}>ℹ️ <span><b>About Windows</b><small>Windows 2000 Web Desktop</small></span></button>
        <hr />
        <button onClick={onSignOut}>🔑 <span><b>Log Off…</b><small>{email}</small></span></button>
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
