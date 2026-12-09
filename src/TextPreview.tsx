import type { ReactNode } from "react";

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

export function TextPreview({ name, text, rows }: { name: string; text: string; rows: string[][] }): ReactNode {
  const extension = fileExtension(name);
  if (extension === "csv" || extension === "tsv") return <div className="csv-preview">
    <div className="csv-toolbar"><strong>ตารางข้อมูล</strong><span>{Math.max(0, rows.length - 1).toLocaleString("th-TH")} แถว · {rows[0]?.length || 0} คอลัมน์</span></div>
    <div className="csv-table-wrap"><table className="csv-table"><thead><tr>{(rows[0] || []).map((cell, index) => <th key={index}>{cell || `คอลัมน์ ${index + 1}`}</th>)}</tr></thead>
      <tbody>{rows.slice(1, 501).map((row, rowIndex) => <tr key={rowIndex}>{(rows[0] || []).map((_, colIndex) => <td key={colIndex}>{row[colIndex] || ""}</td>)}</tr>)}</tbody></table></div>
    {rows.length > 501 && <small className="csv-preview-limit">แสดง 500 แถวแรกจากทั้งหมด {rows.length - 1} แถว · ดาวน์โหลดไฟล์เพื่อดูข้อมูลทั้งหมด</small>}
  </div>;
  if (extension === "md") return <article className="markdown-preview">{text.split("\n").map((line, index) => line.startsWith("# ") ? <h2 key={index}>{line.slice(2)}</h2> : line.startsWith("## ") ? <h3 key={index}>{line.slice(3)}</h3> : line.trim() ? <p key={index}>{line}</p> : <div className="markdown-space" key={index} />)}</article>;
  return <pre className="text-preview">{text}</pre>;
}
