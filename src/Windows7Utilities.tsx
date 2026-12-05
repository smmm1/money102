import { useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react"
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate"
import { getUploadedFile, storeUploadedFile, type Entry } from "./WindowsExplorer"

type RunningWindow = { id: string; title: string; minimized: boolean }
type UtilityProps = {
  appId: string
  entries: Entry[]
  setEntries: Dispatch<SetStateAction<Entry[]>>
  desktopShortcuts: string[]
  setDesktopShortcuts: Dispatch<SetStateAction<string[]>>
  windows: RunningWindow[]
  onLaunch: (id: string) => void
  onEndTask: (id: string) => void
}
type UtilityEvent = { time: string; message: string }
const EVENT_KEY = "money102-win7-system-events-v1"
const RESTORE_KEY = "money102-win7-restore-points"
const BACKUP_LIMIT = 512 * 1024 * 1024

function readEvents(): UtilityEvent[] {
  try { const value = JSON.parse(localStorage.getItem(EVENT_KEY) || "[]"); return Array.isArray(value) ? value.slice(0, 80) : [] } catch { return [] }
}
function logEvent(message: string) {
  try { localStorage.setItem(EVENT_KEY, JSON.stringify([{ time: new Date().toISOString(), message }, ...readEvents()].slice(0, 80))) } catch {}
}
function flag(key: string, fallback: boolean) { try { const value = localStorage.getItem(key); return value === null ? fallback : value === "true" } catch { return fallback } }
function downloadFile(name: string, bytes: Uint8Array, type: string) {
  const blob = new Blob([bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer], { type })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement("a")
  anchor.href = url; anchor.download = name; anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export default function Windows7Utilities({ appId, entries, setEntries, desktopShortcuts, setDesktopShortcuts, windows, onLaunch, onEndTask }: UtilityProps) {
  const [notice, setNotice] = useState("")
  const [runValue, setRunValue] = useState("")
  const [helpQuery, setHelpQuery] = useState("")
  const [command, setCommand] = useState("")
  const [commandOutput, setCommandOutput] = useState<string[]>(["Microsoft Windows [Version 6.1.7601]", "Copyright (c) Microsoft Corporation. All rights reserved.", "", "Type HELP to see supported simulator commands."])
  const [managerTab, setManagerTab] = useState<"applications" | "processes" | "performance" | "services">("applications")
  const [firewallPrivate, setFirewallPrivate] = useState(() => flag("money102-win7-firewall-private", true))
  const [firewallPublic, setFirewallPublic] = useState(() => flag("money102-win7-firewall-public", true))
  const [updatesAutomatic, setUpdatesAutomatic] = useState(() => flag("money102-win7-update-automatic", true))
  const [updatesChecked, setUpdatesChecked] = useState(() => localStorage.getItem("money102-win7-update-checked") || "")
  const [deviceState, setDeviceState] = useState<Record<string, boolean>>(() => {
    try { return JSON.parse(localStorage.getItem("money102-win7-device-state") || "{}") } catch { return {} }
  })
  const [restorePoints, setRestorePoints] = useState<Array<{ id: string; name: string; created: string; values: Record<string, string> }>>(() => {
    try { const value = JSON.parse(localStorage.getItem(RESTORE_KEY) || "[]"); return Array.isArray(value) ? value : [] } catch { return [] }
  })
  const [restoreName, setRestoreName] = useState("")
  const [restorePick, setRestorePick] = useState("")
  const backupInput = useRef<HTMLInputElement>(null)

  const diskStats = useMemo(() => {
    const files = entries.filter(entry => entry.kind === "file" && !entry.deleted)
    const used = files.reduce((sum, entry) => sum + (Number.isFinite(entry.size) ? entry.size : 0), 0)
    return { files: files.length, folders: entries.filter(entry => entry.kind === "folder" && !entry.deleted).length, used, free: Math.max(0, 128 * 1024 * 1024 * 1024 - used) }
  }, [entries])

  function launchRun() {
    const raw = runValue.trim().toLocaleLowerCase()
    const commandName = raw.replace(/^"|"$/g, "").split(/[\\/\s]/).pop()?.replace(/\.exe$/, "") || ""
    const aliases: Record<string, string> = { explorer: "computer", control: "control", calc: "calculator", mspaint: "paint", notepad: "notepad", taskmgr: "taskmgr", cmd: "cmd", wordpad: "wordpad", snippingtool: "snipping", winver: "system", msinfo32: "system", help: "help", wuapp: "update", firewall: "firewall", eventvwr: "event-viewer", diskmgmt: "disk-management", devmgmt: "device-manager", backup: "backup", rstrui: "system-restore" }
    const target = aliases[commandName]
    if (!target) { setNotice(`Windows cannot find “${runValue}”. Check the name and try again.`); return }
    setNotice("")
    onLaunch(target)
  }

  function executeCommand() {
    const raw = command.trim()
    if (!raw) return
    const [verb, ...rest] = raw.split(/\s+/)
    const args = rest.join(" ")
    const normalized = verb.toLowerCase()
    if (normalized === "cls" || normalized === "clear") { setCommandOutput([]); setCommand(""); return }
    let output: string[]
    if (normalized === "help") output = ["Supported commands:", "  help, ver, date, time, cls", "  dir [path], systeminfo, ipconfig, tasklist", "  echo <text>, start <app>, exit", "Commands run inside this simulated desktop only."]
    else if (normalized === "ver") output = ["Microsoft Windows [Version 6.1.7601] (simulated)"]
    else if (normalized === "date") output = [new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date())]
    else if (normalized === "time") output = [new Intl.DateTimeFormat(undefined, { timeStyle: "long" }).format(new Date())]
    else if (normalized === "dir") output = entries.filter(entry => !entry.deleted).map(entry => `${entry.kind === "folder" ? "<DIR>" : String(entry.size).padStart(10)}  ${entry.name}`).slice(0, 150).concat([`${entries.filter(entry => !entry.deleted).length} items`])
    else if (normalized === "systeminfo") output = ["Host Name: WINDOWS7-DESKTOP", "OS Name: Microsoft Windows 7 Web Desktop", "System Type: Browser simulator", `Processor Cores: ${navigator.hardwareConcurrency || "Not reported"}`, `Online: ${navigator.onLine ? "Yes" : "No"}`, "Physical device details are controlled by the browser host."]
    else if (normalized === "ipconfig") output = ["Windows IP Configuration", "", `Browser network: ${navigator.onLine ? "Connected" : "Offline"}`, "IP address details are not exposed to this web application."]
    else if (normalized === "tasklist") output = ["Image Name                    Status", "browser.exe                  Running", ...windows.map(item => `${item.id}.exe`.padEnd(30) + (item.minimized ? "Minimized" : "Running"))]
    else if (normalized === "echo") output = [args]
    else if (normalized === "start") {
      const name = args.toLowerCase().replace(/\.exe$/, "")
      const aliases: Record<string, string> = { explorer: "computer", control: "control", calc: "calculator", mspaint: "paint", notepad: "notepad", taskmgr: "taskmgr", cmd: "cmd", wordpad: "wordpad", help: "help", wuapp: "update", backup: "backup", diskmgmt: "disk-management", devmgmt: "device-manager", eventvwr: "event-viewer" }
      if (aliases[name]) { onLaunch(aliases[name]); output = [`Starting ${args}…`] }
      else output = [`The command “${args}” is not available in this simulator. Type HELP for supported commands.`]
    } else if (normalized === "exit") { output = ["Close this Command Prompt window to exit."] }
    else output = [`'${verb}' is not recognized as an internal or external command.`, "Type HELP for supported commands."]
    setCommandOutput(current => [...current, `C:\\Users\\Guest>${raw}`, ...output, ""].slice(-300))
    setCommand("")
  }

  async function exportBackup() {
    setNotice("")
    try {
      const files: Record<string, Uint8Array> = {}
      const records: Array<Record<string, unknown>> = []
      let totalBytes = 0
      for (let index = 0; index < entries.length; index++) {
        const entry = entries[index]
        const { file: _file, ...savedEntry } = entry
        const record: Record<string, unknown> = { ...savedEntry }
        if (entry.storageId) {
          const file = await getUploadedFile(entry.storageId)
          if (!file) throw new Error(`The stored data for “${entry.name}” is missing. The backup was not created.`)
          totalBytes += file.size
          if (totalBytes > BACKUP_LIMIT) throw new Error("This archive is larger than the 512 MB portable backup limit.")
          const path = `payloads/${index}.bin`
          files[path] = new Uint8Array(await file.arrayBuffer())
          record.payloadPath = path
          record.payloadName = file.name
          record.payloadType = file.type
        }
        records.push(record)
      }
      const manifest = { format: "windows7-desktop-archive", version: 1, createdAt: new Date().toISOString(), entries: records, desktopShortcuts }
      const archive = zipSync({ "manifest.json": strToU8(JSON.stringify(manifest)), ...files }, { level: 4 })
      downloadFile(`Windows7-Backup-${new Date().toISOString().slice(0, 10)}.zip`, archive, "application/zip")
      logEvent(`Created a portable backup with ${entries.length} files and folders.`)
      setNotice(`Backup created with ${entries.length} files and folders (${(archive.byteLength / 1024 / 1024).toFixed(1)} MB).`)
    } catch (error) { setNotice(error instanceof Error ? error.message : "The backup could not be created.") }
  }

  async function restoreBackup(file?: File) {
    if (!file) return
    setNotice("")
    try {
      if (file.size > BACKUP_LIMIT) throw new Error("Choose a backup smaller than 512 MB.")
      const archive = unzipSync(new Uint8Array(await file.arrayBuffer()))
      const manifestBytes = archive["manifest.json"]
      if (!manifestBytes) throw new Error("This ZIP does not contain a Windows 7 desktop backup manifest.")
      const manifest = JSON.parse(strFromU8(manifestBytes)) as { format?: string; version?: number; entries?: Array<Record<string, unknown>>; desktopShortcuts?: string[] }
      if (manifest.format !== "windows7-desktop-archive" || manifest.version !== 1 || !Array.isArray(manifest.entries)) throw new Error("This backup format is not supported.")
      if (manifest.entries.length > 10000) throw new Error("This backup contains too many items to restore in one operation.")
      const records = manifest.entries as Array<Record<string, unknown> & { id: string; name: string; kind: "file" | "folder"; parentId: string | null; size: number; modified: string; deleted: boolean }>
      const importedIds = new Set<string>()
      for (const record of records) {
        if (!record || typeof record.id !== "string" || typeof record.name !== "string" || !["file", "folder"].includes(record.kind) || typeof record.deleted !== "boolean") throw new Error("The backup manifest contains an invalid item.")
        if (importedIds.has(record.id)) throw new Error("The backup contains duplicate item identifiers.")
        importedIds.add(record.id)
      }
      const idMap = new Map(records.map(record => [record.id, crypto.randomUUID()]))
      const reservedNames = new Set(entries.filter(entry => !entry.deleted).map(entry => `${entry.parentId || "root"}/${entry.name.toLocaleLowerCase()}`))
      let totalBytes = 0
      const restored: Entry[] = []
      for (const record of records) {
        const payloadPath = typeof record.payloadPath === "string" ? record.payloadPath : ""
        let file: File | undefined
        let storageId: string | undefined
        if (payloadPath) {
          if (!payloadPath.startsWith("payloads/") || !archive[payloadPath]) throw new Error(`The backup is missing the content for “${record.name}”.`)
          const payload = archive[payloadPath]
          totalBytes += payload.byteLength
          if (totalBytes > BACKUP_LIMIT) throw new Error("The uncompressed backup is larger than the 512 MB restore limit.")
          const safeName = typeof record.payloadName === "string" ? record.payloadName : record.name
          const mime = typeof record.payloadType === "string" ? record.payloadType : "application/octet-stream"
          file = new File([payload.buffer.slice(payload.byteOffset, payload.byteOffset + payload.byteLength) as ArrayBuffer], safeName, { type: mime })
          storageId = `archive-${crypto.randomUUID()}`
        }
        const newId = idMap.get(record.id)!
        const parentId = record.parentId === null ? null : idMap.get(record.parentId) || (entries.some(entry => entry.id === record.parentId) ? record.parentId : null)
        const baseName = record.name.trim().slice(0, 240) || "Restored item"
        let name = baseName
        const nameKey = () => `${parentId || "root"}/${name.toLocaleLowerCase()}`
        let suffix = 1
        while (reservedNames.has(nameKey())) { const dot = baseName.lastIndexOf("."); name = `${dot > 0 ? baseName.slice(0, dot) : baseName} (Restored ${suffix++})${dot > 0 ? baseName.slice(dot) : ""}` }
        reservedNames.add(nameKey())
        restored.push({ id: newId, name, kind: record.kind, parentId, size: Number.isFinite(record.size) ? Math.max(0, Number(record.size)) : file?.size || 0, modified: typeof record.modified === "string" ? record.modified : new Date().toLocaleDateString(), deleted: record.deleted, content: typeof record.content === "string" ? record.content : undefined, storageId, file })
      }
      for (const entry of restored) if (entry.file && entry.storageId) await storeUploadedFile(entry.storageId, entry.file)
      setEntries(current => [...current, ...restored])
      const importedShortcuts: string[] = Array.isArray(manifest.desktopShortcuts) ? manifest.desktopShortcuts.flatMap(id => { const mapped = idMap.get(id); return mapped ? [mapped] : [] }) : []
      setDesktopShortcuts(current => [...new Set([...current, ...importedShortcuts])])
      logEvent(`Restored ${restored.length} items from ${file.name}; current files were kept.`)
      setNotice(`Restored ${restored.length} items. Existing files were kept; name conflicts were renamed.`)
    } catch (error) { setNotice(error instanceof Error ? error.message : "The backup could not be restored.") }
    finally { if (backupInput.current) backupInput.current.value = "" }
  }

  function createRestorePoint() {
    const keys = Object.keys(localStorage).filter(key => key.startsWith("money102-win7-") && key !== RESTORE_KEY && key !== "money102-win7-filesystem-v1")
    const values = Object.fromEntries(keys.flatMap(key => { const value = localStorage.getItem(key); return value === null ? [] : [[key, value]] }))
    const point = { id: crypto.randomUUID(), name: restoreName.trim() || `Restore point ${new Date().toLocaleString()}`, created: new Date().toISOString(), values }
    const next = [point, ...restorePoints].slice(0, 20)
    setRestorePoints(next); setRestorePick(point.id); setRestoreName("")
    try { localStorage.setItem(RESTORE_KEY, JSON.stringify(next)) } catch { setNotice("The restore point could not be saved. Browser storage may be full."); return }
    logEvent(`Created system restore point “${point.name}”.`)
    setNotice("Restore point created. Personal files were not copied or changed.")
  }

  function restoreSystemPoint() {
    const point = restorePoints.find(item => item.id === restorePick)
    if (!point) return
    for (const key of Object.keys(localStorage)) if (key.startsWith("money102-win7-") && key !== RESTORE_KEY && key !== "money102-win7-filesystem-v1") localStorage.removeItem(key)
    for (const [key, value] of Object.entries(point.values)) localStorage.setItem(key, value)
    logEvent(`Restored system settings from “${point.name}”. Personal files were left untouched.`)
    window.location.reload()
  }

  if (appId === "run") return <div className="win7-run"><p>Type the name of a program, folder, document, or Internet resource, and Windows will open it for you.</p><label><span>Open:</span><input autoFocus value={runValue} onChange={event => setRunValue(event.target.value)} onKeyDown={event => { if (event.key === "Enter") launchRun() }} /></label>{notice && <p className="win7-utility-message error">{notice}</p>}<footer><button onClick={launchRun}>OK</button><button onClick={() => setRunValue("")}>Clear</button><button onClick={() => onLaunch("help")}>Browse Help</button></footer><small>Try: explorer, control, calc, mspaint, notepad, cmd, taskmgr, winver, backup.</small></div>

  if (appId === "cmd") return <div className="win7-command-prompt"><div className="win7-command-output" role="log">{commandOutput.map((line, index) => <div key={index}>{line || " "}</div>)}</div><form onSubmit={event => { event.preventDefault(); executeCommand() }}><span>C:\Users\Guest&gt;</span><input aria-label="Command" value={command} onChange={event => setCommand(event.target.value)} autoFocus autoComplete="off" spellCheck={false} /></form></div>

  if (appId === "taskmgr") return <div className="win7-utility-page"><div className="win7-utility-tabs">{(["applications", "processes", "performance", "services"] as const).map(tab => <button key={tab} className={managerTab === tab ? "selected" : ""} onClick={() => setManagerTab(tab)}>{tab[0].toUpperCase() + tab.slice(1)}</button>)}</div>
    {managerTab === "applications" && <><p>Applications currently running in this desktop session.</p><table className="win7-utility-table"><thead><tr><th>Task</th><th>Status</th><th /></tr></thead><tbody>{windows.map(item => <tr key={item.id}><td>{item.title}</td><td>{item.minimized ? "Not responding to input" : "Running"}</td><td><button onClick={() => onEndTask(item.id)}>End Task</button></td></tr>)}</tbody></table>{!windows.length && <p>No applications are open.</p>}</>}
    {managerTab === "processes" && <table className="win7-utility-table"><thead><tr><th>Image Name</th><th>PID</th><th>Memory</th></tr></thead><tbody><tr><td>browser.exe</td><td>1000</td><td>{(performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory?.usedJSHeapSize ? `${Math.round(((performance as Performance & { memory?: { usedJSHeapSize?: number } }).memory!.usedJSHeapSize || 0) / 1048576)} MB` : "Managed by browser"}</td></tr>{windows.map((item, index) => <tr key={item.id}><td>{item.id}.exe</td><td>{1001 + index}</td><td>Managed by browser</td></tr>)}</tbody></table>}
    {managerTab === "performance" && <div className="win7-utility-info"><h3>Performance</h3><p>CPU cores: {navigator.hardwareConcurrency || "Not reported"}</p><p>Approximate physical memory: {(navigator as Navigator & { deviceMemory?: number }).deviceMemory ? `${(navigator as Navigator & { deviceMemory?: number }).deviceMemory} GB` : "Not exposed by this browser"}</p><p>Browser memory and processor load are controlled by the host. This panel reports only values the browser permits.</p></div>}
    {managerTab === "services" && <div className="win7-utility-info"><h3>Desktop services</h3>{["Windows Explorer shell", "Local browser file store", "Desktop clock", "Office document viewers"].map(name => <div className="win7-utility-row" key={name}><b>{name}</b><span>Running</span></div>)}</div>}</div>

  if (appId === "backup") return <div className="win7-utility-page"><h2>Back up or restore your files</h2><p>Create a portable archive of every file, folder, Recycle Bin entry, and desktop file shortcut in this simulator. Backups download to your device and are not uploaded to a server.</p><div className="win7-backup-summary"><b>{entries.filter(entry => !entry.deleted).length} active items</b><span>{entries.filter(entry => entry.deleted).length} in Recycle Bin</span><span>{desktopShortcuts.length} desktop shortcuts</span></div><div className="win7-utility-actions"><button onClick={() => void exportBackup()}>Create a backup</button><button onClick={() => backupInput.current?.click()}>Restore from backup…</button><input ref={backupInput} hidden type="file" accept=".zip,application/zip" onChange={event => void restoreBackup(event.target.files?.[0])}/></div><div className="win7-utility-info"><h3>Restore safely</h3><p>Restoring merges the archive into the current desktop. Existing files are kept. Duplicate names receive a “Restored” suffix.</p><p>Keep a copy of the ZIP somewhere separate from this browser profile so you can move your archive to another device.</p></div>{notice && <p className="win7-utility-message">{notice}</p>}</div>

  if (appId === "system-restore") return <div className="win7-utility-page"><h2>System Restore</h2><p>Restore desktop preferences and layout from an earlier point. Personal documents and folders are never removed by this simulated restore.</p><label className="win7-restore-name"><span>Restore point name</span><input value={restoreName} onChange={event => setRestoreName(event.target.value)} placeholder="Before changing themes"/></label><div className="win7-utility-actions"><button onClick={createRestorePoint}>Create restore point</button><button disabled={!restorePick} onClick={restoreSystemPoint}>Restore selected point</button></div><select aria-label="Restore point" value={restorePick} onChange={event => setRestorePick(event.target.value)}><option value="">Select a restore point</option>{restorePoints.map(point => <option key={point.id} value={point.id}>{point.name} — {new Date(point.created).toLocaleString()}</option>)}</select><p className="win7-control-footnote">Restore points contain simulator preferences only. Files, folders and Recycle Bin items are preserved.</p>{notice && <p className="win7-utility-message">{notice}</p>}</div>

  if (appId === "update") return <div className="win7-utility-page"><h2>Windows Update</h2><div className="win7-update-status"><span>✓</span><div><b>{updatesChecked ? "This simulator is up to date" : "Update status is ready"}</b><small>{updatesChecked ? `Last checked ${new Date(updatesChecked).toLocaleString()}` : "Check for simulator updates"}</small></div></div><label className="win7-setting-row"><span>Install updates automatically</span><input type="checkbox" checked={updatesAutomatic} onChange={event => { setUpdatesAutomatic(event.target.checked); localStorage.setItem("money102-win7-update-automatic", String(event.target.checked)) }}/></label><div className="win7-utility-actions"><button onClick={() => { const time = new Date().toISOString(); setUpdatesChecked(time); localStorage.setItem("money102-win7-update-checked", time); logEvent("Checked simulator update status.") }}>Check for updates</button><button onClick={() => { setNotice("The simulator files are delivered by the website. Reload the page to receive the latest published version."); logEvent("Opened Windows Update information.") }}>View update history</button></div><p className="win7-control-footnote">This checks the simulator's local update status. It does not download software or change the host operating system.</p>{notice && <p className="win7-utility-message">{notice}</p>}</div>

  if (appId === "firewall") return <div className="win7-utility-page"><h2>Windows Firewall</h2><p>These switches represent Windows Firewall profiles in the simulator. They do not change your device firewall.</p>{(["private", "public"] as const).map(profile => { const checked = profile === "private" ? firewallPrivate : firewallPublic; return <label className="win7-firewall-profile" key={profile}><span className="win7-firewall-shield">✓</span><span><b>{profile === "private" ? "Private network" : "Public network"}</b><small>{checked ? "Windows Firewall is on" : "Windows Firewall is off"}</small></span><input type="checkbox" checked={checked} onChange={event => { const value = event.target.checked; if (profile === "private") { setFirewallPrivate(value); localStorage.setItem("money102-win7-firewall-private", String(value)) } else { setFirewallPublic(value); localStorage.setItem("money102-win7-firewall-public", String(value)) } logEvent(`${profile} firewall simulation ${value ? "enabled" : "disabled"}.`) }}/></label> })}<p className="win7-control-footnote">Browser security remains managed by the browser and operating system.</p></div>

  if (appId === "device-manager") return <div className="win7-utility-page"><h2>Device Manager</h2><p>Devices visible to the Windows desktop simulation.</p>{[{id:"display",name:"Display adapters",detail:"Browser-rendered display"},{id:"audio",name:"Audio inputs and outputs",detail:"Audio is controlled by the host browser"},{id:"network",name:"Network adapters",detail:navigator.onLine ? "Browser connection available" : "Browser offline"},{id:"storage",name:"Storage controllers",detail:"IndexedDB local file store"},{id:"input",name:"Human Interface Devices",detail:"Keyboard and pointer provided by browser"}].map(device => { const enabled = deviceState[device.id] !== false; return <div className="win7-device-row" key={device.id}><span>{enabled ? "▣" : "◻"}</span><div><b>{device.name}</b><small>{device.detail}{enabled ? "" : " · Disabled in simulator"}</small></div><button onClick={() => { const next = { ...deviceState, [device.id]: !enabled }; setDeviceState(next); localStorage.setItem("money102-win7-device-state", JSON.stringify(next)) }}>{enabled ? "Disable" : "Enable"}</button></div> })}<p className="win7-control-footnote">Device actions affect only this simulator's status display; hardware remains under host control.</p></div>

  if (appId === "snipping") return <SnippingTool />

  if (appId === "disk-management") return <div className="win7-utility-page"><h2>Disk Management</h2><p>Virtual storage used by this browser desktop.</p><div className="win7-disk-volume"><div className="win7-disk-volume-bar"><span style={{ width: `${Math.min(100, diskStats.used / (128 * 1024 * 1024 * 1024) * 100)}%` }}/></div><div className="win7-utility-row"><b>Local Disk (C:) · Browser storage</b><span>NTFS (simulated)</span></div><p>{(diskStats.used / 1024 / 1024).toFixed(2)} MB used · {(diskStats.free / 1024 / 1024 / 1024).toFixed(1)} GB illustrative free · {diskStats.files} files · {diskStats.folders} folders</p></div><div className="win7-utility-info"><b>Local Disk (C:)</b><p>This is an estimate of files in the simulator. Browser storage limits are set by your device and browser; the shown capacity is illustrative.</p></div></div>

  if (appId === "event-viewer") {
    const events = readEvents()
    const fileEvents = entries.slice().sort((a, b) => b.modified.localeCompare(a.modified)).slice(0, 25).map(entry => ({ time: entry.modified, message: `${entry.deleted ? "Recycle Bin" : "File system"}: ${entry.name}` }))
    return <div className="win7-utility-page"><h2>Event Viewer</h2><p>Recent file and simulator utility activity stored by this browser.</p><table className="win7-utility-table"><thead><tr><th>Date and time</th><th>Source</th><th>Event</th></tr></thead><tbody>{[...events, ...fileEvents].slice(0, 80).map((event, index) => <tr key={index}><td>{new Date(event.time).toLocaleString()}</td><td>{event.message.includes("backup") || event.message.includes("Restore") ? "Backup" : "Desktop"}</td><td>{event.message}</td></tr>)}</tbody></table>{!events.length && !fileEvents.length && <p>No events are recorded.</p>}</div>
  }

  if (appId === "action-center") return <div className="win7-utility-page"><h2>Review your computer's status</h2>{[{title:"Windows Firewall",detail:firewallPrivate && firewallPublic ? "Both simulated network profiles are protected." : "Review the firewall profile settings.",action:"firewall",ok:firewallPrivate && firewallPublic},{title:"Windows Update",detail:updatesAutomatic ? "Automatic update checks are enabled." : "Automatic update checks are turned off.",action:"update",ok:updatesAutomatic},{title:"File backup",detail:"Create a portable archive to protect browser-stored files.",action:"backup",ok:false},{title:"System Restore",detail:`${restorePoints.length} restore point${restorePoints.length === 1 ? "" : "s"} available.`,action:"system-restore",ok:restorePoints.length>0}].map(item => <div className="win7-action-status" key={item.title}><span className={item.ok ? "good" : "review"}>{item.ok ? "✓" : "!"}</span><div><b>{item.title}</b><small>{item.detail}</small></div><button onClick={() => onLaunch(item.action)}>Review</button></div>)}</div>

  const helpTopics = ["Use the Start menu and taskbar", "Create, restore and back up files", "Move and arrange desktop icons", "Change the Windows theme and wallpaper", "Use keyboard shortcuts", "Manage open applications", "Understand browser storage and local files"]
  const filteredTopics = helpTopics.filter(topic => !helpQuery || topic.toLowerCase().includes(helpQuery.toLowerCase()))
  return <div className="win7-utility-page"><h2>Windows Help and Support</h2><p>Help for the Windows 7 desktop simulator.</p><input className="win7-help-search" aria-label="Search Help" placeholder="Search Help" value={helpQuery} onChange={event => setHelpQuery(event.target.value)} />{filteredTopics.map((topic, index) => <button className="win7-help-topic" key={topic} onClick={() => onLaunch(index === 1 ? "backup" : index === 5 ? "taskmgr" : "control")}>{topic}　›</button>)}<div className="win7-utility-info"><h3>About this desktop</h3><p>Windows 7 style desktop recreated inside this website. Files are stored in this browser unless you export a backup.</p></div></div>
}

function SnippingTool() {
  const [capture, setCapture] = useState("")
  const [message, setMessage] = useState("")
  async function captureScreen() {
    if (!navigator.mediaDevices?.getDisplayMedia) { setMessage("Screen capture is not supported by this browser."); return }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
      const video = document.createElement("video")
      video.srcObject = stream
      await video.play()
      const canvas = document.createElement("canvas")
      canvas.width = video.videoWidth; canvas.height = video.videoHeight
      canvas.getContext("2d")?.drawImage(video, 0, 0)
      setCapture(canvas.toDataURL("image/png")); setMessage("Screen capture ready. Save it to download the image.")
      stream.getTracks().forEach(track => track.stop())
    } catch { setMessage("Screen capture was cancelled or denied.") }
  }
  return <div className="win7-utility-page"><h2>Snipping Tool</h2><p>Capture a still image of a screen or application window.</p><button onClick={() => void captureScreen()}>New snip</button>{message && <p>{message}</p>}{capture && <div className="win7-snipping-preview"><img src={capture} alt="Captured screen"/><a href={capture} download="snip.png">Save snip</a></div>}</div>
}

