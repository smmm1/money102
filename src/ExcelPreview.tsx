import { useEffect, useMemo, useState } from "react";
import ExcelJS from "exceljs";

type SheetData = { name: string; rows: string[][] };

export default function ExcelPreview({ src, file }: { src: string; file?: Blob }) {
  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    setSheets([]);
    setActiveSheet(0);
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
          const rows: string[][] = [];
          const maxColumns = Math.min(Math.max(worksheet.columnCount, 1), 40);
          worksheet.eachRow({ includeEmpty: false }, (row) => {
            if (rows.length >= 501) return;
            const values = Array.from({ length: maxColumns }, (_, index) => {
              const cell = row.getCell(index + 1);
              return cell.text || (cell.value == null ? "" : String(cell.value));
            });
            if (values.some((value) => value !== "")) rows.push(values);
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
  const columnCount = useMemo(() => Math.max(0, ...(current?.rows || []).map((row) => row.length)), [current]);

  if (loading) return <div className="preview-placeholder"><strong>กำลังอ่านสมุดงาน Excel…</strong><p>กำลังประมวลผลตารางภายในไฟล์</p></div>;
  if (error) return <div className="preview-placeholder"><strong>เปิดไฟล์ Excel ไม่สำเร็จ</strong><p>{error}</p><small>ไฟล์ต้นฉบับยังสามารถดาวน์โหลดได้</small></div>;
  if (!sheets.length) return <div className="preview-placeholder"><strong>ไม่พบแผ่นงานในไฟล์นี้</strong><p>ไฟล์อาจไม่มีข้อมูลตาราง</p></div>;

  return <section className="excel-preview">
    <div className="excel-toolbar">
      <div className="excel-sheet-tabs" role="tablist" aria-label="แผ่นงาน Excel">
        {sheets.map((sheet, index) => <button key={sheet.name} type="button" role="tab" aria-selected={activeSheet === index} className={activeSheet === index ? "active" : ""} onClick={() => setActiveSheet(index)}>{sheet.name}</button>)}
      </div>
      <span>{Math.max(0, (current?.rows.length || 0) - 1).toLocaleString("th-TH")} แถว · {columnCount} คอลัมน์</span>
    </div>
    <div className="excel-table-wrap">
      <table className="excel-table">
        <thead><tr><th className="excel-row-number">#</th>{Array.from({ length: columnCount }, (_, index) => <th key={index}>{columnLabel(index + 1)}</th>)}</tr></thead>
        <tbody>{(current?.rows || []).map((row, rowIndex) => <tr key={rowIndex}><th className="excel-row-number">{rowIndex + 1}</th>{Array.from({ length: columnCount }, (_, colIndex) => <td key={colIndex}>{row[colIndex] || ""}</td>)}</tr>)}</tbody>
      </table>
    </div>
    {(current?.rows.length || 0) > 500 && <p className="excel-preview-limit">แสดง 500 แถวแรกของแผ่นงานนี้ · ดาวน์โหลดไฟล์เพื่อดูข้อมูลทั้งหมด</p>}
    <p className="excel-preview-note">โหมดดูตัวอย่าง · ไม่แก้ไขข้อมูลต้นฉบับหรือคำนวณสูตรใหม่</p>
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
