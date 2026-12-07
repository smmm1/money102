import { useState } from "react"
import { DocViewer } from "@p10node/office-engine"
import type { Entry } from "./WindowsExplorer"

type OfficeKind = "word" | "excel" | "powerpoint"

export default function OfficeSuite({ entry, blob, officeKind, officeName, officeMark, readOnly = false, onSaveOffice }: {
  entry: Entry
  blob: Blob
  officeKind: OfficeKind
  officeName: string
  officeMark: string
  readOnly?: boolean
  onSaveOffice?: (entry: Entry, file: File) => Promise<void>
}) {
  const [dirty, setDirty] = useState(false)
  const [status, setStatus] = useState("Ready")
  const [saving, setSaving] = useState(false)

  async function saveOfficeFile(savedBlob: Blob, savedName: string) {
    if (!onSaveOffice) {
      setStatus("Save is unavailable in this session")
      return
    }
    setSaving(true)
    setStatus("Saving to this computer…")
    try {
      const file = new File([savedBlob], savedName || entry.name, {
        type: savedBlob.type || blob.type || "application/octet-stream",
        lastModified: Date.now()
      })
      await onSaveOffice(entry, file)
      setDirty(false)
      setStatus("Saved to this computer")
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not save this document")
    } finally {
      setSaving(false)
    }
  }

  return <section className={`w2k-office-suite w2k-office-suite-${officeKind}${readOnly ? " w2k-office-suite-reader" : ""}`} aria-label={officeName}>
    <header className="w2k-office-suite-titlebar">
      <span className={`w2k-office-suite-mark w2k-office-suite-mark-${officeKind}`}>{officeMark}</span>
      <div className="w2k-office-suite-heading"><strong>{officeName}</strong><span>{entry.name}</span></div>
      <span className="w2k-office-suite-state">{saving ? "Saving…" : dirty ? "Unsaved changes" : status}</span>
    </header>
    <div className="w2k-office-suite-workspace">
      <DocViewer
        src={blob}
        name={entry.name}
        editable={!readOnly}
        allowEdit={!readOnly}
        allowSave={!readOnly}
        allowDownload
        allowOpen
        fileMenu
        theme="light"
        onDirtyChange={value => { if (!readOnly) { setDirty(value); if (value) setStatus("Editing") } }}
        onSave={(savedBlob, savedName) => { void saveOfficeFile(savedBlob, savedName) }}
        onError={error => setStatus(error instanceof Error ? error.message : "Document could not be opened")}
      />
    </div>
    <footer className="w2k-office-suite-status">
      <span>{officeName} · {entry.name.split(".").pop()?.toUpperCase()}</span>
      <span>{saving ? "Saving…" : dirty ? "Changes not saved" : status}</span>
    </footer>
  </section>
}
