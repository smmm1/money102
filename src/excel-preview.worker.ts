import ExcelJS from "exceljs-hardened";

type LoadMessage = { type: "load"; buffer: ArrayBuffer };
type RowsMessage = { type: "rows"; requestId: number; sheetIndex: number; startRow: number; endRow: number };
type IncomingMessage = LoadMessage | RowsMessage;

let workbook: InstanceType<typeof ExcelJS.Workbook> | null = null;

self.onmessage = async (event: MessageEvent<IncomingMessage>) => {
  const message = event.data;
  try {
    if (message.type === "load") {
      const parsedWorkbook = new ExcelJS.Workbook();
      await parsedWorkbook.xlsx.load(message.buffer);
      workbook = parsedWorkbook;
      self.postMessage({
        type: "loaded",
        sheets: parsedWorkbook.worksheets.map((worksheet) => ({
          name: worksheet.name,
          rowCount: worksheet.rowCount,
          columnCount: worksheet.columnCount,
          state: worksheet.state,
        })),
      });
      return;
    }

    if (!workbook) throw new Error("สมุดงาน Excel ยังโหลดไม่เสร็จ");
    const worksheet = workbook.worksheets[message.sheetIndex];
    if (!worksheet) throw new Error("ไม่พบแผ่นงานที่เลือก");
    const rows = Array.from(
      { length: Math.max(0, message.endRow - message.startRow + 1) },
      (_, index) => {
        const number = message.startRow + index;
        const row = worksheet.findRow(number);
        const cells = Array.from({ length: worksheet.columnCount }, (_, columnIndex) =>
          formatCell(row?.getCell(columnIndex + 1)),
        );
        return { number, cells };
      },
    );
    self.postMessage({ type: "rows", requestId: message.requestId, rows });
  } catch (cause) {
    const error = cause instanceof Error ? cause.message : "อ่านไฟล์ Excel ไม่สำเร็จ";
    self.postMessage({ type: "error", requestId: "requestId" in message ? message.requestId : undefined, error });
  }
};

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
