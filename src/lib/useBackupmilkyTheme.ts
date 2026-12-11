import { useEffect, useState } from "react";

export type BackupmilkyThemeMode = "light" | "dark" | "system";

export function useBackupmilkyTheme() {
  const [themeMode, setThemeMode] = useState<BackupmilkyThemeMode>(() => {
    try {
      const saved = localStorage.getItem("backupmilky.theme");
      return saved === "dark" || saved === "system" ? saved : "light";
    } catch { return "light"; }
  });
  const [systemDark, setSystemDark] = useState(() => window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? false);

  useEffect(() => {
    try { localStorage.setItem("backupmilky.theme", themeMode); } catch {}
  }, [themeMode]);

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
  const cycleTheme = () => setThemeMode(current => current === "light" ? "dark" : current === "dark" ? "system" : "light");

  return { themeMode, setThemeMode, darkMode, themeLabel, cycleTheme };
}
