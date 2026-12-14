import { useEffect, useState } from "react";
import { displayableImage } from "./lib/heic";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import JSZip from "jszip";
import { Icon, kindIconName } from "./icons";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type Props = { name: string; mimeType?: string | null; kind: string; load: () => Promise<Blob> };

const IMAGE_EXT = /\.(png|jpe?g|gif|webp|bmp|avif|heic|heif)$/i;
const TEXT_EXT = /\.(txt|md|markdown|csv|tsv|json|log|xml|ya?ml)$/i;
const PDF_EXT = /\.pdf$/i;
const SHEET_EXT = /\.(xlsx|xlsm)$/i;
const DOCX_EXT = /\.docx$/i;
const ODS_EXT = /\.ods$/i;
const XLS_EXT = /\.xls$/i;
const XLS_MAX_BYTES = 10 * 1024 * 1024;
const PPTX_EXT = /\.pptx$/i;

export function isImageDoc(name: string, mimeType?: string | null) {
  return (mimeType || "").startsWith("image/") || IMAGE_EXT.test(name);
}

type ThumbKind = "image" | "pdf" | "text" | "sheet" | "docx" | "ods" | "xls" | "pptx" | "none";

function thumbKind(name: string, mimeType?: string | null): ThumbKind {
  if (isImageDoc(name, mimeType)) return "image";
  if (SHEET_EXT.test(name)) return "sheet";
  if (DOCX_EXT.test(name)) return "docx";
  if (ODS_EXT.test(name)) return "ods";
  if (XLS_EXT.test(name)) return "xls";
  if (PPTX_EXT.test(name)) return "pptx";
  if ((mimeType || "") === "application/pdf" || PDF_EXT.test(name)) return "pdf";
  if ((mimeType || "").startsWith("text/") || TEXT_EXT.test(name)) return "text";
  return "none";
}

export default function CardThumb({ name, mimeType, kind, load }: Props) {
  const mode = thumbKind(name, mimeType);
  const [url, setUrl] = useState<string | null>(null);
  const [snippet, setSnippet] = useState<string | null>(null);
  const [cells, setCells] = useState<string[][] | null>(null);

  useEffect(() => {
    if (mode === "none") return;
    let alive = true;
    let objectUrl: string | null = null;
    let pdfTask: ReturnType<typeof pdfjs.getDocument> | null = null;

    load()
      .then(async (blob) => {
        if (!alive) return;
        if (mode === "image") {
          const shown = await displayableImage(blob, name, mimeType).catch(() => blob);
          if (!alive) return;
          objectUrl = URL.createObjectURL(shown);
          setUrl(objectUrl);
        } else if (mode === "text") {
          const text = (await blob.slice(0, 2048).text()).replace(/\s+/g, " ").trim();
          if (alive) setSnippet(text.slice(0, 220));
        } else if (mode === "docx") {
          const { default: mammoth } = await import("mammoth");
          const result = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() });
          const text = result.value.replace(/\s+/g, " ").trim();
          if (alive) setSnippet(text.slice(0, 220));
        } else if (mode === "sheet") {
          const ExcelJS = await import("exceljs-hardened");
          const wb = new ExcelJS.Workbook();
          await wb.xlsx.load(await blob.arrayBuffer());
          const ws = wb.worksheets[0];
          const rows: string[][] = [];
          if (ws) {
            ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
              if (rowNumber > 6) return;
              const values: string[] = [];
              for (let c = 1; c <= 5; c++) {
                const v = row.getCell(c).text ?? "";
                values.push(v.slice(0, 24));
              }
              rows.push(values);
            });
          }
          if (alive) setCells(rows);
        } else if (mode === "ods") {
          const zip = await JSZip.loadAsync(await blob.arrayBuffer());
          const xml = await zip.file("content.xml")?.async("string");
          const rows: string[][] = [];
          if (xml) {
            const doc = new DOMParser().parseFromString(xml, "application/xml");
            const firstTable = doc.getElementsByTagName("table:table")[0];
            const trs = firstTable ? Array.from(firstTable.getElementsByTagName("table:table-row")).slice(0, 6) : [];
            for (const tr of trs) {
              const tds = Array.from(tr.children).filter((el) => el.tagName === "table:table-cell" || el.tagName === "table:covered-table-cell").slice(0, 5);
              rows.push(tds.map((td) => (td.textContent ?? "").slice(0, 24)));
            }
          }
          if (alive) setCells(rows);
        } else if (mode === "xls") {
          if (blob.size > XLS_MAX_BYTES) return;
          const XLSX = await import("@e965/xlsx");
          // sheetRows caps how much of the legacy binary is parsed for a thumbnail
          const wb = XLSX.read(await blob.arrayBuffer(), { type: "array", sheetRows: 6, cellFormula: false, cellHTML: false, cellStyles: false });
          const first = wb.SheetNames[0];
          const grid = first ? XLSX.utils.sheet_to_json<string[]>(wb.Sheets[first], { header: 1, blankrows: false, defval: "", raw: false }) : [];
          const rows = grid.slice(0, 6).map((r) => r.slice(0, 5).map((v) => String(v).slice(0, 24)));
          if (alive) setCells(rows);
        } else if (mode === "pptx") {
          const zip = await JSZip.loadAsync(await blob.arrayBuffer());
          const xml = await zip.file("ppt/slides/slide1.xml")?.async("string");
          let text = "";
          if (xml) {
            const doc = new DOMParser().parseFromString(xml, "application/xml");
            text = Array.from(doc.getElementsByTagName("a:t")).map((t) => t.textContent ?? "").join(" ");
          }
          if (alive) setSnippet(text.replace(/\s+/g, " ").trim().slice(0, 220));
        } else if (mode === "pdf") {
          pdfTask = pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) });
          const pdf = await pdfTask.promise;
          const page = await pdf.getPage(1);
          const base = page.getViewport({ scale: 1 });
          const viewport = page.getViewport({ scale: 220 / base.width });
          const canvas = document.createElement("canvas");
          canvas.width = Math.ceil(viewport.width);
          canvas.height = Math.ceil(viewport.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          await page.render({ canvasContext: ctx, viewport }).promise;
          if (alive) setUrl(canvas.toDataURL("image/jpeg", 0.85));
          await pdf.destroy();
        }
      })
      .catch(() => undefined);

    return () => {
      alive = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      pdfTask?.destroy().catch(() => undefined);
    };
    // the document identity is name + mime; load is recreated each render on purpose
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, mimeType, mode]);

  if (mode === "image" && url) return <img src={url} alt="" loading="lazy" className="v2-thumb-img" />;
  if (mode === "pdf" && url) return <img src={url} alt="" loading="lazy" className="v2-thumb-img v2-thumb-doc" />;
  if (mode === "text" && snippet) return <span className="v2-thumb-text" aria-hidden="true">{snippet}</span>;
  if ((mode === "docx" || mode === "pptx") && snippet) return <span className="v2-thumb-text" aria-hidden="true">{snippet}</span>;
  if ((mode === "sheet" || mode === "ods" || mode === "xls") && cells && cells.length) return (
    <table className="v2-thumb-sheet" aria-hidden="true"><tbody>{cells.map((row, r) => <tr key={r}>{row.map((v, c) => <td key={c}>{v}</td>)}</tr>)}</tbody></table>
  );
  return <Icon name={kindIconName(kind)} size={14} />;
}
