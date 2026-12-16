import { useMemo, useState } from "react";
import type { ReactNode } from "react";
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

// Plain text with line numbers and an optional word-wrap switch.
function TextView({ text }: { text: string }) {
  const [wrap, setWrap] = useState(false);
  const lines = useMemo(() => text.split(/\r\n|\n|\r/), [text]);
  const shown = lines.length > MAX_TEXT_LINES ? lines.slice(0, MAX_TEXT_LINES) : lines;
  return <section className="txt-view">
    <div className="txt-toolbar">
      <span>{lines.length.toLocaleString("th-TH")} บรรทัด</span>
      <button type="button" aria-pressed={wrap} onClick={() => setWrap((value) => !value)}>{wrap ? "ปิดการตัดบรรทัด" : "ตัดบรรทัด"}</button>
    </div>
    <div className={"txt-body" + (wrap ? " is-wrap" : "")} tabIndex={0}>
      {shown.map((line, index) => <div key={index} className="txt-line"><span className="txt-no">{(index + 1).toLocaleString("th-TH")}</span><span className="txt-code">{line || " "}</span></div>)}
    </div>
    {lines.length > MAX_TEXT_LINES && <small className="csv-preview-limit">แสดง {MAX_TEXT_LINES.toLocaleString("th-TH")} บรรทัดแรก · ดาวน์โหลดไฟล์ต้นฉบับเพื่อดูทั้งหมด</small>}
  </section>;
}
