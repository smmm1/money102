import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, ReactElement } from "react";
import { flushSync } from "react-dom";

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
  f?: string;
};
type SheetRow = { number: number; cells: CellView[]; h?: number };
type WorkerResponse =
  | { type: "loaded"; sheets: SheetData[] }
  | { type: "rows"; requestId: number; rows: SheetRow[]; widths: number[] }
  | { type: "meta"; requestId: number; heights: [number, number][]; freeze: { rows: number; cols: number } }
  | { type: "search"; requestId: number; matches: [number, number][]; truncated: boolean }
  | { type: "error"; requestId?: number; error: string };

// Base sizes at 100%. Everything is multiplied by the zoom level.
const ROW_BASE = 22;
const HEADER_BASE = 24;
const GUTTER_BASE = 52;
const DEFAULT_COLUMN_BASE = 88;
const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.2;
const CHUNK_ROWS = 160;
const OVERSCAN_ROWS = 30;
const OVERSCAN_COLS = 4;

const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));

type Props = { src: string; file?: Blob; initialSheetName?: string; initialRowNumber?: number };

type PendingRows = { sheet: number; epoch: number; start: number; end: number };

export default function ExcelPreview({ src, file, initialSheetName, initialRowNumber }: Props) {
  const workerRef = useRef<Worker | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsCache = useRef(new Map<number, SheetRow>());
  const pendingRequests = useRef(new Map<number, PendingRows>());
  const pendingRanges = useRef(new Set<string>());
  const pendingOther = useRef(new Map<number, { kind: "meta" | "search"; epoch: number }>());
  const epochRef = useRef(0);
  const requestIdRef = useRef(0);
  const activeRef = useRef(0);
  const zoomRef = useRef(1);
  const zoomAnchorRef = useRef<number | null>(null);
  const pendingScrollRow = useRef<number | null>(
    initialRowNumber && Number.isFinite(initialRowNumber) && initialRowNumber > 0 ? initialRowNumber : null,
  );

  const [sheets, setSheets] = useState<SheetData[]>([]);
  const [activeSheet, setActiveSheet] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [rowError, setRowError] = useState("");
  const [widths, setWidths] = useState<number[]>([]);
  const [customHeights, setCustomHeights] = useState<Map<number, number>>(new Map());
  const [freeze, setFreeze] = useState({ rows: 0, cols: 0 });
  const [cacheVersion, setCacheVersion] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<{ row: number; col: number } | null>(null);
  const [widthOverrides, setWidthOverrides] = useState<Record<number, number>>({});
  const resizeRef = useRef<{ col: number; startX: number; startWidth: number } | null>(null);
  const [viewport, setViewport] = useState({ top: 0, left: 0, width: 0, height: 0 });
  const [searchText, setSearchText] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [searchMatches, setSearchMatches] = useState<[number, number][]>([]);
  const [searchIndex, setSearchIndex] = useState(-1);
  const [searchTruncated, setSearchTruncated] = useState(false);
  const [searching, setSearching] = useState(false);

  activeRef.current = activeSheet;
  zoomRef.current = zoom;

  const current = sheets[activeSheet];
  const columnCount = current?.columnCount || 0;
  const rowCount = current?.rowCount || 0;

  // Cumulative column edges at 100%, so any column's position is a single lookup.
  const prefix = useMemo(() => {
    const edges = new Float64Array(columnCount + 1);
    for (let i = 0; i < columnCount; i++) edges[i + 1] = edges[i] + (widthOverrides[i] ?? widths[i] ?? DEFAULT_COLUMN_BASE);
    return edges;
  }, [widths, widthOverrides, columnCount]);

  // Row geometry: rows with an explicit Excel height are listed; all others use the default.
  const rowLayout = useMemo(() => {
    const entries = Array.from(customHeights.entries()).sort((a, b) => a[0] - b[0]);
    const numbers = entries.map(([row]) => row);
    const cumulative = new Float64Array(entries.length + 1);
    entries.forEach(([, height], i) => { cumulative[i + 1] = cumulative[i] + (height - ROW_BASE); });
    // Number of listed rows strictly before row r.
    const countBefore = (r: number) => {
      let low = 0; let high = numbers.length;
      while (low < high) { const mid = (low + high) >> 1; if (numbers[mid] < r) low = mid + 1; else high = mid; }
      return low;
    };
    // Top of row r in 100% pixels, measured below the header.
    const topOf = (r: number) => (r - 1) * ROW_BASE + cumulative[countBefore(r)];
    const heightOf = (r: number) => customHeights.get(r) ?? ROW_BASE;
    // Row that contains the 100% pixel y (below the header).
    const rowAt = (y: number) => {
      let low = 1; let high = Math.max(1, rowCount);
      while (low < high) {
        const mid = Math.ceil((low + high) / 2);
        if (topOf(mid) <= y) low = mid; else high = mid - 1;
      }
      return low;
    };
    return { topOf, heightOf, rowAt, totalHeight: rowCount ? topOf(rowCount) + heightOf(rowCount) : 0 };
  }, [customHeights, rowCount]);

  const headH = HEADER_BASE * zoom;
  const gutW = GUTTER_BASE * zoom;
  const totalW = gutW + (prefix[columnCount] || 0) * zoom;
  const totalH = headH + rowLayout.totalHeight * zoom;

  // Load the workbook in a worker (parsing never blocks the page).
  useEffect(() => {
    let cancelled = false;
    const worker = new Worker(new URL("./excel-preview.worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    setLoading(true);
    setError("");
    setSheets([]);
    setActiveSheet(0);

    worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
      if (cancelled) return;
      const message = event.data;
      if (message.type === "loaded") {
        setSheets(message.sheets);
        setLoading(false);
      } else if (message.type === "rows") {
        const meta = pendingRequests.current.get(message.requestId);
        if (!meta) return;
        pendingRequests.current.delete(message.requestId);
        pendingRanges.current.delete(`${meta.epoch}:${meta.start}:${meta.end}`);
        // Responses for a sheet the person has already left are dropped.
        if (meta.epoch !== epochRef.current || meta.sheet !== activeRef.current) return;
        for (const row of message.rows) rowsCache.current.set(row.number, row);
        setWidths(message.widths);
        setRowError("");
        setCacheVersion((value) => value + 1);
      } else if (message.type === "meta") {
        const meta = pendingOther.current.get(message.requestId);
        pendingOther.current.delete(message.requestId);
        if (!meta || meta.epoch !== epochRef.current) return;
        setCustomHeights(new Map(message.heights));
        setFreeze(message.freeze);
      } else if (message.type === "search") {
        const meta = pendingOther.current.get(message.requestId);
        pendingOther.current.delete(message.requestId);
        if (!meta || meta.epoch !== epochRef.current) return;
        setSearching(false);
        setSearchMatches(message.matches);
        setSearchTruncated(message.truncated);
        setSearchIndex(message.matches.length ? 0 : -1);
      } else if (message.type === "error") {
        if (message.requestId === undefined) {
          setError(message.error);
          setLoading(false);
        } else {
          pendingRequests.current.delete(message.requestId);
          pendingOther.current.delete(message.requestId);
          setSearching(false);
          setRowError(message.error);
        }
      }
    };
    worker.onerror = (event) => {
      if (cancelled) return;
      setError(event.message || "ตัวอ่าน Excel ทำงานผิดพลาด");
      setLoading(false);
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

  // Pick the starting sheet once the workbook is known.
  useEffect(() => {
    if (!sheets.length) return;
    const index = initialSheetName
      ? sheets.findIndex((sheet) => sheet.name.toLocaleLowerCase() === initialSheetName.toLocaleLowerCase())
      : 0;
    setActiveSheet(index >= 0 ? index : 0);
  }, [sheets, initialSheetName]);

  // A new sheet starts with an empty cache, so rows from the old sheet can never show up.
  useEffect(() => {
    epochRef.current += 1;
    rowsCache.current.clear();
    pendingRequests.current.clear();
    pendingRanges.current.clear();
    pendingOther.current.clear();
    setWidths([]);
    setWidthOverrides({});
    setCustomHeights(new Map());
    setFreeze({ rows: 0, cols: 0 });
    setSelected(null);
    setRowError("");
    setSearchMatches([]);
    setSearchIndex(-1);
    setSearchTruncated(false);
    setSearching(false);
    setCacheVersion((value) => value + 1);
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = 0;
      el.scrollLeft = 0;
      setViewport({ top: 0, left: 0, width: el.clientWidth, height: el.clientHeight });
    }
    const worker = workerRef.current;
    if (worker && sheets.length) {
      const requestId = ++requestIdRef.current;
      pendingOther.current.set(requestId, { kind: "meta", epoch: epochRef.current });
      worker.postMessage({ type: "meta", requestId, sheetIndex: activeSheet });
    }
  }, [activeSheet, sheets.length]);

  // Keep the viewport state in step with the scroll box, including when the window resizes.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const sync = () => setViewport({ top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight });
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(sync);
    observer.observe(el);
    return () => observer.disconnect();
  }, [loading, error, sheets.length]);

  // Visible row range (1-based, with a little overscan).
  const rFirst = rowCount ? Math.max(1, rowLayout.rowAt(Math.max(0, (viewport.top - headH) / zoom)) - OVERSCAN_ROWS) : 0;
  const rLast = rowCount ? Math.min(rowCount, rowLayout.rowAt(Math.max(0, (viewport.top + viewport.height - headH) / zoom)) + OVERSCAN_ROWS) : 0;

  // Visible column range, found by searching the column edges.
  const columnAt = useCallback((baseX: number) => {
    let low = 0;
    let high = columnCount - 1;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (prefix[mid] <= baseX) low = mid;
      else high = mid - 1;
    }
    return low;
  }, [prefix, columnCount]);
  const cFirst = columnCount ? Math.max(0, columnAt(Math.max(0, (viewport.left - gutW) / zoom)) - OVERSCAN_COLS) : 0;
  const cLast = columnCount ? Math.min(columnCount - 1, columnAt(Math.max(0, (viewport.left + viewport.width - gutW) / zoom)) + OVERSCAN_COLS) : -1;

  // Fetch any visible rows we do not have yet, in chunks.
  useEffect(() => {
    const worker = workerRef.current;
    if (loading || !worker || !rowCount || rLast < rFirst) return;
    const requestRange = (start: number, end: number) => {
      for (let s = start; s <= end; s += CHUNK_ROWS) {
        const e = Math.min(end, s + CHUNK_ROWS - 1);
        const key = `${epochRef.current}:${s}:${e}`;
        if (pendingRanges.current.has(key)) continue;
        const requestId = ++requestIdRef.current;
        pendingRanges.current.add(key);
        pendingRequests.current.set(requestId, { sheet: activeRef.current, epoch: epochRef.current, start: s, end: e });
        worker.postMessage({ type: "rows", requestId, sheetIndex: activeRef.current, startRow: s, endRow: e });
      }
    };
    // Frozen rows are always on screen, so they are loaded even when scrolled away.
    const frozenRows = Math.min(freeze.rows, rowCount);
    if (frozenRows > 0) {
      const missingFrozen = [];
      for (let r = 1; r <= frozenRows; r++) if (!rowsCache.current.has(r)) missingFrozen.push(r);
      if (missingFrozen.length) requestRange(1, frozenRows);
    }
    let runStart: number | null = null;
    for (let r = rFirst; r <= rLast + 1; r++) {
      const missing = r <= rLast && !rowsCache.current.has(r);
      if (missing && runStart === null) runStart = r;
      if (!missing && runStart !== null) {
        requestRange(runStart, r - 1);
        runStart = null;
      }
    }
  }, [rFirst, rLast, loading, rowCount, activeSheet, cacheVersion, freeze.rows]);

  // Open at the row from the search result, if one was given.
  useEffect(() => {
    const target = pendingScrollRow.current;
    const el = scrollRef.current;
    if (loading || !el || target === null || !rowCount) return;
    pendingScrollRow.current = null;
    const row = Math.min(rowCount, target);
    el.scrollTop = Math.max(0, headH + rowLayout.topOf(row) * zoom - el.clientHeight / 3);
    setSelected({ row, col: 0 });
  }, [loading, rowCount, activeSheet, rowLayout]);

  // Keep the zoom centred where the person was looking.
  useLayoutEffect(() => {
    const ratio = zoomAnchorRef.current;
    const el = scrollRef.current;
    if (ratio === null || !el) return;
    zoomAnchorRef.current = null;
    el.scrollTop *= ratio;
    el.scrollLeft *= ratio;
    setViewport({ top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight });
  }, [zoom]);

  const changeZoom = useCallback((next: number) => {
    const clamped = clampZoom(next);
    if (clamped === zoomRef.current) return;
    zoomAnchorRef.current = clamped / zoomRef.current;
    setZoom(clamped);
  }, []);

  // Ctrl/⌘ + wheel zooms the grid. Non-passive so the browser page zoom does not fire.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      changeZoom(zoomRef.current * (event.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [changeZoom, loading, sheets.length]);

  const fitWidth = () => {
    const el = scrollRef.current;
    if (!el || !columnCount) return;
    changeZoom((el.clientWidth - 2) / (GUTTER_BASE + (prefix[columnCount] || 0)));
  };

  const scrollCellIntoView = (row: number, col: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const top = headH + rowLayout.topOf(row) * zoom;
    const bottom = top + rowLayout.heightOf(row) * zoom;
    if (top < el.scrollTop + headH) el.scrollTop = top - headH;
    else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight;
    const left = gutW + (prefix[col] || 0) * zoom;
    const right = gutW + (prefix[col + 1] || 0) * zoom;
    if (left < el.scrollLeft + gutW) el.scrollLeft = left - gutW;
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
  };

  const jumpTo = (row: number, col: number) => {
    setSelected({ row, col });
    scrollCellIntoView(row, col);
  };

  const runSearch = () => {
    const worker = workerRef.current;
    const query = searchText.trim();
    if (!worker || !query) {
      setSearchMatches([]);
      setSearchIndex(-1);
      setSearchTruncated(false);
      return;
    }
    const requestId = ++requestIdRef.current;
    pendingOther.current.set(requestId, { kind: "search", epoch: epochRef.current });
    setActiveQuery(query);
    setSearching(true);
    worker.postMessage({ type: "search", requestId, sheetIndex: activeSheet, query });
  };

  const stepSearch = (direction: 1 | -1) => {
    if (!searchMatches.length) return;
    const next = (searchIndex + direction + searchMatches.length) % searchMatches.length;
    setSearchIndex(next);
    const [row, col] = searchMatches[next];
    jumpTo(row, col - 1);
  };

  // Jump to the first result as soon as the search comes back.
  useEffect(() => {
    if (searchIndex < 0 || !searchMatches.length) return;
    const [row, col] = searchMatches[searchIndex];
    jumpTo(row, col - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchMatches]);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (!selected || !rowCount) return;
    const page = Math.max(1, Math.floor((viewport.height - headH) / (ROW_BASE * zoom)) - 1);
    let { row, col } = selected;
    switch (event.key) {
      case "ArrowDown": row += 1; break;
      case "ArrowUp": row -= 1; break;
      case "ArrowRight": col += 1; break;
      case "ArrowLeft": col -= 1; break;
      case "PageDown": row += page; break;
      case "PageUp": row -= page; break;
      case "Home": col = 0; break;
      case "End": col = Math.max(0, columnCount - 1); break;
      default: return;
    }
    event.preventDefault();
    row = Math.min(rowCount, Math.max(1, row));
    col = Math.min(Math.max(0, columnCount - 1), Math.max(0, col));
    setSelected({ row, col });
    scrollCellIntoView(row, col);
  };

  if (loading) return <div className="preview-placeholder"><strong>กำลังอ่านสมุดงาน Excel…</strong><p>กำลังประมวลผลในพื้นหลัง ไฟล์ใหญ่อาจใช้เวลาสักครู่</p></div>;
  if (error) return <div className="preview-placeholder"><strong>เปิดไฟล์ Excel ไม่สำเร็จ</strong><p>{error}</p><small>ไฟล์ต้นฉบับยังปลอดภัยและดาวน์โหลดได้</small></div>;
  if (!sheets.length) return <div className="preview-placeholder"><strong>ไม่พบแผ่นงานในไฟล์นี้</strong><p>ไฟล์อาจไม่มีข้อมูลให้แสดง</p></div>;

  // Build the visible cells. Frozen rows and columns are drawn again at fixed positions on top of the scrolling grid.
  const frozenRows = Math.min(freeze.rows, rowCount);
  const frozenCols = Math.min(freeze.cols, columnCount);
  const frozenRowTop = (r: number) => viewport.top + headH + (rowLayout.topOf(r) - rowLayout.topOf(1)) * zoom;
  const frozenColLeft = (c: number) => viewport.left + gutW + ((prefix[c] || 0) - (prefix[0] || 0)) * zoom;
  const normalLeft = (c: number) => gutW + (prefix[c] || 0) * zoom;
  const normalTop = (r: number) => headH + rowLayout.topOf(r) * zoom;
  const matchSet = new Set(searchMatches.map(([row, col]) => `${row}:${col - 1}`));

  const drawCell = (r: number, c: number, left: number, top: number, stuck: "" | "is-frozen-row" | "is-frozen-col" | "is-frozen-corner"): ReactElement | null => {
    const row = rowsCache.current.get(r);
    const cell = row?.cells[c];
    if (cell?.skip) return null;
    const span = Math.max(1, cell?.span ?? 1);
    const rowSpan = Math.max(1, cell?.rowSpan ?? 1);
    const width = ((prefix[Math.min(columnCount, c + span)] || 0) - (prefix[c] || 0)) * zoom;
    const height = rowLayout.heightOf(r) * zoom * rowSpan;
    const isSelected = selected?.row === r && selected?.col === c;
    const isMatch = matchSet.has(`${r}:${c}`);
    const text = cell?.t ?? "";
    const numeric = /^[-+(]?[\d.,]+%?\)?$/.test(text.trim()) && text.trim() !== "";
    const align = cell?.h ?? (numeric ? "right" : "left");
    const style: CSSProperties = {
      left,
      top,
      width,
      height,
      background: cell?.bg ?? "#fff",
      color: cell?.c ?? "#16202c",
      fontWeight: cell?.b ? 700 : 400,
      fontStyle: cell?.i ? "italic" : "normal",
      textDecoration: cell?.u ? "underline" : "none",
      textAlign: align,
      fontSize: (cell?.fs ?? 11) * 1.2 * zoom,
      whiteSpace: cell?.w ? "normal" : "nowrap",
    };
    return (
      <div
        key={`${stuck}${r}:${c}`}
        className={"xg-cell" + (cell?.bd ? " has-border" : "") + (isSelected ? " is-selected" : "") + (isMatch ? " is-match" : "") + (stuck ? " is-frozen " + stuck : "")}
        style={style}
        onPointerDown={() => {
          setSelected({ row: r, col: c });
          scrollRef.current?.focus({ preventScroll: true });
        }}
        title={text}
      >
        {text}
      </div>
    );
  };

  const visibleRows: ReactElement[] = [];
  const visibleHeaders: ReactElement[] = [];
  const visibleGutter: ReactElement[] = [];
  const headerCell = (c: number, left: number, stuck: string) => {
    const width = (widthOverrides[c] ?? widths[c] ?? DEFAULT_COLUMN_BASE) * zoom;
    return (
      <div key={`h${stuck}${c}`} className={"xg-head-cell" + (stuck ? " is-frozen" : "")} style={{ left, top: stuck === "col" || stuck === "corner" ? viewport.top : viewport.top, width, height: headH, fontSize: 12 * zoom }}>
        {columnLabel(c + 1)}
        <span
          className="xg-resize"
          role="separator"
          aria-orientation="vertical"
          aria-label={`ปรับความกว้างคอลัมน์ ${columnLabel(c + 1)}`}
          onPointerDown={(event) => {
            event.preventDefault();
            event.stopPropagation();
            resizeRef.current = { col: c, startX: event.clientX, startWidth: widthOverrides[c] ?? widths[c] ?? DEFAULT_COLUMN_BASE };
            event.currentTarget.setPointerCapture(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = resizeRef.current;
            if (!drag) return;
            const next = Math.max(24, Math.round(drag.startWidth + (event.clientX - drag.startX) / zoom));
            setWidthOverrides((value) => ({ ...value, [drag.col]: next }));
          }}
          onPointerUp={() => { resizeRef.current = null; }}
          onPointerCancel={() => { resizeRef.current = null; }}
          onDoubleClick={() => setWidthOverrides((value) => { const next = { ...value }; delete next[c]; return next; })}
        />
      </div>
    );
  };

  // Column headers: the scrolling ones, then the frozen ones pinned to the left edge.
  for (let c = Math.max(0, cFirst); c <= cLast; c++) {
    if (c < frozenCols) continue;
    visibleHeaders.push(headerCell(c, normalLeft(c), ""));
  }
  for (let c = 0; c < frozenCols; c++) visibleHeaders.push(headerCell(c, frozenColLeft(c), "col"));

  // Scrolling rows.
  for (let r = rFirst; r <= rLast; r++) {
    if (r <= frozenRows) continue;
    const top = normalTop(r);
    visibleGutter.push(
      <div key={`g${r}`} className={"xg-gutter-cell" + (selected?.row === r ? " is-active" : "")} style={{ left: viewport.left, top, width: gutW, height: rowLayout.heightOf(r) * zoom, fontSize: 11 * zoom }}>
        {r.toLocaleString("th-TH")}
      </div>,
    );
    for (let c = Math.max(0, cFirst - 8); c <= cLast && c < columnCount; c++) {
      if (c < frozenCols) continue;
      const cell = drawCell(r, c, normalLeft(c), top, "");
      if (cell) visibleRows.push(cell);
    }
  }

  // Frozen rows: pinned under the header, across every visible column.
  for (let r = 1; r <= frozenRows; r++) {
    const top = frozenRowTop(r);
    visibleGutter.push(
      <div key={`fg${r}`} className={"xg-gutter-cell is-frozen" + (selected?.row === r ? " is-active" : "")} style={{ left: viewport.left, top, width: gutW, height: rowLayout.heightOf(r) * zoom, fontSize: 11 * zoom }}>
        {r.toLocaleString("th-TH")}
      </div>,
    );
    for (let c = Math.max(0, cFirst - 8); c <= cLast && c < columnCount; c++) {
      if (c < frozenCols) continue;
      const cell = drawCell(r, c, normalLeft(c), top, "is-frozen-row");
      if (cell) visibleRows.push(cell);
    }
    // Frozen columns in this frozen row: corner of both freezes.
    for (let c = 0; c < frozenCols; c++) {
      const cell = drawCell(r, c, frozenColLeft(c), top, "is-frozen-corner");
      if (cell) visibleRows.push(cell);
    }
  }

  // Frozen columns for the scrolling rows, pinned to the left edge.
  for (let r = Math.max(rFirst, frozenRows + 1); r <= rLast; r++) {
    const top = normalTop(r);
    for (let c = 0; c < frozenCols; c++) {
      const cell = drawCell(r, c, frozenColLeft(c), top, "is-frozen-col");
      if (cell) visibleRows.push(cell);
    }
  }

  const selectedCell = selected ? rowsCache.current.get(selected.row)?.cells[selected.col] : undefined;
  const selectedText = selectedCell?.f ? `=${selectedCell.f}` : selectedCell?.t ?? "";
  const selectedAddress = selected ? `${columnLabel(selected.col + 1)}${selected.row}` : "";
  const shownFirst = rowCount ? rFirst : 0;
  const shownLast = rowCount ? rLast : 0;

  return <section className="xg-root" ref={rootRef}>
    <div className="xg-toolbar">
      <div className="xg-sheet-tabs" role="tablist" aria-label="แผ่นงาน Excel">
        {sheets.map((sheet, index) => <button key={sheet.name} type="button" role="tab" aria-selected={activeSheet === index} className={activeSheet === index ? "active" : ""} onClick={() => setActiveSheet(index)}>{sheet.name}</button>)}
      </div>
      <div className="xg-tools">
        <form className="xg-search" role="search" onSubmit={(event) => { event.preventDefault(); runSearch(); }}>
          <input
            type="search"
            value={searchText}
            onChange={(event) => setSearchText(event.target.value)}
            placeholder="ค้นหาในแผ่นงาน"
            aria-label="ค้นหาในแผ่นงานนี้"
            onKeyDown={(event) => {
              if (event.key === "Enter" && searchMatches.length && searchText.trim() === activeQuery) {
                event.preventDefault();
                stepSearch(event.shiftKey ? -1 : 1);
              }
            }}
          />
          <button type="submit" disabled={searching}>{searching ? "กำลังค้นหา…" : "ค้นหา"}</button>
          {searchMatches.length > 0 && <>
            <button type="button" onClick={() => stepSearch(-1)} aria-label="ผลลัพธ์ก่อนหน้า">‹</button>
            <span className="xg-search-count">{searchIndex + 1}/{searchMatches.length.toLocaleString("th-TH")}{searchTruncated ? "+" : ""}</span>
            <button type="button" onClick={() => stepSearch(1)} aria-label="ผลลัพธ์ถัดไป">›</button>
          </>}
          {searchMatches.length === 0 && !searching && searchText.trim() && <span className="xg-search-count">ไม่พบ</span>}
        </form>
        <div className="xg-zoom" role="toolbar" aria-label="ขนาดการแสดงผลตาราง">
          <button type="button" onClick={() => changeZoom(zoom - ZOOM_STEP)} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก">−</button>
          <button type="button" onClick={() => changeZoom(1)} aria-label="รีเซ็ตเป็น 100%">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => changeZoom(zoom + ZOOM_STEP)} disabled={zoom >= ZOOM_MAX} aria-label="ซูมเข้า">+</button>
          <button type="button" onClick={fitWidth}>พอดีความกว้าง</button>
        </div>
      </div>
    </div>
    <div className="xg-formula">
      <span className="xg-address">{selectedAddress || "—"}</span>
      <span className="xg-formula-value">{selectedText}</span>
    </div>
    <div className="xg-scroll" ref={scrollRef} tabIndex={0} onScroll={(event) => {
      const el = event.currentTarget;
      // Commit synchronously: the pinned headers and row numbers are placed from this position,
      // so a late update lets them drift behind the cells while scrolling.
      const next = { top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight };
      flushSync(() => setViewport(next));
    }} onKeyDown={onKeyDown} aria-label="ตารางตัวอย่าง Excel เลื่อนได้อิสระทั้งแนวตั้งและแนวนอน">
      <div className="xg-canvas" style={{ width: totalW, height: totalH }}>
        {visibleRows}
        {visibleGutter}
        {visibleHeaders}
        <div className="xg-corner" style={{ left: viewport.left, top: viewport.top, width: gutW, height: headH }} />
      </div>
      {rowError && <div className="xg-row-error" role="alert">{rowError}</div>}
    </div>
    <div className="xg-status">
      <span>แถว {shownFirst.toLocaleString("th-TH")}–{shownLast.toLocaleString("th-TH")} จาก {rowCount.toLocaleString("th-TH")} · {columnCount.toLocaleString("th-TH")} คอลัมน์</span>
      <span>ลูกกลิ้ง + Ctrl เพื่อซูม · ลูกศรเพื่อเลือกเซลล์ · Enter ค้นหาต่อ</span>
    </div>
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
