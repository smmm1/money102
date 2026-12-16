import ExcelJS from "exceljs-hardened";

type LoadMessage = { type: "load"; buffer: ArrayBuffer };
type RowsMessage = { type: "rows"; requestId: number; sheetIndex: number; startRow: number; endRow: number };
type MetaMessage = { type: "meta"; requestId: number; sheetIndex: number };
type SearchMessage = { type: "search"; requestId: number; sheetIndex: number; query: string };
type IncomingMessage = LoadMessage | RowsMessage | MetaMessage | SearchMessage;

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

    if (message.type === "meta") {
      if (!workbook) throw new Error("สมุดงาน Excel ยังโหลดไม่เสร็จ");
      const sheet = workbook.worksheets[message.sheetIndex];
      if (!sheet) throw new Error("ไม่พบแผ่นงานที่เลือก");
      // Only rows whose height Excel set explicitly; every other row uses the default height.
      const heights: [number, number][] = [];
      sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
        if (row.height) heights.push([rowNumber, Math.round(row.height * 1.33)]);
      });
      // Frozen panes: rows above ySplit and columns left of xSplit stay visible while scrolling.
      const view = (sheet.views?.[0] ?? {}) as { state?: string; ySplit?: number; xSplit?: number };
      const freeze = view.state === "frozen"
        ? { rows: Math.max(0, Math.floor(view.ySplit ?? 0)), cols: Math.max(0, Math.floor(view.xSplit ?? 0)) }
        : { rows: 0, cols: 0 };
      self.postMessage({ type: "meta", requestId: message.requestId, heights, freeze });
      return;
    }
    if (message.type === "search") {
      if (!workbook) throw new Error("สมุดงาน Excel ยังโหลดไม่เสร็จ");
      const sheet = workbook.worksheets[message.sheetIndex];
      if (!sheet) throw new Error("ไม่พบแผ่นงานที่เลือก");
      const query = message.query.trim().toLocaleLowerCase();
      const matches: [number, number][] = [];
      let truncated = false;
      if (query) {
        sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
          if (truncated) return;
          row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
            if (truncated) return;
            const text = String(cell.text ?? "").toLocaleLowerCase();
            if (!text.includes(query)) return;
            if (matches.length >= 500) { truncated = true; return; }
            matches.push([rowNumber, colNumber]);
          });
        });
      }
      self.postMessage({ type: "search", requestId: message.requestId, matches, truncated });
      return;
    }
    if (!workbook) throw new Error("สมุดงาน Excel ยังโหลดไม่เสร็จ");
    const worksheet = workbook.worksheets[message.sheetIndex];
    if (!worksheet) throw new Error("ไม่พบแผ่นงานที่เลือก");
    const widths = Array.from({ length: worksheet.columnCount }, (_, columnIndex) => {
      const width = worksheet.getColumn(columnIndex + 1).width;
      // Excel width is in character units; roughly 7px per unit plus padding.
      return Math.min(420, Math.max(48, Math.round((width ?? 8.43) * 7 + 5)));
    });
    const rows = Array.from(
      { length: Math.max(0, message.endRow - message.startRow + 1) },
      (_, index) => {
        const number = message.startRow + index;
        const row = worksheet.findRow(number);
        const cells = mergedRowCells(worksheet, number, worksheet.columnCount);
        const height = row?.height ? Math.round(row.height * 1.33) : undefined;
        return height ? { number, cells, h: height } : { number, cells };
      },
    );
    self.postMessage({ type: "rows", requestId: message.requestId, rows, widths });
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

export type CellView = {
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
  f?: string;
};

// Office default theme colours, indexed the way Excel stores theme references.
const THEME_COLORS = ["FFFFFF", "000000", "E7E6E6", "44546A", "4472C4", "ED7D31", "A5A5A5", "FFC000", "5B9BD5", "70AD47"];

function argbToHex(argb: string): string | undefined {
  if (argb.length < 6) return undefined;
  if (argb.length === 8 && argb.slice(0, 2) === "00") return undefined;
  return "#" + argb.slice(-6).toUpperCase();
}

function applyTint(hex: string, tint: number): string {
  if (!tint) return hex;
  const channels = [0, 2, 4].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
  const adjusted = channels.map((value) =>
    Math.round(tint > 0 ? value + (255 - value) * tint : value * (1 + tint)),
  );
  return "#" + adjusted.map((value) => Math.min(255, Math.max(0, value)).toString(16).padStart(2, "0")).join("").toUpperCase();
}

function colorOf(color: unknown): string | undefined {
  if (!color || typeof color !== "object") return undefined;
  const c = color as { argb?: unknown; theme?: unknown; tint?: unknown };
  if (typeof c.argb === "string") return argbToHex(c.argb);
  if (typeof c.theme === "number" && THEME_COLORS[c.theme]) {
    return applyTint(THEME_COLORS[c.theme], typeof c.tint === "number" ? c.tint : 0);
  }
  return undefined;
}

function cellView(cell: unknown): CellView {
  const source = cell as { value?: unknown; text?: string; style?: Record<string, unknown> } | undefined;
  const t = formatCell(source as { value: unknown; text: string } | undefined);
  const style = source?.style ?? {};
  const font = (style.font ?? {}) as { bold?: boolean; italic?: boolean; underline?: unknown; color?: unknown; size?: number };
  const fill = style.fill as { type?: string; pattern?: string; fgColor?: unknown } | undefined;
  const alignment = (style.alignment ?? {}) as { horizontal?: string; wrapText?: boolean };
  const border = style.border as Record<string, { style?: string } | undefined> | undefined;
  const view: CellView = { t };
  const formula = (source as { formula?: unknown } | undefined)?.formula;
  if (typeof formula === "string" && formula.length > 0) view.f = formula;
  if (font.bold) view.b = 1;
  if (font.italic) view.i = 1;
  if (font.underline) view.u = 1;
  const color = colorOf(font.color);
  if (color) view.c = color;
  if (fill?.type === "pattern" && fill.pattern === "solid") {
    const bg = colorOf(fill.fgColor);
    if (bg) view.bg = bg;
  }
  if (alignment.horizontal === "left" || alignment.horizontal === "center" || alignment.horizontal === "right") {
    view.h = alignment.horizontal;
  }
  if (alignment.wrapText) view.w = 1;
  if (typeof font.size === "number") view.fs = font.size;
  if (border && Object.values(border).some((side) => side?.style)) view.bd = 1;
  return view;
}

// Merged ranges: the top-left cell spans its columns; covered cells are skipped.
function mergedRowCells(worksheet: { getRow: (n: number) => { getCell: (c: number) => unknown } }, rowNumber: number, columnCount: number): CellView[] {
  const row = worksheet.getRow(rowNumber);
  const views: CellView[] = [];
  for (let column = 1; column <= columnCount; column++) {
    const cell = row.getCell(column) as
      | { isMerged?: boolean; master?: { address?: string }; address?: string; value?: unknown; text?: string; style?: Record<string, unknown> }
      | undefined;
    if (cell?.isMerged && cell.master && cell.master.address !== cell.address) {
      views.push({ t: "", skip: 1 });
      continue;
    }
    const view = cellView(cell);
    if (cell?.isMerged && cell.master?.address === cell.address) {
      let span = 1;
      while (column + span <= columnCount) {
        const next = row.getCell(column + span) as { isMerged?: boolean; master?: { address?: string } } | undefined;
        if (!next?.isMerged || next.master?.address !== cell.address) break;
        span++;
      }
      if (span > 1) view.span = span;
      // Vertical merges: count rows below that this merged block covers.
      let rowSpan = 1;
      while (rowSpan < 1000) {
        const below = worksheet.getRow(rowNumber + rowSpan).getCell(column) as
          | { isMerged?: boolean; master?: { address?: string } }
          | undefined;
        if (!below?.isMerged || below.master?.address !== cell.address) break;
        rowSpan++;
      }
      if (rowSpan > 1) view.rowSpan = rowSpan;
    }
    views.push(view);
  }
  return views;
}
