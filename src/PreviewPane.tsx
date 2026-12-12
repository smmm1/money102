import { lazy, Suspense, useEffect, useState } from "react";
import DOMPurify from "dompurify";
import ImagePreview from "./ImagePreview";
import MediaPreview from "./MediaPreview";
import { fileExtension, parseCsvRows, readTextBlob, TextPreview } from "./TextPreview";
import type { DocumentRecord } from "./lib/document-api";

const PdfPreview = lazy(() => import("./PdfPreview"));
const ExcelPreview = lazy(() => import("./ExcelPreview"));

const IMAGE = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "heic", "heif"];
const SHEET = ["xlsx", "xlsm", "xls", "xlsb", "ods"];
const TEXT = ["txt", "md", "markdown", "json", "log", "yaml", "yml", "ini", "conf", "env", "sql", "xml", "html", "htm", "css", "js", "jsx", "ts", "tsx", "py", "sh", "toml"];
const CSV = ["csv", "tsv"];
const AUDIO = ["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus"];
const VIDEO = ["mp4", "webm", "mov", "m4v", "ogv"];

export function canPreview(name: string): boolean {
  const ext = fileExtension(name);
  return [...IMAGE, ...SHEET, ...TEXT, ...CSV, ...AUDIO, ...VIDEO, "pdf", "docx"].includes(ext);
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

type Api = {
  openContentBlob: (id: string) => Promise<Blob>;
  openContentStream: (id: string) => { url: string; headers: Record<string, string> };
};

export default function PreviewPane({ doc, api }: { doc: DocumentRecord; api: Api }) {
  const ext = fileExtension(doc.name);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [text, setText] = useState<string | null>(null);
  const [html, setHtml] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    setLoading(true);
    setError("");
    setBlob(null);
    setUrl("");
    setText(null);
    setHtml("");

    (async () => {
      try {
        if (ext === "pdf") {
          // PDF streams from its own URL with auth headers, so it is not loaded as a blob here.
          const stream = api.openContentStream(doc.id);
          if (!cancelled) setUrl(stream.url);
          return;
        }
        const data = await api.openContentBlob(doc.id);
        if (cancelled) return;
        setBlob(data);
        objectUrl = URL.createObjectURL(data);
        setUrl(objectUrl);
        if (ext === "docx") {
          const { default: mammoth } = await import("mammoth");
          const result = await mammoth.convertToHtml({ arrayBuffer: await data.arrayBuffer() });
          if (!cancelled) setHtml(DOMPurify.sanitize(result.value));
        } else if (TEXT.includes(ext) || CSV.includes(ext)) {
          let content = await readTextBlob(data);
          if (ext === "json") {
            try { content = JSON.stringify(JSON.parse(content), null, 2); } catch { /* keep original */ }
          }
          if (!cancelled) setText(content);
        }
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : "เปิดไฟล์ไม่สำเร็จ");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 2_000);
    };
  // api is intentionally left out: it is only read once per document load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.id, doc.updatedAt, ext]);

  if (error) return <div className="pv-message"><strong>เปิดตัวอย่างไม่ได้</strong><p>{error}</p></div>;
  if (loading && !url) return <div className="pv-message">กำลังโหลด…</div>;

  if (ext === "pdf" && url) {
    const stream = api.openContentStream(doc.id);
    return <Suspense fallback={<div className="pv-message">กำลังโหลด PDF…</div>}><PdfPreview src={url} headers={stream.headers} /></Suspense>;
  }
  if (IMAGE.includes(ext) && blob && url) {
    return <ImagePreview src={url} blob={blob} name={doc.name} cacheKey={`${doc.id}:${doc.updatedAt}:${doc.sha256}`} />;
  }
  if (SHEET.includes(ext) && blob && url) {
    return <Suspense fallback={<div className="pv-message">กำลังโหลดตาราง…</div>}><ExcelPreview src={url} file={blob} /></Suspense>;
  }
  if (ext === "docx" && html) {
    return <article className="pv-doc" dangerouslySetInnerHTML={{ __html: html }} />;
  }
  if (CSV.includes(ext) && text !== null) {
    const rows = parseCsvRows(text.slice(0, 200_000));
    return <TextPreview name={doc.name} text={text} rows={rows} />;
  }
  if (TEXT.includes(ext) && text !== null) {
    return <TextPreview name={doc.name} text={text} rows={[]} />;
  }
  if ((AUDIO.includes(ext) || VIDEO.includes(ext)) && url) {
    return <MediaPreview src={url} mimeType={doc.mimeType || (AUDIO.includes(ext) ? "audio/" + ext : "video/" + ext)} name={doc.name} />;
  }
  return (
    <div className="pv-message">
      <strong>ยังไม่รองรับพรีวิวไฟล์ประเภทนี้</strong>
      <p>ดาวน์โหลดแล้วเปิดด้วยโปรแกรมบนเครื่องของคุณ</p>
    </div>
  );
}
