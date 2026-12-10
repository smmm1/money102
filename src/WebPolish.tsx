import { useEffect } from "react";

const pageNames: Record<string, string> = {
  "/": "คลังเอกสาร",
  "/intelligence": "เครื่องมือคลัง",
  "/assistant": "AI Assistant",
  "/backoffice": "จัดการระบบ",
};

function showNotice(message: string) {
  let notice = document.getElementById("bm-web-notice");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "bm-web-notice";
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-live", "polite");
    document.body.appendChild(notice);
  }
  notice.textContent = message;
  notice.classList.add("is-visible");
  window.setTimeout(() => notice?.classList.remove("is-visible"), 2800);
}


type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

function showInstallPrompt(event: InstallPromptEvent) {
  let notice = document.getElementById("bm-web-notice");
  if (!notice) {
    notice = document.createElement("div");
    notice.id = "bm-web-notice";
    notice.setAttribute("role", "status");
    notice.setAttribute("aria-live", "polite");
    document.body.appendChild(notice);
  }
  const install = document.createElement("button");
  install.type = "button";
  install.className = "bm-install-action";
  install.textContent = "ติดตั้ง";
  install.addEventListener("click", async () => {
    install.disabled = true;
    try {
      await event.prompt();
      const result = await event.userChoice;
      notice?.classList.remove("is-installable", "is-visible");
      if (result.outcome === "accepted") showNotice("ติดตั้ง Backupmilky แล้ว");
    } catch {
      install.disabled = false;
      showNotice("ไม่สามารถเปิดหน้าต่างติดตั้งได้ในขณะนี้");
    }
  }, { once: true });
  notice.replaceChildren(document.createTextNode("เพิ่ม Backupmilky ลงในหน้าจออุปกรณ์"), install);
  notice.classList.add("is-installable", "is-visible");
}

export default function WebPolish() {
  useEffect(() => {
    const updateTitle = () => {
      const path = window.location.pathname.replace(/\/+$/, "") || "/";
      const heading = document.querySelector("h1")?.textContent?.trim();
      const page = pageNames[path] || (path.startsWith("/share/") ? "แชร์เอกสาร" : path.startsWith("/request/") ? "ส่งไฟล์" : "คลังเอกสาร");
      document.title = heading ? `${heading} — Backupmilky` : `${page} — Backupmilky`;
    };
    updateTitle();

    // Give existing icon-only controls a native, accessible hover label without changing their appearance.
    const syncTooltips = () => {
      document.querySelectorAll<HTMLElement>('button[aria-label]:not([title]), [role="button"][aria-label]:not([title])').forEach((el) => {
        const label = el.getAttribute("aria-label")?.trim();
        if (label) el.title = label;
      });
    };
    syncTooltips();
    const tooltipObserver = new MutationObserver(syncTooltips);
    tooltipObserver.observe(document.body, { childList: true, subtree: true });
    const titleObserver = new MutationObserver(updateTitle);
    titleObserver.observe(document.body, { childList: true, subtree: true, characterData: true });
    window.addEventListener("popstate", updateTitle);

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = !!target && (target.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName));
      if (event.key === "Escape") {
        document.querySelector<HTMLElement>('[role="dialog"] button[aria-label*="ปิด"], [role="dialog"] button[title*="ปิด"], .papra-preview-close, .papra-modal-backdrop button')?.click();
      }
      if (!typing && event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) {
        const search = document.querySelector<HTMLInputElement>(".papra-search input, input[placeholder*='ค้นหา'], input[aria-label*='ค้นหา']");
        if (search) { event.preventDefault(); search.focus(); }
      }
      if (!typing && (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        const search = document.querySelector<HTMLInputElement>(".papra-search input, input[placeholder*='ค้นหา'], input[aria-label*='ค้นหา']");
        if (search) { event.preventDefault(); search.focus(); }
      }
    };
    window.addEventListener("keydown", onKeyDown);

    let deferredInstallPrompt: InstallPromptEvent | null = null;
    const onBeforeInstallPrompt = (event: Event) => {
      event.preventDefault();
      deferredInstallPrompt = event as InstallPromptEvent;
      showInstallPrompt(deferredInstallPrompt);
    };
    const onAppInstalled = () => {
      deferredInstallPrompt = null;
      showNotice("ติดตั้ง Backupmilky แล้ว");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("appinstalled", onAppInstalled);

    const onThemeClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target?.closest(".papra-theme-control")) return;
      document.documentElement.classList.add("bm-theme-transition");
      window.setTimeout(() => document.documentElement.classList.remove("bm-theme-transition"), 320);
    };
    document.addEventListener("click", onThemeClick, true);

    const online = () => showNotice("กลับมาเชื่อมต่ออินเทอร์เน็ตแล้ว");
    const offline = () => showNotice("ขณะนี้อินเทอร์เน็ตขาดการเชื่อมต่อ");
    window.addEventListener("online", online);
    window.addEventListener("offline", offline);

    let scrollButton = document.getElementById("bm-scroll-top") as HTMLButtonElement | null;
    if (!scrollButton) {
      scrollButton = document.createElement("button");
      scrollButton.id = "bm-scroll-top";
      scrollButton.type = "button";
      const arrowIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      arrowIcon.setAttribute("viewBox", "0 0 24 24");
      arrowIcon.setAttribute("width", "18");
      arrowIcon.setAttribute("height", "18");
      arrowIcon.setAttribute("fill", "none");
      arrowIcon.setAttribute("stroke", "currentColor");
      arrowIcon.setAttribute("stroke-width", "1.8");
      arrowIcon.setAttribute("stroke-linecap", "round");
      arrowIcon.setAttribute("stroke-linejoin", "round");
      arrowIcon.setAttribute("aria-hidden", "true");
      arrowIcon.setAttribute("focusable", "false");
      const arrowPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      arrowPath.setAttribute("d", "M12 19V5m-6 6 6-6 6 6");
      arrowIcon.appendChild(arrowPath);
      scrollButton.replaceChildren(arrowIcon);
      scrollButton.setAttribute("aria-label", "กลับไปด้านบน");
      scrollButton.title = "กลับไปด้านบน";
      scrollButton.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
      document.body.appendChild(scrollButton);
    }
    const onScroll = () => scrollButton?.classList.toggle("is-visible", window.scrollY > 500);
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();

    const dragEnter = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) document.documentElement.classList.add("bm-file-dragging");
    };
    const dragLeave = (event: DragEvent) => {
      if (!event.relatedTarget || (event.relatedTarget as Node).nodeType === 9) document.documentElement.classList.remove("bm-file-dragging");
    };
    const drop = () => document.documentElement.classList.remove("bm-file-dragging");
    window.addEventListener("dragenter", dragEnter);
    window.addEventListener("dragleave", dragLeave);
    window.addEventListener("drop", drop);

    if ("serviceWorker" in navigator && window.location.protocol === "https:") {
      navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    }

    return () => {
      titleObserver.disconnect();
      tooltipObserver.disconnect();
      window.removeEventListener("popstate", updateTitle);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("beforeinstallprompt", onBeforeInstallPrompt);
      window.removeEventListener("appinstalled", onAppInstalled);
      document.removeEventListener("click", onThemeClick, true);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("dragenter", dragEnter);
      window.removeEventListener("dragleave", dragLeave);
      window.removeEventListener("drop", drop);
      scrollButton?.remove();
    };
  }, []);

  return null;
}
