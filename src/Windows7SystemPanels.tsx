import { useEffect, useState } from "react"

type Panel = "hidden" | "volume" | "network" | "calendar" | null

export default function Windows7SystemPanels() {
  const [panel, setPanel] = useState<Panel>(null)
  const [clock, setClock] = useState(new Date())
  const [volume, setVolume] = useState(72)
  const [muted, setMuted] = useState(false)
  const [wifi, setWifi] = useState(true)
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const [selectedDate, setSelectedDate] = useState(() => new Date())

  useEffect(() => {
    const timer = window.setInterval(() => setClock(new Date()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    function handleClick(event: MouseEvent) {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest(".win7-system-panel")) return
      if (target.closest(".win7-tray > span:first-child")) { setPanel(value => value === "hidden" ? null : "hidden"); return }
      if (target.closest(".win7-tray > span:nth-child(2)")) { setPanel(value => value === "volume" ? null : "volume"); return }
      if (target.closest(".win7-tray > span:nth-child(3)")) { setPanel(value => value === "network" ? null : "network"); return }
      if (target.closest(".win7-tray div")) { setPanel(value => value === "calendar" ? null : "calendar"); return }
      setPanel(null)
    }
    function handleKey(event: KeyboardEvent) {
      if (event.key === "Escape") setPanel(null)
    }
    document.addEventListener("click", handleClick)
    document.addEventListener("keydown", handleKey)
    return () => {
      document.removeEventListener("click", handleClick)
      document.removeEventListener("keydown", handleKey)
    }
  }, [])

  const monthTitle = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(month)
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const offset = new Date(month.getFullYear(), month.getMonth(), 1).getDay()
  const cells: Array<number | null> = [...Array(offset).fill(null), ...Array.from({ length: daysInMonth }, (_, index) => index + 1)]
  while (cells.length % 7) cells.push(null)
  const currentTime = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(clock)
  const currentDate = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(clock)

  if (!panel) return null

  return <div className={`win7-system-panel win7-system-panel-${panel}`} onClick={event => event.stopPropagation()}>
    {panel === "hidden" && <div className="win7-hidden-icons">
      <button onClick={() => setPanel("volume")}><span>🔊</span><b>Volume</b></button>
      <button onClick={() => setPanel("network")}><span>◉</span><b>Network</b></button>
      <p>Notification area icons</p>
    </div>}
    {panel === "volume" && <div className="win7-volume-flyout">
      <header><b>Speakers</b><button aria-label="Mute" onClick={() => setMuted(value => !value)}>{muted || volume === 0 ? "🔇" : "🔊"}</button></header>
      <div className="win7-volume-control"><input aria-label="Volume" type="range" min="0" max="100" value={muted ? 0 : volume} onChange={event => { setVolume(Number(event.target.value)); setMuted(false) }} /><strong>{muted ? 0 : volume}</strong></div>
      <footer><button onClick={() => setMuted(value => !value)}>{muted ? "Unmute" : "Mute"}</button><span>Volume mixer</span></footer>
    </div>}
    {panel === "network" && <div className="win7-network-flyout">
      <header><b>Network</b><span>{wifi ? "Connected" : "Disconnected"}</span></header>
      <div className="win7-network-card"><span className="win7-network-symbol">◉</span><div><b>Wi-Fi</b><small>{wifi ? "Connected to this browser's network" : "Wi-Fi is turned off"}</small></div><button onClick={() => setWifi(value => !value)}>{wifi ? "Disconnect" : "Connect"}</button></div>
      <footer>Network and Sharing Center</footer>
    </div>}
    {panel === "calendar" && <div className="win7-calendar-flyout">
      <div className="win7-calendar-clock"><strong>{currentTime}</strong><span>{currentDate}</span></div>
      <div className="win7-calendar-heading"><button aria-label="Previous month" onClick={() => setMonth(value => new Date(value.getFullYear(), value.getMonth() - 1, 1))}>‹</button><b>{monthTitle}</b><button aria-label="Next month" onClick={() => setMonth(value => new Date(value.getFullYear(), value.getMonth() + 1, 1))}>›</button></div>
      <div className="win7-calendar-grid">
        {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map(day => <b key={day}>{day}</b>)}
        {cells.map((day, index) => <button key={index} disabled={!day} className={day && selectedDate.getFullYear() === month.getFullYear() && selectedDate.getMonth() === month.getMonth() && selectedDate.getDate() === day ? "selected" : ""} onClick={() => day && setSelectedDate(new Date(month.getFullYear(), month.getMonth(), day))}>{day || ""}</button>)}
      </div>
      <footer><button onClick={() => { const today = new Date(); setMonth(new Date(today.getFullYear(), today.getMonth(), 1)); setSelectedDate(today) }}>Today</button></footer>
    </div>}
  </div>
}
