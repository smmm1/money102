import { useEffect, useRef, useState, type PointerEvent } from "react"
import WindowsExplorer, { WindowsExplorerProvider, useWindowsExplorerStore, type Entry } from "./WindowsExplorer"
import DocumentViewer from "./DocumentViewer"
import "./win2000.css"
import "./win7.css"

type Win = { id: string; title: string; icon: string; minimized: boolean; maximized: boolean; x: number; y: number; width: number; height: number }
const apps = [
  { id: "computer", title: "Computer", icon: "🖥️", group: "System" },
  { id: "documents", title: "Documents", icon: "📁", group: "System" },
  { id: "control", title: "Control Panel", icon: "⚙️", group: "System" },
  { id: "notepad", title: "Notepad", icon: "📝", group: "Accessories" },
  { id: "calculator", title: "Calculator", icon: "🧮", group: "Accessories" },
  { id: "paint", title: "Paint", icon: "🎨", group: "Accessories" },
  { id: "sticky", title: "Sticky Notes", icon: "🗒️", group: "Accessories" },
  { id: "recycle", title: "Recycle Bin", icon: "🗑️", group: "System" },
]
function Windows7Shell() {
  const { entries, desktopShortcuts, setOpenDocument } = useWindowsExplorerStore()
  const [windows, setWindows] = useState<Win[]>([])
  const [active, setActive] = useState("")
  const [startOpen, setStartOpen] = useState(false)
  const [startQuery, setStartQuery] = useState("")
  const [clock, setClock] = useState(new Date())
  const [showDesktop, setShowDesktop] = useState(false)
  const [drag, setDrag] = useState<{ id: string; px: number; py: number; x: number; y: number } | null>(null)
  const [notes, setNotes] = useState("Type your note here...")
  const [notepad, setNotepad] = useState("")
  const [calc, setCalc] = useState("0")
  const [paintColor, setPaintColor] = useState("#1d4ed8")
  const [paintDrawing, setPaintDrawing] = useState(false)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  function openApp(id: string) {
    const app = apps.find(item => item.id === id) || { id, title: id, icon: "📄" }
    setWindows(current => {
      const old = current.find(item => item.id === id)
      if (old) return current.map(item => item.id === id ? { ...item, minimized: false } : item)
      const offset = current.length * 26
      return [...current, { id, title: app.title, icon: app.icon, minimized: false, maximized: false, x: 105 + offset, y: 54 + offset, width: 820, height: 560 }]
    })
    setActive(id)
    setStartOpen(false)
    setStartQuery("")
    setShowDesktop(false)
  }
  function patch(id: string, values: Partial<Win>) { setWindows(current => current.map(item => item.id === id ? { ...item, ...values } : item)) }
  function close(id: string) { setWindows(current => current.filter(item => item.id !== id)); if (active === id) setActive(windows.filter(item => item.id !== id).slice(-1)[0]?.id || "") }
  function beginMove(event: PointerEvent<HTMLElement>, item: Win) {
    if (item.maximized || event.button !== 0) return
    event.preventDefault()
    setActive(item.id)
    setDrag({ id: item.id, px: event.clientX, py: event.clientY, x: item.x, y: item.y })
    event.currentTarget.setPointerCapture(event.pointerId)
  }
  function move(event: PointerEvent<HTMLElement>) {
    if (!drag) return
    patch(drag.id, { x: Math.max(-40, Math.min(window.innerWidth - 160, drag.x + event.clientX - drag.px)), y: Math.max(0, Math.min(window.innerHeight - 90, drag.y + event.clientY - drag.py)) })
  }
  function finishMove(event: PointerEvent<HTMLElement>) {
    if (!drag) return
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
  useEffect(() => { setOpenDocument(() => (entry: Entry) => openApp("document-" + entry.id)) }, [setOpenDocument])
  useEffect(() => {
    function handleShellKeys(event: KeyboardEvent) {
      if (event.key === "Escape" && startOpen) { setStartOpen(false); return }
      if (event.altKey && event.key === "F4" && active) { event.preventDefault(); close(active); return }
      if (event.ctrlKey && event.altKey && event.key === "Tab" && windows.length > 1) {
        event.preventDefault()
        const visible = windows.filter(item => !item.minimized)
        const index = visible.findIndex(item => item.id === active)
        const next = visible[(index + 1) % visible.length]
        if (next) { setActive(next.id); patch(next.id, { minimized: false }); setShowDesktop(false) }
      }
    }
    window.addEventListener("keydown", handleShellKeys)
    return () => window.removeEventListener("keydown", handleShellKeys)
  }, [active, startOpen, windows])

  const dateText = new Intl.DateTimeFormat("th-TH", { dateStyle: "medium" }).format(clock)
  const timeText = new Intl.DateTimeFormat("th-TH", { hour: "2-digit", minute: "2-digit" }).format(clock)
  const filteredApps = apps.filter(app => (app.title + " " + app.group).toLowerCase().includes(startQuery.toLowerCase()))

  return <main className="win7-desktop" onPointerMove={move} onPointerUp={finishMove} onPointerCancel={() => setDrag(null)} onClick={() => startOpen && setStartOpen(false)}>
    <div className="win7-wallpaper-glow" />
    <div className="win7-desktop-icons">
      <button onDoubleClick={e => { e.stopPropagation(); openApp("computer") }}><span>🖥️</span>Computer</button>
      <button onDoubleClick={e => { e.stopPropagation(); openApp("documents") }}><span>📁</span>Documents</button>
      <button onDoubleClick={e => { e.stopPropagation(); openApp("recycle") }}><span>🗑️</span>Recycle Bin</button>
      {desktopShortcuts.map(id => { const entry = entries.find(item => item.id === id && !item.deleted); return entry ? <button key={id} onClick={e => e.stopPropagation()} onDoubleClick={() => openApp("computer")}><span>{entry.kind === "folder" ? "📁" : "📄"}</span>{entry.name}</button> : null })}
    </div>

    {windows.filter(item => !item.minimized && !showDesktop).map(item => <section key={item.id} className={`win7-window ${active === item.id ? "active" : ""} ${item.maximized ? "maximized" : ""}`} style={item.maximized ? undefined : { left: item.x, top: item.y, width: item.width, height: item.height, zIndex: active === item.id ? 60 : 20 + windows.findIndex(w => w.id === item.id) }} onPointerDown={() => setActive(item.id)} onClick={e => e.stopPropagation()}>
      <header className="win7-titlebar" onPointerDown={e => beginMove(e, item)} onDoubleClick={() => patch(item.id, { maximized: !item.maximized })}>
        <span className="win7-title-icon">{item.icon}</span><strong>{item.title}</strong>
        <div className="win7-controls">
          <button aria-label="Minimize" onPointerDown={e => e.stopPropagation()} onClick={() => patch(item.id, { minimized: true })}>—</button>
          <button aria-label={item.maximized ? "Restore" : "Maximize"} onPointerDown={e => e.stopPropagation()} onClick={() => patch(item.id, { maximized: !item.maximized })}>{item.maximized ? "❐" : "□"}</button>
          <button className="close" aria-label="Close" onPointerDown={e => e.stopPropagation()} onClick={() => close(item.id)}>×</button>
        </div>
      </header>
      <div className="win7-window-body">
        {item.id === "computer" || item.id === "documents" || item.id === "recycle"
          ? <WindowsExplorer key={item.id} initialLocation={item.id === "recycle" ? "recycle" : "computer"} />
          : item.id.startsWith("document-")
            ? <DocumentViewer entry={entries.find(entry => entry.id === item.id.slice(9)) || null} />
            : item.id === "control"
              ? <div className="win7-control"><h2>Adjust your computer's settings</h2><div className="win7-control-grid">{[["System and Security","🛡️","Review your computer status"],["Network and Internet","🌐","View network status and tasks"],["Hardware and Sound","🔊","Devices, printers and sound"],["Programs","📦","Manage installed programs"],["User Accounts","👤","Manage your account"],["Appearance and Personalization","🖼️","Change theme and desktop background"],["Clock and Region","🕒","Date, time and language"],["Ease of Access","♿","Accessibility settings"]].map(([title,icon,desc]) => <button key={title} onClick={() => { if (title.startsWith("Appearance")) setStartQuery("Personalization") }}><span>{icon}</span><div><b>{title}</b><small>{desc}</small></div></button>)}</div><p className="win7-muted">Some settings are simulated in this browser environment.</p></div>
              : item.id === "notepad"
                ? <div className="win7-editor"><div className="win7-app-menu">File　 Edit　 Format　 View　 Help</div><textarea value={notepad} onChange={e => setNotepad(e.target.value)} placeholder="Start typing..." /></div>
                : item.id === "calculator"
                  ? <div className="win7-calculator"><div className="calc-display">{calc}</div><div className="calc-keys">{["％","CE","C","⌫","7","8","9","÷","4","5","6","×","1","2","3","−","±","0",".","+","="].map(key => <button key={key} onClick={() => setCalc(value => key === "C" || key === "CE" ? "0" : key === "=" ? (() => { try { return String(Function("return (" + value.split("×").join("*").split("÷").join("/") + ")")()) } catch { return "Error" } })() : value === "0" || value === "Error" ? key : value + key)}>{key}</button>)}</div></div>
                  : item.id === "sticky"
                    ? <div className="win7-sticky"><textarea value={notes} onChange={e => setNotes(e.target.value)} /></div>
                    : item.id === "paint"
                      ? <div className="win7-paint"><div className="win7-app-menu">File　 Edit　 View　 Image　 Colors　 Help <span>{["#1d4ed8","#dc2626","#16a34a","#111827","#f59e0b"].map(color => <button key={color} style={{ background: color }} onClick={() => setPaintColor(color)} aria-label={color} />)}<button onClick={() => { const ctx = canvasRef.current?.getContext("2d"); ctx?.clearRect(0,0,canvasRef.current?.width || 0,canvasRef.current?.height || 0) }}>Clear</button></span></div><canvas ref={canvasRef} width={900} height={520} onPointerDown={e => { setPaintDrawing(true); const ctx = canvasRef.current?.getContext("2d"); if (ctx) { const r = e.currentTarget.getBoundingClientRect(); ctx.beginPath(); ctx.moveTo((e.clientX-r.left)*900/r.width,(e.clientY-r.top)*520/r.height) } }} onPointerMove={draw} onPointerUp={() => setPaintDrawing(false)} /></div>
                      : <div className="win7-about"><span>🪟</span><h2>Windows 7</h2><p>Web Desktop Experience</p><small>Browser-based recreation</small></div>}
      </div>
    </section>)}

    {startOpen && <div className="win7-start" onClick={e => e.stopPropagation()}>
      <div className="win7-start-user"><div className="win7-user-avatar">👤</div><b>Guest</b></div>
      <div className="win7-start-columns"><div className="win7-start-programs">{filteredApps.map(app => <button key={app.id} onClick={() => openApp(app.id)}><span>{app.icon}</span><div><b>{app.title}</b><small>{app.group}</small></div></button>)}{filteredApps.length === 0 && <p>No programs found</p>}<button className="all-programs" onClick={() => setStartQuery("")}>All Programs　›</button></div><div className="win7-start-links">{["Documents","Pictures","Music","Computer","Control Panel","Devices and Printers","Default Programs","Help and Support"].map((name,i) => <button key={name} onClick={() => openApp(name === "Control Panel" ? "control" : name === "Computer" ? "computer" : "documents")}>{["📁","🖼️","🎵","🖥️","⚙️","🖨️","📦","❔"][i]}　{name}</button>)}<button className="shutdown" onClick={() => setStartOpen(false)}>⏻　Shut down</button></div></div>
      <div className="win7-start-search"><span>🔍</span><input ref={searchRef} value={startQuery} onChange={e => setStartQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter" && filteredApps[0]) openApp(filteredApps[0].id) }} placeholder="Search programs and files" autoFocus /></div>
    </div>}

    <footer className="win7-taskbar" onClick={e => e.stopPropagation()}>
      <button className={`win7-start-orb ${startOpen ? "pressed" : ""}`} aria-label="Start" onClick={() => setStartOpen(value => !value)}><span>⊞</span></button>
      <div className="win7-pinned">{[{id:"computer",icon:"🖥️"},{id:"documents",icon:"📁"},{id:"paint",icon:"🎨"},{id:"notepad",icon:"📝"}].map(app => <button key={app.id} className={active === app.id ? "selected" : ""} title={apps.find(a => a.id === app.id)?.title} onClick={() => openApp(app.id)}>{app.icon}</button>)}</div>
      <div className="win7-task-buttons">{windows.map(item => <button key={item.id} title={item.title} className={active === item.id && !item.minimized ? "selected" : ""} onClick={() => { if (active === item.id && !item.minimized) patch(item.id, { minimized: true }); else { patch(item.id, { minimized: false }); setActive(item.id); setShowDesktop(false) } }}>{item.icon}<span>{item.title}</span></button>)}</div>
      <div className="win7-tray"><span>▲</span><span>🔊</span><span>🌐</span><div>{timeText}<small>{dateText}</small></div></div>
      <button className="win7-show-desktop" title="Show desktop" onClick={() => setShowDesktop(value => !value)} />
    </footer>
  </main>
}
export default function Windows7Desktop() { return <WindowsExplorerProvider><Windows7Shell /></WindowsExplorerProvider> }
