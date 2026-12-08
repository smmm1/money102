import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export default function PdfPreview({ src }: { src: string }) {
  const host = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState("กำลังเตรียมตัวแสดง PDF…");
  const [pageCount, setPageCount] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
    const render = async () => {
      try {
        setStatus("กำลังโหลดเอกสาร PDF…");
        setPageCount(0);
        const response = await fetch(src);
        if (!response.ok) throw new Error("ไม่สามารถอ่านไฟล์ PDF ได้");
        const data = new Uint8Array(await response.arrayBuffer());
        if (cancelled) return;
        loadingTask = pdfjs.getDocument({ data });
        const pdf = await loadingTask.promise;
        if (cancelled || !host.current) return;
        setPageCount(pdf.numPages);
        setStatus("");
        host.current.replaceChildren();
        for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
          if (cancelled || !host.current) break;
          const page = await pdf.getPage(pageNumber);
          const natural = page.getViewport({ scale: 1 });
          const width = Math.min(host.current.clientWidth || 820, 900);
          const viewport = page.getViewport({ scale: width / natural.width });
          const canvas = document.createElement("canvas");
          canvas.className = "pdf-page-canvas";
          canvas.width = Math.ceil(viewport.width * window.devicePixelRatio);
          canvas.height = Math.ceil(viewport.height * window.devicePixelRatio);
          canvas.style.width = "100%";
          canvas.style.height = "auto";
          canvas.setAttribute("aria-label", `หน้า ${pageNumber}`);
          const context = canvas.getContext("2d");
          if (!context) continue;
          context.scale(window.devicePixelRatio, window.devicePixelRatio);
          host.current.appendChild(canvas);
          await page.render({ canvas, canvasContext: context, viewport }).promise;
        }
      } catch (error) {
        if (!cancelled) setStatus(error instanceof Error ? error.message : "ไม่สามารถแสดง PDF ได้");
      }
    };
    void render();
    return () => {
      cancelled = true;
      void loadingTask?.destroy();
    };
  }, [src]);

  return <div className="pdf-preview-shell">
    {status && <div className="pdf-preview-status">{status}</div>}
    {pageCount > 0 && <div className="pdf-page-count">{pageCount.toLocaleString("th-TH")} หน้า</div>}
    <div className="pdf-pages" ref={host} />
  </div>;
}
