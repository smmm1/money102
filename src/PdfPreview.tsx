import { useEffect, useRef, useState } from "react";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

type PdfPageInfo = { number: number; width: number; height: number };

export default function PdfPreview({ src }: { src: string }) {
  const host = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<Awaited<ReturnType<ReturnType<typeof pdfjs.getDocument>["promise"]["then"]>> | null>(null);
  const renderedPages = useRef(new Set<number>());
  const [status, setStatus] = useState("กำลังเตรียมตัวแสดง PDF…");
  const [pages, setPages] = useState<PdfPageInfo[]>([]);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
    renderedPages.current.clear();
    setPages([]);
    setStatus("กำลังโหลดเอกสาร PDF…");

    const load = async () => {
      try {
        // Let PDF.js stream and request byte ranges where the source supports it.
        loadingTask = pdfjs.getDocument({ url: src, isEvalSupported: false });
        const pdf = await loadingTask.promise;
        if (cancelled) {
          await pdf.destroy();
          return;
        }
        pdfRef.current = pdf;
        const pageInfo: PdfPageInfo[] = [];
        for (let number = 1; number <= pdf.numPages; number += 1) {
          if (cancelled) return;
          const page = await pdf.getPage(number);
          const viewport = page.getViewport({ scale: 1 });
          pageInfo.push({ number, width: viewport.width, height: viewport.height });
          page.cleanup();
        }
        if (!cancelled) {
          setPages(pageInfo);
          setStatus("");
        }
      } catch (error) {
        if (!cancelled) setStatus(error instanceof Error ? error.message : "ไม่สามารถแสดง PDF ได้");
      }
    };

    void load();
    return () => {
      cancelled = true;
      pdfRef.current = null;
      void loadingTask?.destroy();
    };
  }, [src]);

  useEffect(() => {
    const root = host.current;
    const pdf = pdfRef.current;
    if (!root || !pdf || pages.length === 0) return;

    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const wrapper = entry.target as HTMLDivElement;
        const pageNumber = Number(wrapper.dataset.page);
        if (!pageNumber || renderedPages.current.has(pageNumber)) continue;
        renderedPages.current.add(pageNumber);
        void (async () => {
          try {
            const page = await pdf.getPage(pageNumber);
            const natural = page.getViewport({ scale: 1 });
            const cssWidth = Math.min(root.clientWidth || 820, 900);
            const viewport = page.getViewport({ scale: cssWidth / natural.width });
            const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
            const canvas = document.createElement("canvas");
            canvas.className = "pdf-page-canvas";
            canvas.width = Math.ceil(viewport.width * pixelRatio);
            canvas.height = Math.ceil(viewport.height * pixelRatio);
            canvas.style.width = "100%";
            canvas.style.height = "auto";
            canvas.setAttribute("aria-label", `หน้า ${pageNumber}`);
            wrapper.replaceChildren(canvas);
            const context = canvas.getContext("2d");
            if (!context) throw new Error("ไม่สามารถสร้างพื้นที่แสดง PDF ได้");
            context.scale(pixelRatio, pixelRatio);
            await page.render({ canvasContext: context, viewport }).promise;
            page.cleanup();
          } catch {
            renderedPages.current.delete(pageNumber);
            wrapper.textContent = `ไม่สามารถแสดงหน้า ${pageNumber} ได้`;
          }
        })();
        observer.unobserve(wrapper);
      }
    }, { root: null, rootMargin: "700px 0px", threshold: 0.01 });

    root.querySelectorAll<HTMLElement>("[data-page]").forEach((page) => observer.observe(page));
    return () => observer.disconnect();
  }, [pages]);

  return (
    <div className="pdf-preview-shell">
      {status && <div className="pdf-preview-status" role="status">{status}</div>}
      {pages.length > 0 && <div className="pdf-page-count">{pages.length.toLocaleString("th-TH")} หน้า · โหลดหน้าตามตำแหน่งเลื่อน</div>}
      <div className="pdf-pages" ref={host}>
        {pages.map((page) => (
          <div
            className="pdf-page-placeholder"
            data-page={page.number}
            key={page.number}
            style={{ aspectRatio: `${page.width} / ${page.height}` }}
            aria-label={`หน้า ${page.number}`}
          />
        ))}
      </div>
    </div>
  );
}
