import { useEffect, useMemo, useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import CsvGrid from "./CsvGrid";

export function fileExtension(name: string): string {
  return name.trim().split(".").pop()?.toLowerCase() || "";
}

export function parseCsvRows(input: string): string[][] {
  const source = input.replace(/^\uFEFF/, "");
  const candidates = [",", ";", "\t", "|"];
  let delimiter = ",";
  let bestScore = 0;
  const firstLine = source.split(/\r\n|\n|\r/, 1)[0] || "";
  for (const candidate of candidates) {
    let count = 0;
    let quoted = false;
    for (let i = 0; i < firstLine.length; i++) {
      if (firstLine[i] === '"' && firstLine[i + 1] === '"' && quoted) i++;
      else if (firstLine[i] === '"') quoted = !quoted;
      else if (firstLine[i] === candidate && !quoted) count++;
    }
    if (count > bestScore) { bestScore = count; delimiter = candidate; }
  }
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (char === '"' && quoted && source[i + 1] === '"') { cell += '"'; i++; }
    else if (char === '"') quoted = !quoted;
    else if (char === delimiter && !quoted) { row.push(cell); cell = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && source[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((value) => value.length)) rows.push(row);
      row = [];
    } else cell += char;
  }
  row.push(cell);
  if (row.some((value) => value.length)) rows.push(row);
  return rows;
}

export async function readTextBlob(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes.subarray(2));
  return new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
}

const MAX_TEXT_LINES = 20_000;

export function TextPreview({ name, text, rows }: { name: string; text: string; rows: string[][] }): ReactNode {
  const extension = fileExtension(name);
  if (extension === "csv" || extension === "tsv") return <CsvGrid rows={rows} />;
  if (extension === "md") return <article className="markdown-preview">{text.split("\n").map((line, index) => line.startsWith("# ") ? <h2 key={index}>{line.slice(2)}</h2> : line.startsWith("## ") ? <h3 key={index}>{line.slice(3)}</h3> : <p key={index}>{line}</p>)}</article>;
  return <TextView text={text} />;
}

// Splits a line into plain text and <mark> pieces for every case-insensitive match of the query.
function highlightLine(line: string, query: string): ReactNode {
  if (!query) return line || " ";
  const lower = line.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let start = 0;
  let found = lower.indexOf(query);
  while (found !== -1) {
    if (found > start) parts.push(line.slice(start, found));
    parts.push(<mark key={found} className="txt-hit">{line.slice(found, found + query.length)}</mark>);
    start = found + query.length;
    found = lower.indexOf(query, start);
  }
  if (start < line.length) parts.push(line.slice(start));
  return parts.length ? parts : " ";
}

// Plain text with line numbers, a word-wrap switch and a search that highlights matches.
function TextView({ text }: { text: string }) {
  const [wrap, setWrap] = useState(false);
  const [search, setSearch] = useState("");
  const [current, setCurrent] = useState(0);
  const searchRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => text.split(/\r\n|\n|\r/), [text]);
  const shown = lines.length > MAX_TEXT_LINES ? lines.slice(0, MAX_TEXT_LINES) : lines;
  const query = search.trim().toLocaleLowerCase();
  // Indexes of the lines that contain the query; the count is shown and stepped through.
  const hitLines = useMemo(() => {
    if (!query) return [] as number[];
    const hits: number[] = [];
    for (let index = 0; index < shown.length; index++) {
      if (shown[index].toLocaleLowerCase().includes(query)) hits.push(index);
    }
    return hits;
  }, [query, shown]);
  const safeCurrent = hitLines.length ? Math.min(current, hitLines.length - 1) : -1;
  const activeLine = safeCurrent >= 0 ? hitLines[safeCurrent] : -1;

  // Ctrl/⌘+F jumps to this search box instead of the browser's own find bar.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // Keep the active match on screen.
  useEffect(() => {
    if (activeLine < 0) return;
    bodyRef.current?.querySelector<HTMLElement>(`[data-line="${activeLine}"]`)?.scrollIntoView({ block: "center" });
  }, [activeLine]);

  const step = (direction: 1 | -1) => {
    if (!hitLines.length) return;
    setCurrent((value) => (value + direction + hitLines.length) % hitLines.length);
  };

  return <section className="txt-view">
    <div className="txt-toolbar">
      <span>{lines.length.toLocaleString("th-TH")} บรรทัด</span>
      <form className="txt-search" role="search" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); step(1); }}>
        <input
          ref={searchRef}
          type="search"
          value={search}
          onChange={(event) => { setSearch(event.target.value); setCurrent(0); }}
          onKeyDown={(event) => { if (event.key === "Escape") { setSearch(""); setCurrent(0); } }}
          placeholder="ค้นหาในไฟล์"
          aria-label="ค้นหาในไฟล์ข้อความ"
        />
        {query && <span className="txt-count">{hitLines.length ? `พบ ${hitLines.length.toLocaleString("th-TH")} บรรทัด (${(safeCurrent + 1).toLocaleString("th-TH")}/${hitLines.length.toLocaleString("th-TH")})` : "ไม่พบ"}</span>}
        {hitLines.length > 0 && <>
          <button type="button" onClick={() => step(-1)} aria-label="บรรทัดที่พบก่อนหน้า">‹</button>
          <button type="button" onClick={() => step(1)} aria-label="บรรทัดที่พบถัดไป">›</button>
        </>}
      </form>
      <button type="button" aria-pressed={wrap} onClick={() => setWrap((value) => !value)}>{wrap ? "ปิดการตัดบรรทัด" : "ตัดบรรทัด"}</button>
    </div>
    <div className={"txt-body" + (wrap ? " is-wrap" : "")} tabIndex={0} ref={bodyRef}>
      {shown.map((line, index) => <div key={index} data-line={index} className={"txt-line" + (index === activeLine ? " is-active-hit" : "")}><span className="txt-no">{(index + 1).toLocaleString("th-TH")}</span><span className="txt-code">{highlightLine(line, query)}</span></div>)}
    </div>
    {lines.length > MAX_TEXT_LINES && <small className="csv-preview-limit">แสดง {MAX_TEXT_LINES.toLocaleString("th-TH")} บรรทัดแรก · ดาวน์โหลดไฟล์ต้นฉบับเพื่อดูทั้งหมด</small>}
  </section>;
}
