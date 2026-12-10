import { useEffect, useState } from "react";
import BackofficeStorage from "./BackofficeStorage";

type ThemeMode = "light" | "dark" | "system";

export default function OwnerBackoffice() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem("backupmilky.theme");
      return saved === "dark" || saved === "system" ? saved : "light";
    } catch { return "light"; }
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);

  useEffect(() => { try { localStorage.setItem("backupmilky.theme", themeMode); } catch {} }, [themeMode]);
  useEffect(() => {
    const media = window.matchMedia?.("(prefers-color-scheme: dark)");
    if (!media) return;
    const update = () => setSystemDark(media.matches);
    update();
    media.addEventListener?.("change", update);
    return () => media.removeEventListener?.("change", update);
  }, []);

  const darkMode = themeMode === "dark" || (themeMode === "system" && systemDark);
  const themeLabel = themeMode === "system" ? "ตามอุปกรณ์" : themeMode === "dark" ? "มืด" : "สว่าง";
  const cycleTheme = () => setThemeMode((current) => current === "light" ? "dark" : current === "dark" ? "system" : "light");

  return <div className="papra-app admin-console" data-theme={darkMode ? "dark" : "light"}>
    <header className="papra-top admin-console-header">
      <a className="papra-brand admin-console-brand" href="/" aria-label="กลับหน้าคลังเอกสาร">
        <span className="papra-brand-mark" aria-hidden="true">▤</span>
        <span>BACKUPMILKY <small>OWNER CONSOLE</small></span>
      </a>
      <div className="papra-top-actions">
        <span className="admin-console-access">OWNER ACCESS ONLY</span>
        <button className="papra-icon-button papra-theme-control" type="button" onClick={cycleTheme}
          aria-label={"ธีมเว็บไซต์: " + themeLabel + " (กดเพื่อเปลี่ยน)"} title={"ธีมเว็บไซต์: " + themeLabel + " · กดเพื่อเปลี่ยน"}>
          {themeMode === "system" ? "◑" : darkMode ? "☀" : "☾"}
        </button>
        <a className="papra-button" href="/" aria-label="กลับไปหน้าคลังเอกสาร">กลับหน้าคลัง ↗</a>
      </div>
    </header>
    <main className="admin-console-main">
      <section className="admin-console-intro">
        <div className="papra-eyebrow">INFRASTRUCTURE · STORAGE · DATABASE</div>
        <h1>ระบบหลังบ้าน</h1>
        <p>ภาพรวมสถานะพื้นที่จัดเก็บและฐานข้อมูลของ Backupmilky</p>
      </section>
      <BackofficeStorage />
      <footer className="admin-console-footer">BACKUPMILKY · PRIVATE SYSTEM ADMINISTRATION</footer>
    </main>
  </div>;
}
