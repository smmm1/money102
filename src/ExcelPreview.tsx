import { useEffect, useMemo, useState } from "react";
import ExcelJS, { type Worksheet } from "exceljs-hardened";

type SheetData = {
  name: string;
  worksheet: Worksheet;
  rowCount: number;
  columnCount: number;
  state: string;
};
type SheetRow = { number: number; cells: string[] };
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
        const parsed: SheetData[] = workbook.worksheets.map((worksheet) => ({
          name: worksheet.name,
          worksheet,
          rowCount: worksheet.rowCount,
          columnCount: worksheet.columnCount,
          state: worksheet.state,
        }));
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
  const columnCount = current?.columnCount || 0;
  const rowCount = current?.rowCount || 0;
  const totalPages = Math.max(1, Math.ceil(rowCount / ROWS_PER_PAGE));
  const firstRow = rowCount ? page * ROWS_PER_PAGE + 1 : 0;
  const lastRow = Math.min((page + 1) * ROWS_PER_PAGE, rowCount);
  const visibleRows = useMemo<SheetRow[]>(() => {
    if (!current || !current.rowCount) return [];
    return Array.from({ length: Math.max(0, lastRow - firstRow + 1) }, (_, index) => {
      const number = firstRow + index;
      const row = current.worksheet.findRow(number);
      const cells = Array.from({ length: current.columnCount }, (_, colIndex) =>
        formatCell(row?.getCell(colIndex + 1)),
      );
      return { number, cells };
    });
  }, [current, firstRow, lastRow]);

  if (loading) return <div className="preview-placeholder"><strong>กำลังอ่านสมุดงาน Excel…</strong><p>กำลังประมวลผลทุกแผ่นงาน ทุกแถว และทุกคอลัมน์</p></div>;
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
      <table className="excel-table">
        <thead><tr><th className="excel-row-number">แถว</th>{Array.from({ length: columnCount }, (_, index) => <th key={index}>{columnLabel(index + 1)}</th>)}</tr></thead>
        <tbody>{visibleRows.map((row) => <tr key={row.number}><th className="excel-row-number">{row.number.toLocaleString("th-TH")}</th>{row.cells.map((value, colIndex) => <td key={colIndex}>{value}</td>)}</tr>)}</tbody>
      </table>
    </div>
    <div className="excel-pagination">
      <span>แสดงแถว {firstRow.toLocaleString("th-TH")}–{lastRow.toLocaleString("th-TH")} จาก {rowCount.toLocaleString("th-TH")} แถว</span>
      <div>
        <button type="button" disabled={page === 0} onClick={() => setPage(0)}>หน้าแรก</button>
        <button type="button" disabled={page === 0} onClick={() => setPage((value) => Math.max(0, value - 1))}>ก่อนหน้า</button>
        <strong>หน้า {(page + 1).toLocaleString("th-TH")} / {totalPages.toLocaleString("th-TH")}</strong>
        <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage((value) => Math.min(totalPages - 1, value + 1))}>ถัดไป</button>
        <button type="button" disabled={page + 1 >= totalPages} onClick={() => setPage(totalPages - 1)}>หน้าสุดท้าย</button>
      </div>
    </div>
    <p className="excel-preview-note">โหมดดูตัวอย่าง · คงตำแหน่งแถวและคอลัมน์เดิม รวมแถวว่างที่คั่นกลาง · แสดงผลสูตรจากค่าที่บันทึกในไฟล์ · ไม่แก้ไขไฟล์ต้นฉบับ</p>
  </section>;
}

function formatCell(cell: { value: unknown; text: string } | undefined): string {
  if (!cell || cell.value == null) return "";
  if (cell.text !== "") return cell.text;
  const value = cell.value;
  if (typeof value !== "object") return String(value);
  const record = value as Record<string, unknown>;
  if (Array.isArray(record.richText)) {
    return record.richText.map((part) => {
      if (!part || typeof part !== "object") return "";
      const text = (part as Record<string, unknown>).text;
      return text == null ? "" : String(text);
    }).join("");
  }
  if (typeof record.text === "string") return record.text;
  if (record.result != null) return String(record.result);
  if (typeof record.formula === "string") return "=" + record.formula;
  if (typeof record.sharedFormula === "string") return "=shared:" + record.sharedFormula;
  if (typeof record.hyperlink === "string") return record.hyperlink;
  if (typeof record.error === "string") return record.error;
  try { return JSON.stringify(value); } catch { return ""; }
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
