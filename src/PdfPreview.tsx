import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import * as pdfjs from "pdfjs-dist";
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const EMPTY_HEADERS: Record<string, string> = {};

type PdfDocument = Awaited<ReturnType<typeof pdfjs.getDocument>["promise"]>;

export default function PdfPreview({ src, headers = EMPTY_HEADERS, zoom = 1 }: { src: string; headers?: Record<string, string>; zoom?: number }) {
  const host = useRef<HTMLDivElement>(null);
  const pdfRef = useRef<PdfDocument | null>(null);
  const renderedPages = useRef(new Set<number>());
  const renderTasks = useRef(new Map<number, { cancel: () => void }>());
  const [status, setStatus] = useState("กำลังเตรียมตัวแสดง PDF…");
  const [pageCount, setPageCount] = useState(0);
  const [jumpText, setJumpText] = useState("");

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
    const fetchController = new AbortController();
    renderedPages.current.clear();
    renderTasks.current.clear();
    pdfRef.current = null;
    setPageCount(0);
    setStatus("กำลังโหลดเอกสาร PDF…");

    const load = async () => {
      try {
        let pdf: PdfDocument;
        if (src.startsWith("blob:") || src.startsWith("data:")) {
          // Object URLs are browser-local resources, not HTTP endpoints.
          // PDF.js range requests against blob: URLs can fail with status 0.
          // Read the local object once and give PDF.js its bytes directly.
          const response = await fetch(src, { signal: fetchController.signal });
          if (!response.ok) {
            throw new Error(`อ่านไฟล์ PDF ในเบราว์เซอร์ไม่สำเร็จ (HTTP ${response.status})`);
          }
          const bytes = new Uint8Array(await response.arrayBuffer());
          if (cancelled) return;
          loadingTask = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
          pdf = await loadingTask.promise;
        } else {
          try {
            // Prefer authenticated byte-range loading for remote content URLs.
            loadingTask = pdfjs.getDocument({
              url: src,
              httpHeaders: headers,
              rangeChunkSize: 64 * 1024,
              disableAutoFetch: true,
              isEvalSupported: false,
            });
            pdf = await loadingTask.promise;
          } catch (rangeError) {
            if (cancelled) return;
            // Some storage proxies/CDNs do not preserve byte-range responses.
            if (!Object.keys(headers).length) throw rangeError;
            setStatus("กำลังโหลด PDF อีกวิธีหนึ่ง…");
            await loadingTask?.destroy().catch(() => {});
            loadingTask = null;
            const response = await fetch(src, {
              headers,
              cache: "no-store",
              signal: fetchController.signal,
            });
            if (!response.ok) {
              throw new Error(`โหลด PDF ไม่สำเร็จ (HTTP ${response.status})`);
            }
            const bytes = new Uint8Array(await response.arrayBuffer());
            if (cancelled) return;
            loadingTask = pdfjs.getDocument({ data: bytes, isEvalSupported: false });
            pdf = await loadingTask.promise;
          }
        }

        if (cancelled) {
          await pdf.destroy();
          return;
        }
        pdfRef.current = pdf;
        setPageCount(pdf.numPages);
        setStatus("");
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : "ไม่สามารถแสดง PDF ได้";
          setStatus(message || "ไม่สามารถแสดง PDF ได้");
        }
      }
    };

    void load();
    return () => {
      cancelled = true;
      fetchController.abort();
      for (const task of renderTasks.current.values()) task.cancel();
      renderTasks.current.clear();
      pdfRef.current = null;
      void loadingTask?.destroy();
    };
  }, [src, headers]);

  useEffect(() => {
    const root = host.current;
    const pdf = pdfRef.current;
    if (!root || !pdf || pageCount === 0) return;

    // Zoom changes re-render every visible page at the new size.
    renderedPages.current.clear();
    for (const task of renderTasks.current.values()) task.cancel();
    renderTasks.current.clear();
    let cancelled = false;
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const wrapper = entry.target as HTMLDivElement;
        const pageNumber = Number(wrapper.dataset.page);
        if (!pageNumber || renderedPages.current.has(pageNumber)) continue;

        renderedPages.current.add(pageNumber);
        wrapper.textContent = "กำลังแสดงหน้า…";

        void (async () => {
          let page: Awaited<ReturnType<typeof pdf.getPage>> | null = null;
          try {
            page = await pdf.getPage(pageNumber);
            if (cancelled) {
              page.cleanup();
              return;
            }

            const natural = page.getViewport({ scale: 1 });
            const cssWidth = Math.min(root.clientWidth || 820, 1100) * zoom;
            const viewport = page.getViewport({ scale: cssWidth / natural.width });
            wrapper.style.aspectRatio = `${natural.width} / ${natural.height}`;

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
            const task = page.render({ canvasContext: context, viewport });
            renderTasks.current.set(pageNumber, task);
            await task.promise;
            renderTasks.current.delete(pageNumber);
            page.cleanup();
          } catch {
            renderTasks.current.delete(pageNumber);
            page?.cleanup();
            renderedPages.current.delete(pageNumber);
            if (!cancelled) wrapper.textContent = `ไม่สามารถแสดงหน้า ${pageNumber} ได้`;
          }
        })();

        observer.unobserve(wrapper);
      }
    }, { root: null, rootMargin: "600px 0px", threshold: 0.01 });

    root.querySelectorAll<HTMLElement>("[data-page]").forEach((page) => {
      page.style.width = `${zoom * 100}%`;
      observer.observe(page);
    });
    return () => {
      cancelled = true;
      observer.disconnect();
      for (const task of renderTasks.current.values()) task.cancel();
      renderTasks.current.clear();
    };
  }, [pageCount, zoom]);

  return (
    <div className="pdf-preview-shell">
      {status && <div className="pdf-preview-status" role="status">{status}</div>}
      {pageCount > 0 && <div className="pdf-page-count">
        <form className="pdf-jump" onSubmit={(event: FormEvent<HTMLFormElement>) => {
          event.preventDefault();
          const target = Math.min(pageCount, Math.max(1, Math.floor(Number(jumpText)) || 1));
          host.current?.querySelector<HTMLElement>(`[data-page="${target}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
          setJumpText("");
        }}>
          <label htmlFor="pdf-jump-input">ไปหน้า</label>
          <input id="pdf-jump-input" type="number" min={1} max={pageCount} inputMode="numeric" value={jumpText} onChange={(event) => setJumpText(event.target.value)} placeholder="1" />
          <span>/ {pageCount.toLocaleString("th-TH")} หน้า</span>
        </form>
        <span className="pdf-page-hint">โหลดหน้าเมื่อเลื่อนถึง</span>
      </div>}
      <div className="pdf-pages" ref={host}>
        {Array.from({ length: pageCount }, (_, index) => (
          <div
            className="pdf-page-placeholder"
            data-page={index + 1}
            key={index + 1}
            style={{ aspectRatio: "0.7727" }}
            aria-label={`หน้า ${index + 1}`}
          />
        ))}
      </div>
    </div>
  );
}
