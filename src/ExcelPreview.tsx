import { useEffect, useRef, useState } from "react";

type SheetData = {
  name: string;
  rowCount: number;
  columnCount: number;
  state: string;
};
type CellView = {
  t: string;
  b?: 1;
  i?: 1;
  u?: 1;
  c?: string;
  bg?: string;
  h?: "left" | "center" | "right";
  w?: 1;
  fs?: number;
  bd?: 1;
  span?: number;
  rowSpan?: number;
  skip?: 1;
};
type SheetRow = { number: number; cells: CellView[]; h?: number };
type WorkerResponse =
  | { type: "loaded"; sheets: SheetData[] }
  | { type: "rows"; requestId: number; rows: SheetRow[]; widths: number[] }
  | { type: "error"; requestId?: number; error: string };
const ROWS_PER_PAGE = 500;

export default function ExcelPreview({ src, file, initialSheetName, initialRowNumber }: { src: string; file?: Blob; initialSheetName?: string; initialRowNumber?: number }) {
  const workerRef = useRef<Worker | null>(null);
  const requestIdRef = useRef(0);
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [colWidths, setColWidths] = useState<number[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [error, setError] = useState("");
  const [rowsError, setRowsError] = useState("");
  const [visibleRows, setVisibleRows] = useState<SheetRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    const worker = new Worker(new URL("./excel-preview.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    setLoading(true);
    setRowsLoading(false);
    setError("");
    setRowsError("");
    setSheets([]);
    setVisibleRows([]);
    setActiveSheet(0);
    setPage(0);

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (cancelled) return;
      const message = event.data;
      if (message.type === "loaded") {
        setSheets(message.sheets);
        setLoading(false);
      } else if (message.type === "rows") {
        if (message.requestId !== requestIdRef.current) return;
        setVisibleRows(message.rows);
        setColWidths(message.widths);
        setRowsLoading(false);
        setRowsError("");
      } else if (message.type === "error") {
        if (message.requestId !== undefined && message.requestId !== requestIdRef.current) return;
        if (message.requestId === undefined) {
          setError(message.error);
          setLoading(false);
        } else {
          setRowsError(message.error);
          setRowsLoading(false);
        }
      }
    };
    worker.onerror = (event) => {
      if (cancelled) return;
      setError(event.message || "ตัวอ่าน Excel ทำงานผิดพลาด");
      setLoading(false);
      setRowsLoading(false);
    };

    void (async () => {
      try {
        let buffer: ArrayBuffer;
        if (file) {
          buffer = await file.arrayBuffer();
        } else {
          const response = await fetch(src);
          if (!response.ok) throw new Error("ดาวน์โหลดข้อมูล Excel เพื่อแสดงตัวอย่างไม่สำเร็จ");
          buffer = await response.arrayBuffer();
        }
        if (cancelled) return;
        worker.postMessage({ type: "load", buffer }, [buffer]);
      } catch (cause) {
        if (!cancelled) {
          setError(cause instanceof Error ? cause.message : "อ่านไฟล์ Excel ไม่สำเร็จ");
          setLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
    };
  }, [src, file]);

  useEffect(() => {
    if (!sheets.length) return;
    const index = initialSheetName
      ? sheets.findIndex(sheet => sheet.name.toLocaleLowerCase() === initialSheetName.toLocaleLowerCase())
      : 0;
    const targetIndex = index >= 0 ? index : 0;
    setActiveSheet(targetIndex);
    if (initialRowNumber && Number.isFinite(initialRowNumber) && initialRowNumber > 0) {
      const maxPage = Math.max(0, Math.ceil((sheets[targetIndex]?.rowCount || 0) / ROWS_PER_PAGE) - 1);
      setPage(Math.min(Math.floor((initialRowNumber - 1) / ROWS_PER_PAGE), maxPage));
    } else {
      setPage(0);
    }
  }, [sheets, initialSheetName, initialRowNumber]);

  const current = sheets[activeSheet];
  const columnCount = current?.columnCount || 0;
  const rowCount = current?.rowCount || 0;
  const totalPages = Math.max(1, Math.ceil(rowCount / ROWS_PER_PAGE));
  const firstRow = rowCount ? page * ROWS_PER_PAGE + 1 : 0;
  const lastRow = Math.min((page + 1) * ROWS_PER_PAGE, rowCount);

  useEffect(() => {
    const worker = workerRef.current;
    if (!worker || loading || !current) return;
    const requestId = ++requestIdRef.current;
    setRowsLoading(true);
    setRowsError("");
    setVisibleRows([]);
    worker.postMessage({
      type: "rows",
      requestId,
      sheetIndex: activeSheet,
      startRow: firstRow,
      endRow: lastRow,
    });
  }, [activeSheet, current, firstRow, lastRow, loading]);

  if (loading) return <div className="preview-placeholder"><strong>กำลังอ่านสมุดงาน Excel…</strong><p>กำลังประมวลผลในพื้นหลัง เพื่อให้หน้าเว็บยังตอบสนองได้</p></div>;
  if (error) return <div className="preview-placeholder"><strong>เปิดไฟล์ Excel ไม่สำเร็จ</strong><p>{error}</p><small>ไฟล์ต้นฉบับยังสามารถดาวน์โหลดได้</small></div>;
  if (!sheets.length) return <div className="preview-placeholder"><strong>ไม่พบแผ่นงานในไฟล์นี้</strong><p>ไฟล์อาจไม่มีข้อมูลตาราง</p></div>;

  return <section className="excel-preview">
    <div className="excel-toolbar">
      <div className="excel-sheet-tabs" role="tablist" aria-label="แผ่นงาน Excel">
        {sheets.map((sheet, index) => <button key={sheet.name} type="button" role="tab" aria-selected={activeSheet === index} className={activeSheet === index ? "active" : ""} onClick={() => { setActiveSheet(index); setPage(0); }}>{sheet.name}{sheet.state !== "visible" ? " (ซ่อน)" : ""}</button>)}
      </div>
      <span>{rowCount.toLocaleString("th-TH")} แถว · {columnCount.toLocaleString("th-TH")} คอลัมน์</span>
    </div>
    <div className="excel-table-wrap" tabIndex={0} aria-label="ตารางตัวอย่าง Excel เลื่อนแนวนอนและแนวตั้งเพื่อดูข้อมูลทั้งหมด">
      {rowsLoading && <div className="preview-placeholder" role="status">กำลังเตรียมแถวข้อมูล…</div>}
      {rowsError && <div className="preview-placeholder" role="alert">{rowsError}</div>}
      {!rowsLoading && !rowsError && <table className="excel-table">
        <colgroup><col style={{ width: 56 }} />{Array.from({ length: columnCount }, (_, index) => <col key={index} style={colWidths[index] ? { width: colWidths[index] } : undefined} />)}</colgroup>
        <thead><tr><th className="excel-row-number">แถว</th>{Array.from({ length: columnCount }, (_, index) => <th key={index}>{columnLabel(index + 1)}</th>)}</tr></thead>
        <tbody>{visibleRows.map((row) => <tr key={row.number} style={{ ...(row.h ? { height: row.h } : {}), ...(initialRowNumber === row.number ? { background: "#eaf2e8", outline: "2px solid #6f946f", outlineOffset: "-2px" } : {}) }}><th className="excel-row-number">{row.number.toLocaleString("th-TH")}</th>{row.cells.map((cell, colIndex) => cell.skip ? null : <td key={colIndex} colSpan={cell.span} rowSpan={cell.rowSpan} className={cell.bd ? "xl-border" : undefined} style={{ background: cell.bg, color: cell.c, fontWeight: cell.b ? 700 : undefined, fontStyle: cell.i ? "italic" : undefined, textDecoration: cell.u ? "underline" : undefined, textAlign: cell.h, whiteSpace: cell.w ? "pre-wrap" : undefined, fontSize: cell.fs ? Math.round(cell.fs * 1.33) + "px" : undefined }}>{cell.t}</td>)}</tr>)}</tbody>
      </table>}
    </div>
    <div className="excel-pagination">
      <span>แสดงแถว {firstRow.toLocaleString("th-TH")}–{lastRow.toLocaleString("th-TH")} จาก {rowCount.toLocaleString("th-TH")} แถว</span>
      <div>
        <button type="button" disabled={page === 0 || rowsLoading} onClick={() => setPage(0)}>หน้าแรก</button>
        <button type="button" disabled={page === 0 || rowsLoading} onClick={() => setPage((value) => Math.max(0, value - 1))}>ก่อนหน้า</button>
        <strong>หน้า {(page + 1).toLocaleString("th-TH")} / {totalPages.toLocaleString("th-TH")}</strong>
        <button type="button" disabled={page + 1 >= totalPages || rowsLoading} onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))}>ถัดไป</button>
        <button type="button" disabled={page + 1 >= totalPages || rowsLoading} onClick={() => setPage(totalPages - 1)}>หน้าสุดท้าย</button>
      </div>
    </div>
    <p className="excel-preview-note">โหมดดูตัวอย่าง · อ่านข้อมูลใน Web Worker · คงตำแหน่งแถวและคอลัมน์เดิม รวมแถวว่างที่คั่นกลาง · แสดงผลสูตรจากค่าที่บันทึกในไฟล์ · ไม่แก้ไขไฟล์ต้นฉบับ</p>
  </section>;
}

function columnLabel(number: number): string {
  let label = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    number = Math.floor((number - 1) / 26);
  }
  return label;
}
