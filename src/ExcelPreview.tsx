import { useEffect, useMemo, useState } from "react";
import ExcelJS from "exceljs";

type SheetRow = { number: number; cells: string[] };
type SheetData = { name: string; rows: SheetRow[] };
const ROWS_PER_PAGE = 500;

export default function ExcelPreview({ src, file }: { src: string; file?: Blob }) {
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [page, setPage] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setSheets([]);
    setActiveSheet(0);
    setPage(0);
    (async () => {
      try {
        let workbookBytes: ArrayBuffer;
        if (file) {
          workbookBytes = await file.arrayBuffer();
        } else {
          const response = await fetch(src);
          if (!response.ok) throw new Error("ดาวน์โหลดข้อมูล Excel เพื่อแสดงตัวอย่างไม่สำเร็จ");
          workbookBytes = await response.arrayBuffer();
        }
        const workbook = new ExcelJS.Workbook();
        await workbook.xlsx.load(workbookBytes);
        const parsed: SheetData[] = workbook.worksheets.map((worksheet) => {
          const rows: SheetRow[] = [];
          const maxColumns = Math.max(worksheet.columnCount, 1);
          worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
            const cells = Array.from({ length: maxColumns }, (_, index) => {
              const cell = row.getCell(index + 1);
              return cell.text || (cell.value == null ? "" : String(cell.value));
            });
            if (cells.some((value) => value !== "")) rows.push({ number: rowNumber, cells });
          });
          return { name: worksheet.name, rows };
        });
        if (!cancelled) setSheets(parsed);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "อ่านไฟล์ Excel ไม่สำเร็จ");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [src, file]);

  const current = sheets[activeSheet];
  const columnCount = useMemo(() => Math.max(0, ...(current?.rows || []).map((row) => row.cells.length)), [current]);
  const totalPages = Math.max(1, Math.ceil((current?.rows.length || 0) / ROWS_PER_PAGE));
  const visibleRows = (current?.rows || []).slice(page * ROWS_PER_PAGE, (page + 1) * ROWS_PER_PAGE);
  const firstRow = current?.rows.length ? page * ROWS_PER_PAGE + 1 : 0;
  const lastRow = Math.min((page + 1) * ROWS_PER_PAGE, current?.rows.length || 0);

  if (loading) return <div className="preview-placeholder"><strong>กำลังอ่านสมุดงาน Excel…</strong><p>กำลังประมวลผลทุกแถวและทุกคอลัมน์ภายในไฟล์</p></div>;
  if (error) return <div className="preview-placeholder"><strong>เปิดไฟล์ Excel ไม่สำเร็จ</strong><p>{error}</p><small>ไฟล์ต้นฉบับยังสามารถดาวน์โหลดได้</small></div>;
  if (!sheets.length) return <div className="preview-placeholder"><strong>ไม่พบแผ่นงานในไฟล์นี้</strong><p>ไฟล์อาจไม่มีข้อมูลตาราง</p></div>;

  return <section className="excel-preview">
    <div className="excel-toolbar">
      <div className="excel-sheet-tabs" role="tablist" aria-label="แผ่นงาน Excel">
        {sheets.map((sheet, index) => <button key={sheet.name} type="button" role="tab" aria-selected={activeSheet === index} className={activeSheet === index ? "active" : ""} onClick={() => { setActiveSheet(index); setPage(0); }}>{sheet.name}</button>)}
      </div>
      <span>{(current?.rows.length || 0).toLocaleString("th-TH")} แถวข้อมูล · {columnCount} คอลัมน์</span>
    </div>
    <div className="excel-table-wrap">
      <table className="excel-table">
        <thead><tr><th className="excel-row-number">แถว</th>{Array.from({ length: columnCount }, (_, index) => <th key={index}>{columnLabel(index + 1)}</th>)}</tr></thead>
        <tbody>{visibleRows.map((row) => <tr key={row.number}><th className="excel-row-number">{row.number.toLocaleString("th-TH")}</th>{Array.from({ length: columnCount }, (_, colIndex) => <td key={colIndex}>{row.cells[colIndex] || ""}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <div className="excel-pagination">
      <span>แสดงแถว {firstRow.toLocaleString("th-TH")}–{lastRow.toLocaleString("th-TH")} จาก {current?.rows.length.toLocaleString("th-TH")} แถว</span>
      <div>
        <button type="button" disabled={page === 0} onClick={() => setPage(0)}>หน้าแรก</button>
        <button type="button" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>ก่อนหน้า</button>
        <strong>หน้า {(page + 1).toLocaleString("th-TH")} / {totalPages.toLocaleString("th-TH")}</strong>
        <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))}>ถัดไป</button>
        <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage(totalPages - 1)}>หน้าสุดท้าย</button>
      </div>
    </div>
    <p className="excel-preview-note">โหมดดูตัวอย่าง · แสดงข้อมูลทุกแถวและทุกคอลัมน์ที่มีข้อมูล · ไม่แก้ไขไฟล์ต้นฉบับหรือคำนวณสูตรใหม่</p>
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
