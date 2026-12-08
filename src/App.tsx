import { useMemo, useState } from "react"

type Kind = "PDF" | "Excel" | "Word" | "รูปภาพ" | "อื่นๆ"
type Doc = { id: number; name: string; kind: Kind; size: string; date: string; updated: string; pinned: boolean; deleted: boolean; color: string; initials: string }

const seed: Doc[] = [
  { id: 1, name: "เอกสารประกันรถยนต์.pdf", kind: "PDF", size: "2.4 MB", date: "8 ธ.ค. 2569", updated: "วันนี้", pinned: true, deleted: false, color: "red", initials: "PDF" },
  { id: 2, name: "รายรับรายจ่าย_2569.xlsx", kind: "Excel", size: "184 KB", date: "7 ธ.ค. 2569", updated: "เมื่อวาน", pinned: true, deleted: false, color: "green", initials: "XLS" },
  { id: 3, name: "สำเนาบัตรประชาชน.jpg", kind: "รูปภาพ", size: "1.1 MB", date: "5 ธ.ค. 2569", updated: "3 วันที่แล้ว", pinned: false, deleted: false, color: "amber", initials: "IMG" },
  { id: 4, name: "สัญญาเช่าบ้าน.docx", kind: "Word", size: "96 KB", date: "2 ธ.ค. 2569", updated: "6 วันที่แล้ว", pinned: false, deleted: false, color: "blue", initials: "DOC" },
  { id: 5, name: "ใบเสร็จค่าซ่อม.pdf", kind: "PDF", size: "760 KB", date: "29 พ.ย. 2569", updated: "9 วันที่แล้ว", pinned: false, deleted: false, color: "red", initials: "PDF" },
  { id: 6, name: "คู่มืออุปกรณ์.pdf", kind: "PDF", size: "4.8 MB", date: "24 พ.ย. 2569", updated: "2 สัปดาห์ที่แล้ว", pinned: false, deleted: false, color: "red", initials: "PDF" },
  { id: 7, name: "รูปบ้านหลังใหม่.png", kind: "รูปภาพ", size: "3.2 MB", date: "20 พ.ย. 2569", updated: "2 สัปดาห์ที่แล้ว", pinned: false, deleted: false, color: "amber", initials: "IMG" },
]

const filters = ["ทั้งหมด", "PDF", "Excel", "Word", "รูปภาพ", "อื่นๆ"]
const kindIcons: Record<Kind, string> = { PDF: "▤", Excel: "▦", Word: "▤", รูปภาพ: "▧", อื่นๆ: "◫" }

export default function App() {
  const [docs, setDocs] = useState(seed)
  const [section, setSection] = useState("ทั้งหมด")
  const [kind, setKind] = useState("ทั้งหมด")
  const [query, setQuery] = useState("")
  const [sort, setSort] = useState("ใหม่ล่าสุด")
  const [selected, setSelected] = useState<Doc | null>(null)
  const [renameId, setRenameId] = useState<number | null>(null)
  const [renameValue, setRenameValue] = useState("")
  const [notice, setNotice] = useState("")
  const [mobileMenu, setMobileMenu] = useState(false)

  const active = docs.filter(d => !d.deleted)
  const trash = docs.filter(d => d.deleted)
  const visible = useMemo(() => {
    let rows = docs.filter(d => section === "ถังขยะ" ? d.deleted : !d.deleted)
    if (section === "ปักหมุด") rows = rows.filter(d => d.pinned)
    if (section === "ล่าสุด") rows = rows.filter(d => ["วันนี้", "เมื่อวาน", "3 วันที่แล้ว"].includes(d.updated))
    if (kind !== "ทั้งหมด") rows = rows.filter(d => d.kind === kind)
    if (query.trim()) rows = rows.filter(d => d.name.toLowerCase().includes(query.toLowerCase()))
    if (sort === "ชื่อ A–Z") rows = [...rows].sort((a,b) => a.name.localeCompare(b.name, "th"))
    if (sort === "ขนาดไฟล์") rows = [...rows].sort((a,b) => parseFloat(b.size) - parseFloat(a.size))
    return rows
  }, [docs, section, kind, query, sort])

  const toast = (message: string) => { setNotice(message); window.setTimeout(() => setNotice(""), 2400) }
  const togglePin = (id: number) => setDocs(prev => prev.map(d => d.id === id ? { ...d, pinned: !d.pinned } : d))
  const moveToTrash = (id: number) => { setDocs(prev => prev.map(d => d.id === id ? { ...d, deleted: true, pinned: false } : d)); setSelected(null); toast("ย้ายไปถังขยะแล้ว") }
  const restore = (id: number) => { setDocs(prev => prev.map(d => d.id === id ? { ...d, deleted: false } : d)); toast("กู้คืนเอกสารแล้ว") }
  const deleteForever = (id: number) => { setDocs(prev => prev.filter(d => d.id !== id)); setSelected(null); toast("ลบออกจากรายการตัวอย่างแล้ว") }
  const startRename = (doc: Doc) => { setRenameId(doc.id); setRenameValue(doc.name) }
  const saveRename = () => { if (renameValue.trim()) setDocs(prev => prev.map(d => d.id === renameId ? { ...d, name: renameValue.trim() } : d)); setRenameId(null); toast("เปลี่ยนชื่อในตัวอย่างแล้ว") }

  const navItems = [
    { label: "ทั้งหมด", icon: "▦", count: active.length },
    { label: "ปักหมุด", icon: "☆", count: active.filter(d => d.pinned).length },
    { label: "ล่าสุด", icon: "◷" },
    { label: "ถังขยะ", icon: "♲", count: trash.length },
  ]

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand"><div className="brand-mark">b.</div><div><strong>backupmilky</strong><span>คลังเอกสารส่วนตัว</span></div><button className="mobile-close" onClick={() => setMobileMenu(false)}>×</button></div>
        <button className="upload-button" disabled title="รอเปิดใช้พื้นที่จัดเก็บไฟล์จริง"><span>＋</span> อัปโหลดเอกสาร <small>เร็วๆ นี้</small></button>
        <div className="nav-caption">พื้นที่ของฉัน</div>
        <nav>{navItems.map(item => <button key={item.label} className={section === item.label ? "nav-item active" : "nav-item"} onClick={() => { setSection(item.label); setKind("ทั้งหมด"); setMobileMenu(false) }}><span className="nav-icon">{item.icon}</span><span>{item.label}</span>{item.count !== undefined && <em>{item.count}</em>}</button>)}</nav>
        <div className="nav-caption file-caption">ประเภทไฟล์</div>
        <nav>{filters.slice(1).map(item => <button key={item} className={kind === item ? "nav-item active" : "nav-item"} onClick={() => { setKind(kind === item ? "ทั้งหมด" : item); setSection("ทั้งหมด"); setMobileMenu(false) }}><span className={`kind-dot dot-${item}`}></span><span>{item}</span></button>)}</nav>
        <div className="sidebar-bottom"><div className="storage-card"><div className="storage-head"><span>พื้นที่จัดเก็บ</span><b>ยังไม่เชื่อมต่อ</b></div><div className="storage-track"><i /></div><p>รอเปิดใช้ Cloud Storage</p></div><button className="settings-link" onClick={() => toast("หน้าตั้งค่าจะอยู่ในขั้นตอนถัดไป")}>⚙ ตั้งค่า</button><div className="profile"><div className="avatar">M</div><div><strong>บัญชีของฉัน</strong><span>พื้นที่ส่วนตัว</span></div><span className="more">•••</span></div></div>
      </aside>
      {mobileMenu && <button className="scrim" aria-label="ปิดเมนู" onClick={() => setMobileMenu(false)} />}
      <main className="main">
        <header className="topbar"><button className="mobile-menu" onClick={() => setMobileMenu(true)}>☰</button><div className="breadcrumb">คลังเอกสาร <span>/</span> <b>{section === "ทั้งหมด" ? "เอกสารทั้งหมด" : section}</b></div><div className="top-actions"><span className="secure-label"><i /> พื้นที่ส่วนตัว</span><button className="help-button" onClick={() => toast("นี่คือหน้าตัวอย่างสำหรับพัฒนา Phase 1")}>?</button></div></header>
        <div className="content">
          <div className="page-heading"><div><div className="eyebrow">DOCUMENT LIBRARY</div><h1>{section === "ทั้งหมด" ? "เอกสารทั้งหมด" : section}</h1><p>จัดเก็บและค้นหาเอกสารสำคัญของคุณได้ในที่เดียว</p></div><button className="primary-button" disabled title="ระบบอัปโหลดจริงยังไม่เปิดใช้งาน">＋ <span>อัปโหลดเอกสาร</span></button></div>
          <div className="demo-banner"><span className="demo-icon">i</span><div><strong>โหมดตัวอย่าง — ยังไม่ได้เชื่อมต่อพื้นที่จัดเก็บจริง</strong><p>ข้อมูลด้านล่างเป็นข้อมูลจำลอง ใช้ทดลองค้นหา ปักหมุด เปลี่ยนชื่อ และย้ายถังขยะได้ การอัปโหลดจริงจะเปิดหลังตั้งค่าระบบจัดเก็บอย่างปลอดภัย</p></div></div>
          <div className="stats-grid"><div className="stat-card"><div className="stat-icon mint">▦</div><div><span>เอกสารทั้งหมด</span><strong>{active.length.toString().padStart(2,"0")} <small>ไฟล์</small></strong></div><span className="stat-note">ในคลังตัวอย่าง</span></div><div className="stat-card"><div className="stat-icon gold">☆</div><div><span>ปักหมุดไว้</span><strong>{active.filter(d => d.pinned).length.toString().padStart(2,"0")} <small>ไฟล์</small></strong></div><span className="stat-note">เข้าถึงได้รวดเร็ว</span></div><div className="stat-card"><div className="stat-icon gray">♲</div><div><span>ถังขยะ</span><strong>{trash.length.toString().padStart(2,"0")} <small>ไฟล์</small></strong></div><span className="stat-note">เก็บไว้เพื่อกู้คืน</span></div></div>
          <section className="documents-panel">
            <div className="panel-heading"><div><h2>รายการเอกสาร</h2><p>แสดง {visible.length} รายการ</p></div><div className="view-toggle"><button className="view-active" title="มุมมองรายการ">☷</button><button title="มุมมองการ์ด" onClick={() => toast("มุมมองการ์ดจะเพิ่มในรอบถัดไป")}>▦</button></div></div>
            <div className="toolbar"><div className="search-box"><span>⌕</span><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ค้นหาชื่อเอกสาร..." /><kbd>⌘ K</kbd></div><div className="toolbar-right"><select value={sort} onChange={e => setSort(e.target.value)} aria-label="เรียงลำดับ"><option>ใหม่ล่าสุด</option><option>ชื่อ A–Z</option><option>ขนาดไฟล์</option></select><button className="filter-button" onClick={() => { setKind("ทั้งหมด"); setQuery(""); setSection("ทั้งหมด") }}>↺ <span>ล้างตัวกรอง</span></button></div></div>
            <div className="filter-row">{filters.map(f => <button key={f} className={kind === f ? "filter-chip selected" : "filter-chip"} onClick={() => setKind(f)}>{f}</button>)}</div>
            <div className="table-wrap"><table><thead><tr><th className="file-col">ชื่อเอกสาร</th><th>ประเภท</th><th>ขนาด</th><th>วันที่เพิ่ม</th><th className="action-col">จัดการ</th></tr></thead><tbody>{visible.map(doc => <tr key={doc.id}><td><button className="file-name" onClick={() => setSelected(doc)}><span className={`file-icon ${doc.color}`}>{kindIcons[doc.kind]}</span><span><strong>{doc.name}</strong><small>แก้ไขล่าสุด {doc.updated}</small></span></button></td><td><span className={`type-pill ${doc.color}`}>{doc.kind}</span></td><td className="muted-cell">{doc.size}</td><td className="muted-cell">{doc.date}</td><td><div className="row-actions">{section === "ถังขยะ" ? <><button title="กู้คืน" onClick={() => restore(doc.id)}>↶</button><button title="ลบถาวร" onClick={() => deleteForever(doc.id)}>×</button></> : <><button className={doc.pinned ? "pinned" : ""} title="ปักหมุด" onClick={() => togglePin(doc.id)}>☆</button><button title="เปลี่ยนชื่อ" onClick={() => startRename(doc)}>✎</button><button title="ย้ายไปถังขยะ" onClick={() => moveToTrash(doc.id)}>♲</button></>}</div></td></tr>)}</tbody></table>{visible.length === 0 && <div className="empty-state"><div>⌕</div><strong>ไม่พบเอกสาร</strong><p>ลองเปลี่ยนคำค้นหาหรือตัวกรองดูอีกครั้ง</p></div>}</div>
            <div className="table-footer"><span>แสดง {visible.length} จาก {section === "ถังขยะ" ? trash.length : active.length} รายการ</span><span>ข้อมูลจำลองสำหรับทดสอบหน้าจอ</span></div>
          </section>
          <footer className="page-footer"><span>backupmilky <b>·</b> คลังเอกสารส่วนตัว</span><span>Phase 1 · UI Preview</span></footer>
        </div>
      </main>
      {selected && <div className="modal-backdrop" onClick={() => setSelected(null)}><div className="preview-modal" onClick={e => e.stopPropagation()}><div className="modal-head"><div><span className={`file-icon large ${selected.color}`}>{kindIcons[selected.kind]}</span><div><strong>{selected.name}</strong><small>{selected.kind} · {selected.size}</small></div></div><button onClick={() => setSelected(null)}>×</button></div><div className="preview-body"><div className="preview-placeholder"><div className={`preview-file ${selected.color}`}>{kindIcons[selected.kind]}</div><strong>ตัวอย่างการแสดงเอกสาร</strong><p>ไฟล์นี้เป็นข้อมูลจำลอง จึงยังไม่มีเนื้อหาจริงให้แสดง</p></div></div><div className="modal-foot"><span>เพิ่มเมื่อ {selected.date}</span><button className="filter-button" onClick={() => startRename(selected)}>✎ เปลี่ยนชื่อ</button><button className="primary-button" onClick={() => setSelected(null)}>ปิดหน้าต่าง</button></div></div></div>}
      {renameId !== null && <div className="modal-backdrop" onClick={() => setRenameId(null)}><div className="rename-modal" onClick={e => e.stopPropagation()}><h3>เปลี่ยนชื่อเอกสาร</h3><p>แก้ไขชื่อที่แสดงในรายการตัวอย่าง</p><input autoFocus value={renameValue} onChange={e => setRenameValue(e.target.value)} onKeyDown={e => e.key === "Enter" && saveRename()} /><div><button className="filter-button" onClick={() => setRenameId(null)}>ยกเลิก</button><button className="primary-button" onClick={saveRename}>บันทึก</button></div></div></div>}
      {notice && <div className="toast">✓ {notice}</div>}
      <nav className="mobile-bottom">{navItems.slice(0,3).map(item => <button key={item.label} className={section === item.label ? "active" : ""} onClick={() => setSection(item.label)}><span>{item.icon}</span>{item.label}</button>)}</nav>
    </div>
  )
}
