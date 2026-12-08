import * as XLSX from "xlsx";

type Incoming = { type: "load"; buffer: ArrayBuffer; name: string } | { type: "sheet"; index: number };
let workbook: XLSX.WorkBook | null = null;
const MAX_PREVIEW_CELLS = 100_000;
const MAX_PREVIEW_COLUMNS = 200;

function readSheet(index: number) {
  if (!workbook) return;
  const name = workbook.SheetNames[index];
  const sheet = workbook.Sheets[name];
  if (!sheet) throw new Error("ไม่พบชีตที่เลือก");
  const ref = sheet["!ref"];
  if (!ref) {
    self.postMessage({ type: "data", index, name, rows: [], columns: 0, truncated: false, sourceRows: 0, sourceColumns: 0 });
    return;
  }
  const range = XLSX.utils.decode_range(ref);
  const sourceRows = range.e.r - range.s.r + 1;
  const sourceColumns = range.e.c - range.s.c + 1;
  const columns = Math.min(sourceColumns, MAX_PREVIEW_COLUMNS);
  const maxRows = Math.max(1, Math.floor(MAX_PREVIEW_CELLS / Math.max(1, columns)));
  const rowCount = Math.min(sourceRows, maxRows);
  const rows: string[][] = new Array(rowCount);
  for (let r = 0; r < rowCount; r++) {
    const row: string[] = new Array(columns);
    for (let c = 0; c < columns; c++) {
      const cell = sheet[XLSX.utils.encode_cell({ r: range.s.r + r, c: range.s.c + c })] as XLSX.CellObject | undefined;
      row[c] = cell ? (cell.w ?? (cell.v == null ? "" : String(cell.v))) : "";
    }
    rows[r] = row;
  }
  self.postMessage({
    type: "data", index, name, rows, columns,
    truncated: sourceRows > rowCount || sourceColumns > columns,
    sourceRows, sourceColumns
  });
}

self.onmessage = (event: MessageEvent<Incoming>) => {
  try {
    if (event.data.type === "load") {
      workbook = XLSX.read(event.data.buffer, { type: "array", cellDates: false, dense: false });
      if (!workbook.SheetNames.length) throw new Error("ไฟล์นี้ไม่มีชีตให้แสดง");
      self.postMessage({ type: "ready", sheets: workbook.SheetNames });
      readSheet(0);
    } else if (event.data.type === "sheet") {
      readSheet(event.data.index);
    }
  } catch (error) {
    self.postMessage({ type: "error", message: error instanceof Error ? error.message : "อ่านไฟล์ไม่สำเร็จ" });
  }
};
