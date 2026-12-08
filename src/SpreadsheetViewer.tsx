import { useEffect, useMemo, useRef, useState } from "react";
import type { Entry } from "./WindowsExplorer";
import "./spreadsheet-viewer.css";

type WorkerMessage =
  | { type: "ready"; sheets: string[] }
  | { type: "data"; index: number; name: string; rows: string[][]; columns: number; truncated: boolean; sourceRows: number; sourceColumns: number }
  | { type: "error"; message: string };

function columnLabel(index: number) {
  let label = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  return label;
}

export default function SpreadsheetViewer({ entry, blob, onDownload, onExportJson }: { entry: Entry; blob: Blob; onDownload: () => void; onExportJson?: () => void }) {
  const workerRef = useRef<Worker | null>(null);
  const [sheets, setSheets] = useState<string[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [rows, setRows] = useState<string[][]>([]);
  const [columnsCount, setColumnsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [truncated, setTruncated] = useState(false);
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(100);

  useEffect(() => {
    let cancelled = false;
    let worker: Worker;
    try {
      worker = new Worker(new URL("./spreadsheet.worker.ts", import.meta.url), { type: "module" });
      workerRef.current = worker;
    } catch (reason) {
      setError(reason instanceof Error ? "เปิดตัวอ่าน Excel ไม่สำเร็จ: " + reason.message : "เบราว์เซอร์ไม่สามารถเริ่มตัวอ่าน Excel ได้");
      setLoading(false);
      return () => { cancelled = true; };
    }
    setLoading(true); setError(""); setSheets([]); setRows([]); setColumnsCount(0); setActiveSheet(0); setTruncated(false); setSearch("");
    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      if (cancelled) return;
      const message = event.data;
      if (message.type === "ready") setSheets(message.sheets);
      else if (message.type === "data") {
        setRows(message.rows);
        setColumnsCount(message.columns);
        setActiveSheet(message.index);
        setTruncated(message.truncated);
        setLoading(false);
      } else if (message.type === "error") {
        setError(message.message);
        setLoading(false);
      }
    };
    worker.onerror = event => {
      event.preventDefault();
      if (!cancelled) { setError(event.message || "ตัวอ่าน Excel หยุดทำงานระหว่างเปิดไฟล์"); setLoading(false); }
    };
    worker.onmessageerror = () => {
      if (!cancelled) { setError("ไม่สามารถรับข้อมูลจากตัวอ่าน Excel ได้"); setLoading(false); }
    };
    blob.arrayBuffer().then(buffer => {
      if (!cancelled) worker.postMessage({ type: "load", buffer, name: entry.name }, [buffer]);
    }).catch(() => { if (!cancelled) { setError("ไม่สามารถอ่านไฟล์นี้ได้"); setLoading(false); } });
    return () => {
      cancelled = true;
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
  }, [blob, entry.name]);

  const visibleRows = useMemo(() => {
    const term = search.trim().toLocaleLowerCase();
    if (!term) return rows.map((cells, index) => ({ cells, index }));
    return rows.flatMap((cells, index) => cells.some(cell => cell.toLocaleLowerCase().includes(term)) ? [{ cells, index }] : []);
  }, [rows, search]);

  const selectSheet = (index: number) => {
    if (index === activeSheet || !workerRef.current) return;
    setLoading(true); setError(""); setRows([]);
    workerRef.current.postMessage({ type: "sheet", index });
  };

  return <section className="w2k-spreadsheet-viewer" aria-label="Spreadsheet reader">
    <header className="w2k-spreadsheet-toolbar">
      <div className="w2k-spreadsheet-file" title={entry.name}><span aria-hidden="true">▦</span><strong>{entry.name}</strong><small>Read only</small></div>
      <label className="w2k-spreadsheet-search"><span>Find</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search in sheet…" /></label>
      <button type="button" onClick={() => setZoom(value => Math.max(70, value - 10))} disabled={zoom <= 70} aria-label="Zoom out">−</button>
      <span className="w2k-spreadsheet-zoom">{zoom}%</span>
      <button type="button" onClick={() => setZoom(value => Math.min(150, value + 10))} disabled={zoom >= 150} aria-label="Zoom in">＋</button>
      {onExportJson && <button type="button" onClick={onExportJson}>Export JSON</button>}
      <button type="button" onClick={onDownload}>Download original</button>
    </header>
    {sheets.length > 1 && <nav className="w2k-spreadsheet-tabs" aria-label="Worksheets">
      {sheets.map((name, index) => <button type="button" key={name + index} className={index === activeSheet ? "is-active" : ""} onClick={() => selectSheet(index)}>{name}</button>)}
    </nav>}
    {truncated && <div className="w2k-spreadsheet-notice">ไฟล์มีข้อมูลขนาดใหญ่ แสดงตัวอย่างบางส่วนเพื่อป้องกันเบราว์เซอร์ค้าง สามารถดาวน์โหลดไฟล์ต้นฉบับเพื่อดูข้อมูลทั้งหมด</div>}
    <div className="w2k-spreadsheet-grid">
      {error ? <div className="w2k-spreadsheet-state" role="alert">{error}<button type="button" onClick={onDownload}>Download original</button></div>
        : loading ? <div className="w2k-spreadsheet-state">กำลังอ่านข้อมูลตาราง…</div>
        : rows.length === 0 || columnsCount === 0 ? <div className="w2k-spreadsheet-state">ชีตนี้ไม่มีข้อมูลในช่วงเซลล์ที่ใช้งาน</div>
        : <div className="w2k-spreadsheet-table-scroll" role="region" aria-label="Spreadsheet cells" tabIndex={0}>
          <table className="w2k-spreadsheet-table" style={{ fontSize: Math.round(13 * zoom / 100) }}>
            <thead><tr><th className="w2k-spreadsheet-row-number">#</th>{Array.from({ length: columnsCount }, (_, col) => <th key={col}>{columnLabel(col)}</th>)}</tr></thead>
            <tbody>{visibleRows.map(({ cells, index }) => <tr key={index}>
              <th className="w2k-spreadsheet-row-number">{index + 1}</th>
              {Array.from({ length: columnsCount }, (_, col) => <td key={col} title={cells[col] ?? ""}>{cells[col] ?? ""}</td>)}
            </tr>)}</tbody>
          </table>
          {search.trim() && <div className="w2k-spreadsheet-filter-status">พบ {visibleRows.length.toLocaleString()} แถวจาก {rows.length.toLocaleString()} แถว</div>}
        </div>}
    </div>
    <footer className="w2k-spreadsheet-status"><span>{sheets[activeSheet] || "Spreadsheet"}</span><span>{rows.length.toLocaleString()} rows · {columnsCount.toLocaleString()} columns · {entry.size.toLocaleString()} bytes</span></footer>
  </section>;
}
