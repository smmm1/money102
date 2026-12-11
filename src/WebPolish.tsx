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
      // Keep the native browser prompt available, but never show an intrusive
      // floating install banner. Installation is initiated from the account menu.
      event.preventDefault();
      deferredInstallPrompt = event as InstallPromptEvent;
    };
    const onInstallRequest = async () => {
      const isStandalone = window.matchMedia("(display-mode: standalone)").matches ||
        Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
      if (isStandalone) {
        showNotice("Backupmilky ถูกเพิ่มบนอุปกรณ์นี้แล้ว");
        return;
      }
      if (deferredInstallPrompt) {
        const prompt = deferredInstallPrompt;
        deferredInstallPrompt = null;
        try {
          await prompt.prompt();
          const result = await prompt.userChoice;
          showNotice(result.outcome === "accepted" ? "ติดตั้ง Backupmilky แล้ว" : "ยกเลิกการติดตั้งแล้ว");
        } catch {
          showNotice("ไม่สามารถเปิดหน้าต่างติดตั้งได้ กรุณาลองจากเมนูเบราว์เซอร์");
        }
        return;
      }
      const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent);
      showNotice(isIOS
        ? "แตะปุ่มแชร์ แล้วเลือก “เพิ่มไปยังหน้าจอโฮม”"
        : "เปิดเมนูเบราว์เซอร์ แล้วเลือก “ติดตั้ง Backupmilky” หรือ “สร้างทางลัด”");
    };
    const onAppInstalled = () => {
      deferredInstallPrompt = null;
      showNotice("ติดตั้ง Backupmilky แล้ว");
    };
    window.addEventListener("beforeinstallprompt", onBeforeInstallPrompt);
    window.addEventListener("backupmilky:install", onInstallRequest);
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
      window.removeEventListener("backupmilky:install", onInstallRequest);
      window.removeEventListener("appinstalled", onAppInstalled);
      document.removeEventListener("click", onThemeClick, true);
      window.removeEventListener("online", online);
      window.removeEventListener("offline", offline);
      window.removeEventListener("dragenter", dragEnter);
      window.removeEventListener("dragleave", dragLeave);
      window.removeEventListener("drop", drop);
    };
  }, []);

  return null;
}
