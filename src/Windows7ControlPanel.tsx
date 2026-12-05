import { useEffect, useState } from "react"

export type Win7Appearance = {
  theme: "aero" | "classic" | "midnight" | "rose" | "forest"
  wallpaper: "default" | "aurora" | "solid" | "custom"
  customWallpaper?: string
  accent: "blue" | "teal" | "silver"
  glass: number
}

const defaults: Win7Appearance = { theme: "aero", wallpaper: "default", accent: "blue", glass: 24 }
const themes: Array<{ id: Win7Appearance["theme"]; title: string; description: string; color: string }> = [
  { id: "aero", title: "Windows Aero", description: "Sky blue glass", color: "linear-gradient(135deg,#5ab4e5,#163e78)" },
  { id: "classic", title: "Classic", description: "Silver and blue", color: "linear-gradient(135deg,#f0f0f0 50%,#143f91 50%)" },
  { id: "midnight", title: "Midnight", description: "Dark graphite", color: "linear-gradient(135deg,#293746,#080e18)" },
  { id: "rose", title: "Rose", description: "Warm pink", color: "linear-gradient(135deg,#ffd6e5,#9b4773)" },
  { id: "forest", title: "Forest", description: "Calm green", color: "linear-gradient(135deg,#c3e9c7,#28654e)" },
]
type Page = "home" | "appearance" | "background" | "windowColor" | "display" | "system" | "network" | "programs" | "accounts" | "clock" | "access"

const categories: Array<{ id: Page; title: string; description: string; icon: string; links: Array<{ label: string; page: Page }> }> = [
  { id: "system", title: "System and Security", description: "Review your computer status and security", icon: "🛡️", links: [{ label: "View system information", page: "system" }] },
  { id: "network", title: "Network and Internet", description: "View network status and connect to networks", icon: "🌐", links: [{ label: "Network and Sharing Center", page: "network" }] },
  { id: "display", title: "Hardware and Sound", description: "Devices, printers, display and sound", icon: "🔊", links: [{ label: "Adjust screen display", page: "display" }] },
  { id: "programs", title: "Programs", description: "Manage programs in this web desktop", icon: "📦", links: [{ label: "Default programs", page: "programs" }] },
  { id: "accounts", title: "User Accounts", description: "Account information for this desktop session", icon: "👤", links: [{ label: "Manage your account", page: "accounts" }] },
  { id: "appearance", title: "Appearance and Personalization", description: "Change the theme, desktop background and window appearance", icon: "🖼️", links: [{ label: "Change the theme", page: "appearance" }, { label: "Change desktop background", page: "background" }, { label: "Change window glass color", page: "windowColor" }] },
  { id: "clock", title: "Clock and Region", description: "Date, time and regional format", icon: "🕒", links: [{ label: "Date and time", page: "clock" }] },
  { id: "access", title: "Ease of Access", description: "Accessibility options", icon: "♿", links: [{ label: "Optimize visual display", page: "access" }] },
]

const wallpapers: Array<{ id: Win7Appearance["wallpaper"]; title: string; style: React.CSSProperties }> = [
  { id: "default", title: "Windows 7", style: { backgroundImage: "url(/wallpapers/windows-7-aero.jpg)", backgroundSize: "cover", backgroundPosition: "center" } },
  { id: "aurora", title: "Blue Aurora", style: { backgroundImage: "radial-gradient(ellipse at 50% 50%, #c5f2fa 0%, #56b7df 30%, #17669f 68%, #092d59 100%)" } },
  { id: "solid", title: "Classic Blue", style: { backgroundImage: "linear-gradient(135deg,#174c7a,#287eaf 52%,#0b315f)" } },
]

export default function Windows7ControlPanel({ appearance, onAppearanceChange, initialPage = "home" }: { appearance: Win7Appearance; onAppearanceChange: (next: Win7Appearance) => void; initialPage?: "home" | "appearance" | "display" | "system" }) {
  const [page, setPage] = useState<Page>(initialPage)
  const [query, setQuery] = useState("")
  const [displayScale, setDisplayScale] = useState("100%")
  const [viewportSize, setViewportSize] = useState(() => ({ width: window.innerWidth, height: window.innerHeight }))
  useEffect(() => {
    const updateViewport = () => setViewportSize({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener("resize", updateViewport)
    return () => window.removeEventListener("resize", updateViewport)
  }, [])
  const [brightness, setBrightness] = useState(() => Number(localStorage.getItem("money102-win7-brightness") || 100))
  const [nightLight, setNightLight] = useState(() => localStorage.getItem("money102-win7-night-light") === "true")
  const [notifications, setNotifications] = useState(() => localStorage.getItem("money102-win7-notifications") !== "false")
  const update = (patch: Partial<Win7Appearance>) => onAppearanceChange({ ...appearance, ...patch })
  const visibleCategories = categories.filter(item => !query || (item.title + " " + item.description + " " + item.links.map(link => link.label).join(" ")).toLowerCase().includes(query.toLowerCase()))
  const title = page === "home" ? "Adjust your computer's settings" : ({
    appearance: "Personalization", background: "Desktop Background", windowColor: "Window Color and Appearance",
    display: "Display", system: "System", network: "Network and Sharing Center", programs: "Default Programs",
    accounts: "User Accounts", clock: "Date and Time", access: "Ease of Access Center",
  } as Record<Page, string>)[page]

  return <div className="win7-control-panel">
    <div className="win7-control-toolbar">
      <button onClick={() => setPage("home")} disabled={page === "home"}>‹ Control Panel Home</button>
      <span>›</span><b>{page === "home" ? "Control Panel" : title}</b>
      <label className="win7-control-search">⌕ <input value={query} onChange={event => { setQuery(event.target.value); setPage("home") }} placeholder="Search Control Panel" /></label>
    </div>
    <div className="win7-control-content">
      {page === "home" && <>
        <h2>{title}</h2>
        <div className="win7-control-grid">
          {visibleCategories.map(item => <section className="win7-control-category" key={item.id}>
            <button className="win7-control-category-main" onClick={() => setPage(item.id)}><span>{item.icon}</span><div><b>{item.title}</b><small>{item.description}</small></div></button>
            {item.links.map(link => <button className="win7-control-link" key={link.label} onClick={() => setPage(link.page)}>{link.label}</button>)}
          </section>)}
          {visibleCategories.length === 0 && <p>No matching settings were found.</p>}
        </div>
        <p className="win7-control-footnote">Some Windows settings are represented by browser-based controls in this desktop.</p>
      </>}
      {page === "appearance" && <div className="win7-settings-page">
        <h2>Personalize the appearance and sounds on your computer</h2>
        <p>Choose a theme for windows, menus, the taskbar, Explorer and Control Panel.</p>
        <div className="win7-theme-preview"><div className={`win7-theme-preview-screen theme-preview-${appearance.theme}`} style={appearance.wallpaper === "custom" && appearance.customWallpaper ? { backgroundImage: `url(${appearance.customWallpaper})`, backgroundSize: "cover", backgroundPosition: "center" } : wallpapers.find(item => item.id === appearance.wallpaper)?.style}><div className="win7-theme-preview-window">Windows 7</div><div className="win7-theme-preview-taskbar" /></div><div><b>Current theme</b><small>{themes.find(item => item.id === appearance.theme)?.title || "Windows Aero"}</small></div></div>
        <h3>System themes</h3><div className="win7-system-theme-choices">{themes.map(item => <button key={item.id} className={appearance.theme === item.id ? "selected" : ""} aria-pressed={appearance.theme === item.id} onClick={() => update({ theme: item.id })}><span style={{ background: item.color }} /><b>{item.title}</b><small>{item.description}</small></button>)}</div>
        <div className="win7-settings-actions"><button onClick={() => setPage("background")}>Desktop Background</button><button onClick={() => setPage("windowColor")}>Window Color</button><button onClick={() => setPage("display")}>Display Settings</button></div>
        <h3>Installed themes</h3><div className="win7-theme-choices">{wallpapers.map(item => <button key={item.id} className={appearance.wallpaper === item.id ? "selected" : ""} onClick={() => update({ wallpaper: item.id })}><span style={item.style} /><b>{item.title}</b></button>)}</div>
      </div>}
      {page === "background" && <div className="win7-settings-page">
        <h2>Choose your desktop background</h2><p>Select a wallpaper. Your choice is saved automatically on this browser.</p>
        <div className="win7-wallpaper-choices">{wallpapers.map(item => <button key={item.id} className={appearance.wallpaper === item.id ? "selected" : ""} onClick={() => update({ wallpaper: item.id })}><span style={item.style} /><b>{item.title}</b>{appearance.wallpaper === item.id && <small>Current background</small>}</button>)}
          {appearance.wallpaper === "custom" && appearance.customWallpaper && <button className="selected" onClick={() => update({ wallpaper: "custom" })}><span style={{backgroundImage:`url(${appearance.customWallpaper})`,backgroundSize:"cover",backgroundPosition:"center"}}/><b>Custom picture</b><small>Current background</small></button>}
        </div>
        <label className="win7-wallpaper-browse">Browse pictures… <input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp" onChange={event => {
          const file = event.target.files?.[0]
          if (!file) return
          if (file.size > 1500 * 1024) { window.alert("Please choose an image smaller than 1.5 MB so the wallpaper can be saved in this browser."); event.target.value = ""; return }
          const reader = new FileReader()
          reader.onload = () => { if (typeof reader.result === "string") update({ wallpaper: "custom", customWallpaper: reader.result }) }
          reader.onerror = () => window.alert("This picture could not be read.")
          reader.readAsDataURL(file)
          event.target.value = ""
        }} /></label>
        <div className="win7-settings-actions"><button onClick={() => setPage("appearance")}>Back to Personalization</button></div>
      </div>}
      {page === "windowColor" && <div className="win7-settings-page">
        <h2>Change the color of your window borders, Start menu and taskbar</h2><p>Changes apply immediately to the desktop shell.</p>
        <div className="win7-accent-choices">
          {([{id:"blue",label:"Sky",color:"#4b9bc3"},{id:"teal",label:"Teal",color:"#319b9b"},{id:"silver",label:"Silver",color:"#8498a7"}] as const).map(item => <button key={item.id} className={appearance.accent === item.id ? "selected" : ""} onClick={() => update({accent:item.id})}><span style={{background:item.color}}/><b>{item.label}</b></button>)}
        </div>
        <label className="win7-setting-row"><span>Enable transparency</span><input type="range" min="8" max="36" value={appearance.glass} onChange={event => update({glass:Number(event.target.value)})}/><b>{appearance.glass}px</b></label>
        <div className="win7-settings-actions"><button onClick={() => setPage("appearance")}>Back to Personalization</button><button onClick={() => update(defaults)}>Restore default appearance</button></div>
      </div>}
      {page === "display" && <div className="win7-settings-page">
        <h2>Make it easier to read what's on your screen</h2><p>These options affect the presentation of this browser desktop only.</p>
        <div className="win7-display-resolution"><span>Screen resolution</span><b>{viewportSize.width} × {viewportSize.height}</b><small>Current browser viewport · managed by your device and browser</small></div>
        <label className="win7-setting-row"><span>Display scale</span><select value={displayScale} onChange={event => setDisplayScale(event.target.value)}><option>100%</option><option>110%</option><option>125%</option><option>150%</option></select></label>
        <label className="win7-setting-row"><span>Brightness simulation</span><input type="range" min="70" max="120" value={brightness} onChange={event => { const value=Number(event.target.value);setBrightness(value);localStorage.setItem("money102-win7-brightness",String(value)) }}/><b>{brightness}%</b></label>
        <label className="win7-setting-row"><span>Night light simulation</span><input type="checkbox" checked={nightLight} onChange={event => {setNightLight(event.target.checked);localStorage.setItem("money102-win7-night-light",String(event.target.checked))}}/></label>
        <p className="win7-control-footnote">The browser cannot change your physical monitor resolution. The value above reports the current desktop viewport. Display scale: {displayScale}. Brightness and night light are visual simulations and do not change your device settings.</p>
      </div>}
      {page === "system" && <div className="win7-settings-page"><h2>View basic information about your computer</h2><dl className="win7-system-info"><dt>Operating system</dt><dd>Windows 7 Web Desktop</dd><dt>System type</dt><dd>Browser-based virtual desktop</dd><dt>Processor</dt><dd>Provided by the host device</dd><dt>Memory</dt><dd>Managed by the browser</dd><dt>Browser</dt><dd>{navigator.userAgent}</dd></dl><p className="win7-control-footnote">This page describes the simulated desktop, not the physical device or its operating system.</p></div>}
      {page === "network" && <div className="win7-settings-page"><h2>View your network status</h2><div className="win7-network-status"><span>🌐</span><div><b>Browser connection</b><small>{navigator.onLine ? "Connected" : "Offline"}</small></div></div><p>Your browser's network connection is controlled by your device and cannot be switched from this page.</p><button onClick={() => window.location.reload()}>Refresh this page</button></div>}
      {page === "programs" && <div className="win7-settings-page"><h2>Default programs</h2><p>Choose how this desktop opens its built-in file types.</p><div className="win7-program-list">{["Text documents — Notepad","Images — Windows Photo Viewer","Folders — Windows Explorer","PDF files — Document Viewer"].map(item => <div key={item}>{item}<span>Built-in</span></div>)}</div></div>}
      {page === "accounts" && <div className="win7-settings-page"><h2>Manage your account</h2><div className="win7-network-status"><span>👤</span><div><b>Guest</b><small>Local desktop profile</small></div></div><p>This is the profile name shown inside the Windows 7 simulation. It does not modify your Money102 login.</p></div>}
      {page === "clock" && <div className="win7-settings-page"><h2>Set the date and time</h2><p>The clock follows your device's local time zone.</p><div className="win7-network-status"><span>🕒</span><div><b>{new Intl.DateTimeFormat("en-US",{dateStyle:"full"}).format(new Date())}</b><small>{new Intl.DateTimeFormat("en-US",{timeStyle:"long"}).format(new Date())}</small></div></div></div>}
      {page === "access" && <div className="win7-settings-page"><h2>Optimize visual display</h2><label className="win7-setting-row"><span>Show desktop notifications</span><input type="checkbox" checked={notifications} onChange={event => {setNotifications(event.target.checked);localStorage.setItem("money102-win7-notifications",String(event.target.checked))}}/></label><p>{notifications ? "Notifications are enabled in this panel." : "Notifications are hidden in this panel."} This setting is local to this browser desktop.</p></div>}
    </div>
  </div>
}

