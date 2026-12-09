import { createRoot } from "react-dom/client";
import { TextPreview, parseCsvRows, readTextBlob } from "../src/TextPreview";
import PdfPreview from "../src/PdfPreview";
import MediaPreview from "../src/MediaPreview";
import "../src/index.css";

async function mount() {
  const names = ["03-inventory.csv", "05-readme.txt", "07-quick-guide.md", "09-folder-cover.svg", "15-project-report.docx", "01-project-brief.pdf", "17-vendor-register.tsv"];
  const blobs = await Promise.all(names.map(async (name) => {
    const response = await fetch(`/sample-files/${name}`);
    if (!response.ok) throw new Error(`Cannot load fixture: ${name}`);
    return [name, await response.blob()] as const;
  }));
  const entries = await Promise.all(blobs.map(async ([name, blob]) => [name, await readTextBlob(blob)] as const));
  const values = Object.fromEntries(entries);
  const docxBlob = blobs.find(([name]) => name.endsWith(".docx"))?.[1];
  if (!docxBlob) throw new Error("DOCX fixture missing");
  const mammoth = (await import("mammoth")).default;
  const docxHtml = (await mammoth.convertToHtml({ arrayBuffer: await docxBlob.arrayBuffer() })).value;
  const root = document.getElementById("root");
  if (!root) throw new Error("Test root missing");
  createRoot(root).render(<div style={{ padding: 16 }}>
    <h1>Document preview browser verification</h1>
    <section data-testid="csv"><h2>CSV</h2><TextPreview name="03-inventory.csv" text={values["03-inventory.csv"]} rows={parseCsvRows(values["03-inventory.csv"])} /></section>
    <section data-testid="tsv"><h2>TSV</h2><TextPreview name="17-vendor-register.tsv" text={values["17-vendor-register.tsv"]} rows={parseCsvRows(values["17-vendor-register.tsv"])} /></section>
    <section data-testid="markdown"><h2>Markdown</h2><TextPreview name="07-quick-guide.md" text={values["07-quick-guide.md"]} rows={[]} /></section>
    <section data-testid="text"><h2>TXT</h2><TextPreview name="05-readme.txt" text={values["05-readme.txt"]} rows={[]} /></section>
    <section data-testid="docx"><h2>DOCX</h2><article className="word-preview" dangerouslySetInnerHTML={{ __html: docxHtml }} /></section>
    <section data-testid="pdf"><h2>PDF</h2><PdfPreview src="/sample-files/01-project-brief.pdf" /></section>
    <section data-testid="image"><h2>SVG image</h2><img alt="SVG sample" src="/sample-files/09-folder-cover.svg" /></section>
    <section data-testid="audio"><h2>Audio</h2><MediaPreview src={URL.createObjectURL(new Blob([new Uint8Array([0x52,0x49,0x46,0x46,0x24,0,0,0,0x57,0x41,0x56,0x45,0x66,0x6d,0x74,0x20,0x10,0,0,0,1,0,1,0,0x40,0x1f,0,0,0x80,0x3e,0,0,2,0,16,0,0x64,0x61,0x74,0x61,0,0,0,0])], {type:"audio/wav"}))} mimeType="audio/wav" name="preview.wav" /></section>\n    <section data-testid="encoding"><h2>Encoding</h2><span>{await readTextBlob(new Blob([new Uint8Array([0xff,0xfe,0x41,0x00,0x42,0x00])]))}</span></section>
  </div>);
}
void mount().catch((error: unknown) => { const root = document.getElementById("root"); if (root) root.textContent = error instanceof Error ? error.message : "Preview harness failed"; throw error; });
