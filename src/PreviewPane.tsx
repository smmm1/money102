import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import DOMPurify from "dompurify";
import ImagePreview from "./ImagePreview";
import { displayableImage, isHeicDoc } from "./lib/heic";
import MediaPreview from "./MediaPreview";
import { fileExtension, parseCsvRows, readTextBlob, TextPreview } from "./TextPreview";
import type { DocumentRecord } from "./lib/document-api";

const PdfPreview = lazy(() => import("./PdfPreview"));
const ExcelPreview = lazy(() => import("./ExcelPreview"));

const IMAGE = ["png", "jpg", "jpeg", "gif", "webp", "bmp", "svg", "avif", "heic", "heif", "tif", "tiff", "ico"];
const SHEET = ["xlsx", "xlsm", "xls", "xlsb", "ods"];
const TEXT = ["txt", "md", "markdown", "json", "log", "yaml", "yml", "ini", "conf", "env", "sql", "xml", "html", "htm", "css", "js", "jsx", "ts", "tsx", "py", "sh", "toml", "properties", "gitignore", "dockerfile", "makefile", "rb", "go", "rs", "java", "kt", "swift", "c", "h", "cpp", "hpp", "cs", "php", "vue", "svelte", "scss", "less", "lock", "rtf"];
const CSV = ["csv", "tsv"];
const AUDIO = ["mp3", "wav", "ogg", "m4a", "aac", "flac", "opus", "wma", "amr"];
const VIDEO = ["mp4", "webm", "mov", "m4v", "ogv", "mkv", "avi", "3gp"];
const TEXT_EXT_EXTRA = ["rtf", "properties", "gitignore", "dockerfile", "makefile", "rb", "go", "rs", "java", "kt", "swift", "c", "h", "cpp", "hpp", "cs", "php", "vue", "svelte", "scss", "less", "lock"];

export function canPreview(name: string): boolean {
  const ext = fileExtension(name);
  return true;
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return (bytes / 1024 / 1024).toFixed(1) + " MB";
  if (bytes >= 1024) return (bytes / 1024).toFixed(1) + " KB";
  return bytes + " B";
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

function PreviewBody({ doc, api, pdfZoom = 1, onImageSize }: { doc: DocumentRecord; api: Api; pdfZoom?: number; onImageSize?: (size: { w: number; h: number } | null) => void }) {
  const ext = fileExtension(doc.name);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    onImageSize?.(null);
    if (!IMAGE.includes(fileExtension(doc.name)) || !url || isHeicDoc(doc.name, doc.mimeType)) return;
    const probe = new Image();
    probe.onload = () => onImageSize?.({ w: probe.naturalWidth, h: probe.naturalHeight });
    probe.src = url;
  // onImageSize is a stable state setter from the parent.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, doc.name, doc.mimeType]);
  const [text, setText] = useState<string | null>(null);
  const [html, setHtml] = useState("");
  // Stable per document: a new object on every render would reload the PDF.
  const pdfHeaders = useMemo(() => api.openContentStream(doc.id).headers, [doc.id, doc.updatedAt]);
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
        const shown = await displayableImage(data, doc.name, doc.mimeType).catch(() => data);
        if (cancelled) return;
        objectUrl = URL.createObjectURL(shown);
        setUrl(objectUrl);
        if (ext === "docx") {
          const { default: mammoth } = await import("mammoth");
          const result = await mammoth.convertToHtml({ arrayBuffer: await data.arrayBuffer() });
          if (!cancelled) setHtml(DOMPurify.sanitize(result.value));
        } else if (!IMAGE.includes(ext) && !SHEET.includes(ext) && !AUDIO.includes(ext) && !VIDEO.includes(ext) && ext !== "pdf") {
          const head = new Uint8Array(await data.slice(0, 4096).arrayBuffer());
          const binary = head.some((byte) => byte === 0);
          if (!binary || TEXT.includes(ext) || CSV.includes(ext)) {
            let content = await readTextBlob(data);
            if (ext === "json") {
              try { content = JSON.stringify(JSON.parse(content), null, 2); } catch { /* keep original */ }
            }
            if (!cancelled) setText(binary ? null : content);
          }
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
  if (loading && !url) return <div className="pvx-loading" aria-busy="true" aria-label="กำลังโหลดตัวอย่าง"><span /><span /><span /></div>;

  if (ext === "pdf" && url) {
    return <Suspense fallback={<div className="pv-message">กำลังโหลด PDF…</div>}><PdfPreview src={url} headers={pdfHeaders} zoom={pdfZoom} /></Suspense>;
  }
  if (IMAGE.includes(ext) && blob && url) {
    // HEIC is already converted to PNG above (for display only); the original file stays untouched for download.
    const displayName = isHeicDoc(doc.name, doc.mimeType) ? doc.name.replace(/\.(heic|heif)$/i, ".png") : doc.name;
    return <ImagePreview src={url} blob={blob} name={displayName} cacheKey={`${doc.id}:${doc.updatedAt}:${doc.sha256}`} />;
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
  if (!TEXT.includes(ext) && !CSV.includes(ext) && text !== null) {
    return <TextPreview name={doc.name} text={text} rows={[]} />;
  }
  if ((AUDIO.includes(ext) || VIDEO.includes(ext)) && url) {
    return <MediaPreview src={url} mimeType={doc.mimeType || (AUDIO.includes(ext) ? "audio/" + ext : "video/" + ext)} name={doc.name} />;
  }
  return (
    <div className="pvx-binary">
      <strong>ไฟล์ไบนารี</strong>
      <dl>
        <dt>นามสกุล</dt><dd>{ext ? "." + ext : "ไม่มี"}</dd>
        <dt>ประเภท</dt><dd>{doc.mimeType || "ไม่ทราบ"}</dd>
        <dt>ขนาด</dt><dd>{formatBytes(doc.size)}</dd>
        <dt>SHA-256</dt><dd className="pv-hash">{doc.sha256}</dd>
      </dl>
      <p>พรีวิวไฟล์ประเภทนี้ในเบราว์เซอร์ไม่ได้ ดาวน์โหลดแล้วเปิดด้วยโปรแกรมที่เหมาะสมบนเครื่องของคุณ</p>
    </div>
  );
}

const ZOOM_MIN = 0.5;
const ZOOM_MAX = 3;
const ZOOM_STEP = 0.25;
// Spreadsheets and CSV tables have their own zoom and scrolling inside the grid, so they are not zoomed here.
const ZOOMABLE_EXT = [...IMAGE, ...TEXT, "pdf", "docx"];

const clampZoom = (value: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100));

export default function PreviewPane({ doc, api }: { doc: DocumentRecord; api: Api }) {
  const [zoom, setZoom] = useState(1);
  const rootRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; left: number; top: number; scroller: HTMLElement } | null>(null);
  const ext = fileExtension(doc.name);
  const zoomable = ZOOMABLE_EXT.includes(ext);
  const isPdf = ext === "pdf";
  const isImage = IMAGE.includes(ext);
  const [imageSize, setImageSize] = useState<{ w: number; h: number } | null>(null);
  const kindLabel = ext ? ext.toUpperCase() : "FILE";
  const kindTone = isPdf ? "pdf" : SHEET.includes(ext) ? "sheet" : CSV.includes(ext) ? "csv" : ext === "docx" ? "doc" : isImage ? "image" : AUDIO.includes(ext) ? "audio" : VIDEO.includes(ext) ? "video" : "text";
  const clamp = clampZoom;

  // Ctrl/⌘ + wheel zooms. Non-passive so the browser page zoom does not fire.
  useEffect(() => {
    const el = rootRef.current;
    if (!el || !zoomable) return;
    const onWheel = (event: WheelEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      setZoom((z) => clampZoom(z * (event.deltaY < 0 ? 1.1 : 1 / 1.1)));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomable]);

  // Keyboard zoom for documents, images and text: Ctrl/⌘ + "+" / "−" / "0". Typing in a field is left alone.
  useEffect(() => {
    if (!zoomable) return;
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key === "=" || event.key === "+") { event.preventDefault(); setZoom((z) => clampZoom(z + ZOOM_STEP)); }
      else if (event.key === "-" || event.key === "_") { event.preventDefault(); setZoom((z) => clampZoom(z - ZOOM_STEP)); }
      else if (event.key === "0") { event.preventDefault(); setZoom(1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomable]);

  // Fit the sheet to the width of the preview area, so a spreadsheet is readable without hunting for zoom.
  const fitWidth = useCallback(() => {
    setZoom((prev) => {
      const root = rootRef.current;
      const body = root?.parentElement;
      const stage = root?.querySelector<HTMLElement>(".pvz-stage");
      if (!body || !stage || stage.scrollWidth === 0) return prev;
      const natural = stage.scrollWidth / prev;
      const available = body.clientWidth - 48;
      if (natural <= available) return 1;
      return clampZoom(available / natural);
    });
  }, []);

  // Images: drag to pan when zoomed in. The scrolling ancestor is the preview body.
  const startPan = (event: React.PointerEvent<HTMLDivElement>) => {
    const scroller = rootRef.current?.parentElement;
    if (!isImage || zoom <= 1 || !scroller) return;
    drag.current = { x: event.clientX, y: event.clientY, left: scroller.scrollLeft, top: scroller.scrollTop, scroller };
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add("is-panning");
  };
  const movePan = (event: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    d.scroller.scrollLeft = d.left - (event.clientX - d.x);
    d.scroller.scrollTop = d.top - (event.clientY - d.y);
  };
  const endPan = (event: React.PointerEvent<HTMLDivElement>) => {
    drag.current = null;
    event.currentTarget.classList.remove("is-panning");
  };

  return (
    <div className="pvz" ref={rootRef}>
      {zoomable && (
        <div className="pvz-bar" role="toolbar" aria-label="ขนาดการแสดงผล">
          <button type="button" onClick={() => setZoom((z) => clamp(z - ZOOM_STEP))} disabled={zoom <= ZOOM_MIN} aria-label="ซูมออก">−</button>
          <button type="button" className="pvz-level" onClick={() => setZoom(1)} aria-label="รีเซ็ตเป็น 100%">{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => setZoom((z) => clamp(z + ZOOM_STEP))} disabled={zoom >= ZOOM_MAX} aria-label="ซูมเข้า">+</button>
          <button type="button" onClick={fitWidth}>พอดีความกว้าง</button>
        </div>
      )}
      <div className="pv-strip" aria-label="ข้อมูลไฟล์">
        <span className={"pv-kind pv-kind-" + kindTone}>{kindLabel}</span>
        <span className="pv-chip">{formatBytes(doc.size)}</span>
        {imageSize && <span className="pv-chip">{imageSize.w.toLocaleString("th-TH")} × {imageSize.h.toLocaleString("th-TH")} px</span>}
      </div>
      {/* PDF re-renders its canvases at the zoom level; everything else scales with CSS zoom. */}
      <div
        className={"pvz-stage" + (zoom !== 1 ? " is-zoomed" : "") + (isImage && zoom > 1 ? " can-pan" : "")}
        style={!isPdf && zoomable ? { zoom: String(zoom) } : undefined}
        onDoubleClick={() => { if (zoomable) setZoom(1); }}
        onPointerDown={startPan}
        onPointerMove={movePan}
        onPointerUp={endPan}
        onPointerCancel={endPan}
      >
        <PreviewBody doc={doc} api={api} pdfZoom={isPdf ? zoom : 1} onImageSize={setImageSize} />
      </div>
    </div>
  );
}
