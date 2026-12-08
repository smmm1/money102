import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DataEditor, GridCellKind, type GridCell, type GridColumn, type Item } from "@glideapps/glide-data-grid";
import "@glideapps/glide-data-grid/dist/index.css";
import type { Entry } from "./WindowsExplorer";
import "./spreadsheet-viewer.css";

type SheetData = { type: "data"; index: number; name: string; rows: string[][]; columns: number; truncated: boolean; sourceRows: number; sourceColumns: number };
type WorkerMessage =
  | { type: "ready"; sheets: string[] }
  | SheetData
  | { type: "error"; message: string };

function columnLabel(index: number) {
  let label = "";
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) label = String.fromCharCode(65 + ((n - 1) % 26)) + label;
  return label;
}

export default function SpreadsheetViewer({ entry, blob, onDownload, onExportJson }: { entry: Entry; blob: Blob; onDownload: () => void; onExportJson?: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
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
    const host = hostRef.current;
    if (!host) return;
    const observer = new ResizeObserver(([item]) => {
      if (item) setSize({ width: Math.floor(item.contentRect.width), height: Math.floor(item.contentRect.height) });
    });
    const measure = () => {
      const rect = host.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setSize({ width: Math.floor(rect.width), height: Math.floor(rect.height) });
      }
    };
    observer.observe(host);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;
    const worker = new Worker(new URL("./spreadsheet.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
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
    worker.onerror = () => { if (!cancelled) { setError("เกิดข้อผิดพลาดระหว่างอ่านไฟล์"); setLoading(false); } };
    blob.arrayBuffer().then(buffer => {
      if (!cancelled) worker.postMessage({ type: "load", buffer, name: entry.name }, [buffer]);
    }).catch(() => { if (!cancelled) { setError("ไม่สามารถอ่านไฟล์นี้ได้"); setLoading(false); } });
    return () => {
      cancelled = true;
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
  }, [blob, entry.name]);

  const columns = useMemo<GridColumn[]>(() => Array.from({ length: columnsCount }, (_, index) => ({
    title: columnLabel(index),
    id: columnLabel(index),
    width: Math.max(110, Math.min(260, 110 * zoom / 100)),
    grow: 0
  })), [columnsCount, zoom]);

  const getCellContent = useCallback(([col, row]: Item): GridCell => ({
    kind: GridCellKind.Text,
    data: rows[row]?.[col] ?? "",
    displayData: rows[row]?.[col] ?? "",
    allowOverlay: false
  }), [rows]);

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
      {onExportJson && <button type="button" onClick={onExportJson}>Export JSON</button>}<button type="button" onClick={onDownload}>Download original</button>
    </header>
    {sheets.length > 1 && <nav className="w2k-spreadsheet-tabs" aria-label="Worksheets">
      {sheets.map((name, index) => <button type="button" key={name + index} className={index === activeSheet ? "is-active" : ""} onClick={() => selectSheet(index)}>{name}</button>)}
    </nav>}
    {truncated && <div className="w2k-spreadsheet-notice">ไฟล์มีข้อมูลขนาดใหญ่มาก แสดงตัวอย่างสูงสุด 1,000,000 เซลล์ต่อชีต เพื่อป้องกันเบราว์เซอร์ค้าง</div>}
    <div className="w2k-spreadsheet-grid" ref={hostRef}>
      {error ? <div className="w2k-spreadsheet-state" role="alert">{error}<button type="button" onClick={onDownload}>Download original</button></div>
        : loading ? <div className="w2k-spreadsheet-state">กำลังอ่านข้อมูลตาราง…</div>
        : size.width > 0 && size.height > 0 && columns.length > 0
          ? <DataEditor columns={columns} rows={rows.length} getCellContent={getCellContent} width={size.width} height={size.height} rowMarkers="number" rowHeight={Math.max(24, Math.round(30 * zoom / 100))} headerHeight={Math.max(28, Math.round(32 * zoom / 100))} smoothScrollX smoothScrollY freezeColumns={0} searchValue={search} onSearchValueChange={setSearch} />
          : <div className="w2k-spreadsheet-state">{rows.length ? "กำลังเตรียมตาราง…" : "ชีตนี้ไม่มีข้อมูลในช่วงเซลล์ที่ใช้งาน"}</div>}
    </div>
    <footer className="w2k-spreadsheet-status"><span>{sheets[activeSheet] || "Spreadsheet"}</span><span>{rows.length.toLocaleString()} rows · {columnsCount.toLocaleString()} columns · {entry.size.toLocaleString()} bytes</span></footer>
  </section>;
}
