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
  const [findText, setFindText] = useState("");
  const [findPages, setFindPages] = useState<number[]>([]);
  const [findIndex, setFindIndex] = useState(-1);
  const [finding, setFinding] = useState(false);
  const pageTextCache = useRef(new Map<number, string>());
  const findRef = useRef<HTMLInputElement>(null);

  // Ctrl/⌘+F jumps to this document's search box instead of the browser's find bar.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "f" && findRef.current) {
        event.preventDefault();
        findRef.current.focus();
        findRef.current.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof pdfjs.getDocument> | null = null;
    const fetchController = new AbortController();
    renderedPages.current.clear();
    renderTasks.current.clear();
    pageTextCache.current.clear();
    pdfRef.current = null;
    setPageCount(0);
    setFindPages([]);
    setFindIndex(-1);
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

  const goToPage = (pageNumber: number) => {
    host.current?.querySelector<HTMLElement>(`[data-page="${pageNumber}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
  };

  // Reads each page's text once, then lists the pages that contain the search words.
  const runFind = async () => {
    const pdf = pdfRef.current;
    const query = findText.trim().toLocaleLowerCase();
    if (!pdf || !query) { setFindPages([]); setFindIndex(-1); return; }
    setFinding(true);
    const hits: number[] = [];
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber++) {
      let text = pageTextCache.current.get(pageNumber);
      if (text === undefined) {
        const page = await pdf.getPage(pageNumber);
        const content = await page.getTextContent();
        text = content.items.map((item) => ("str" in item ? item.str : "")).join(" ");
        page.cleanup();
        pageTextCache.current.set(pageNumber, text);
      }
      if (text.toLocaleLowerCase().includes(query)) hits.push(pageNumber);
    }
    setFinding(false);
    setFindPages(hits);
    setFindIndex(hits.length ? 0 : -1);
    if (hits.length) goToPage(hits[0]);
  };

  const stepFind = (direction: 1 | -1) => {
    if (!findPages.length) return;
    const next = (findIndex + direction + findPages.length) % findPages.length;
    setFindIndex(next);
    goToPage(findPages[next]);
  };

  return (
    <div className="pdf-preview-shell">
      <div className="pdf-layout">
      {pageCount > 0 && <nav className="pdf-rail" aria-label="หน้าเอกสาร">
        {Array.from({ length: Math.min(pageCount, 500) }, (_, index) => (
          <button key={index + 1} type="button" className={findPages[findIndex] === index + 1 ? "is-current" : ""} onClick={() => goToPage(index + 1)} aria-label={`ไปหน้า ${index + 1}`}>{index + 1}</button>
        ))}
      </nav>}
      <div className="pdf-main">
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
        <form className="pdf-find" role="search" onSubmit={(event: FormEvent<HTMLFormElement>) => { event.preventDefault(); void runFind(); }}>
          <input ref={findRef} type="search" value={findText} onChange={(event) => setFindText(event.target.value)} placeholder="ค้นหาในเอกสาร" aria-label="ค้นหาในเอกสาร PDF" />
          <button type="submit" disabled={finding}>{finding ? "กำลังค้นหา…" : "ค้นหา"}</button>
          {findPages.length > 0 && <>
            <button type="button" onClick={() => stepFind(-1)} aria-label="หน้าที่พบก่อนหน้า">‹</button>
            <span>พบ {findPages.length} หน้า ({findIndex + 1}/{findPages.length})</span>
            <button type="button" onClick={() => stepFind(1)} aria-label="หน้าที่พบถัดไป">›</button>
          </>}
          {findPages.length === 0 && !finding && findText.trim() && pageTextCache.current.size > 0 && <span>ไม่พบ</span>}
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
      </div>
    </div>
  );
}
