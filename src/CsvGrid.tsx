import { useMemo, useRef, useState } from "react";

// Same look and behaviour as the spreadsheet grid, for CSV/TSV files that are already parsed in memory.
const ROW_BASE = 24;
const HEADER_BASE = 26;
const GUTTER_BASE = 52;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.2;
const OVERSCAN = 25;
const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));

function columnLabel(number: number): string {
  let label = "";
  while (number > 0) {
    const remainder = (number - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    number = Math.floor((number - 1) / 26);
  }
  return label;
}

export default function CsvGrid({ rows }: { rows: string[][] }) {
  const [zoom, setZoom] = useState(1);
  const [viewport, setViewport] = useState({ top: 0, left: 0, width: 0, height: 0 });
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const columnCount = useMemo(() => rows.reduce((max, row) => Math.max(max, row.length), 1), [rows]);
  // Column width follows the longest text in the first 400 rows (kept in CSS pixels at 100%).
  const widths = useMemo(() => {
    const result: number[] = [];
    for (let c = 0; c < columnCount; c++) {
      let longest = 4;
      for (let r = 0; r < Math.min(rows.length, 400); r++) longest = Math.max(longest, (rows[r][c] ?? "").length);
      result.push(Math.min(320, Math.max(72, longest * 7.5 + 18)));
    }
    return result;
  }, [rows, columnCount]);
  const prefix = useMemo(() => {
    const edges = new Float64Array(columnCount + 1);
    for (let i = 0; i < columnCount; i++) edges[i + 1] = edges[i] + widths[i];
    return edges;
  }, [widths, columnCount]);

  const rowH = ROW_BASE * zoom;
  const headH = HEADER_BASE * zoom;
  const gutW = GUTTER_BASE * zoom;
  const totalW = gutW + prefix[columnCount] * zoom;
  const totalH = headH + rows.length * rowH;

  const rFirst = Math.max(0, Math.floor((viewport.top - headH) / rowH) - OVERSCAN);
  const rLast = Math.min(rows.length - 1, Math.floor((viewport.top + viewport.height - headH) / rowH) + OVERSCAN);
  const cFirst = (() => {
    const x = Math.max(0, (viewport.left - gutW) / zoom);
    let low = 0; let high = columnCount - 1;
    while (low < high) { const mid = Math.ceil((low + high) / 2); if (prefix[mid] <= x) low = mid; else high = mid - 1; }
    return Math.max(0, low - 3);
  })();
  const cLast = (() => {
    const x = Math.max(0, (viewport.left + viewport.width - gutW) / zoom);
    let low = 0; let high = columnCount - 1;
    while (low < high) { const mid = Math.ceil((low + high) / 2); if (prefix[mid] <= x) low = mid; else high = mid - 1; }
    return Math.min(columnCount - 1, low + 3);
  })();

  const changeZoom = (next: number) => setZoom(clampZoom(next));

  const cells = [];
  for (let c = cFirst; c <= cLast; c++) {
    cells.push(
      <div key={`h${c}`} className="xg-head-cell" style={{ left: gutW + prefix[c] * zoom, top: viewport.top, width: widths[c] * zoom, height: headH, fontSize: 12 * zoom }}>
        {columnLabel(c + 1)}
      </div>,
    );
  }
  for (let r = rFirst; r <= rLast; r++) {
    const top = headH + r * rowH;
    cells.push(
      <div key={`g${r}`} className={"xg-gutter-cell" + (selected?.row === r ? " is-active" : "")} style={{ left: viewport.left, top, width: gutW, height: rowH, fontSize: 11 * zoom }}>
        {(r + 1).toLocaleString("th-TH")}
      </div>,
    );
    for (let c = cFirst; c <= cLast; c++) {
      const text = rows[r][c] ?? "";
      const isSelected = selected?.row === r && selected?.col === c;
      cells.push(
        <div
          key={`${r}:${c}`}
          className={"xg-cell" + (isSelected ? " is-selected" : "") + (r === 0 ? " is-header-row" : "")}
          style={{ left: gutW + prefix[c] * zoom, top, width: widths[c] * zoom, height: rowH, fontSize: 12.5 * zoom, fontWeight: r === 0 ? 600 : 400, whiteSpace: "nowrap" }}
          title={text}
          onPointerDown={() => setSelected({ row: r, col: c })}
        >
          {text}
        </div>,
      );
    }
  }

  const selectedAddress = selected ? `${columnLabel(selected.col + 1)}${selected.row + 1}` : "";
  const selectedText = selected ? rows[selected.row]?.[selected.col] ?? "" : "";

  return (
    <section className="xg-root">
      <div className="xg-toolbar">
        <strong className="xg-title">ตารางข้อมูล</strong>
        <div className="xg-zoom" role="toolbar" aria-label="ขนาดการแสดงผลตาราง">
          <button type="button" onClick={() => changeZoom(zoom - ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก">−</button>
          <button type="button" onClick={() => changeZoom(1)} aria-label="รีเซ็ตเป็น 100%">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => changeZoom(zoom + ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="ซูมเข้า">+</button>
        </div>
      </div>
      <div className="xg-formula">
        <span className="xg-address">{selectedAddress || "—"}</span>
        <span className="xg-formula-value">{selectedText}</span>
      </div>
      <div
        className="xg-scroll"
        ref={scrollRef}
        tabIndex={0}
        onScroll={(event) => {
          const el = event.currentTarget;
          setViewport({ top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight });
        }}
        onWheel={(event) => {
          if (!(event.ctrlKey || event.metaKey)) return;
          event.preventDefault();
          changeZoom(zoom * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
        }}
        aria-label="ตารางข้อมูล CSV เลื่อนได้อิสระทั้งแนวตั้งและแนวนอน"
      >
        <div className="xg-canvas" style={{ width: totalW, height: totalH }}>
          {cells}
          <div className="xg-corner" style={{ left: viewport.left, top: viewport.top, width: gutW, height: headH }} />
        </div>
      </div>
      <div className="xg-status">
        <span>{rows.length.toLocaleString("th-TH")} แถว · {columnCount.toLocaleString("th-TH")} คอลัมน์</span>
        <span>ลูกกลิ้ง + Ctrl เพื่อซูม</span>
      </div>
    </section>
  );
}
