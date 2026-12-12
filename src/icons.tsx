import type { ReactNode } from "react";

export type IconName = "all" | "recent" | "pin" | "trash" | "folder" | "doc" | "sheet" | "image" | "file" | "plus" | "search" | "upload" | "logout" | "close" | "eye" | "download" | "overview" | "files" | "folder-open" | "folder-plus" | "star" | "clock" | "tools" | "filter" | "sun" | "moon" | "theme-auto" | "user" | "refresh" | "arrow-up-right" | "arrow-left" | "arrow-down" | "chevron-right" | "more" | "menu" | "grid" | "list" | "compact" | "activity" | "inbox" | "share" | "database" | "route" | "check" | "alert" | "edit" | "undo" | "ban" | "history" | "file-text" | "briefcase" | "copy" | "sparkles" | "send";

const SHAPES: Record<IconName, ReactNode> = {
  "all": <><path d="M4 4h6v6H4z"/><path d="M14 4h6v6h-6z"/><path d="M4 14h6v6H4z"/><path d="M14 14h6v6h-6z"/></>,
  "recent": <><path d="M12 7v5l3 2"/><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></>,
  "pin": <><path d="m8 4 8 0-1 6 3 3v2H6v-2l3-3-1-6ZM12 15v6"/></>,
  "trash": <><path d="M3.5 6.5h17M9 6.5V4h6v2.5M6 6.5l1 14h10l1-14"/><path d="M10 10v7m4-7v7"/></>,
  "folder": <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2h7.5A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-11Z"/>,
  "doc": <><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6"/><path d="M9 17h6"/></>,
  "sheet": <><path d="M3 4h18v16H3z"/><path d="M3 10h18"/><path d="M9 4v16"/></>,
  "image": <><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9" r="1.5"/><path d="m4 17 5-5 3.5 3 2.5-2 5 4"/></>,
  "file": <><path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/></>,
  "plus": <path d="M12 5v14M5 12h14"/>,
  "search": <><circle cx="10.8" cy="10.8" r="6.8"/><path d="m16 16 4.5 4.5"/></>,
  "upload": <><path d="M12 16V4m-5 5 5-5 5 5M4 16.5v2A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5v-2"/></>,
  "logout": <><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></>,
  "close": <path d="m6 6 12 12M18 6 6 18"/>,
  "eye": <><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
  "download": <><path d="M12 4v12m-5-5 5 5 5-5M4 19h16"/></>,
  "overview": <><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/></>,
  "files": <><path d="M7 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V5A1.5 1.5 0 0 1 7.5 3.5Z"/><path d="M14 4v4h4M9 12h6M9 16h6"/></>,
  "folder-open": <><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2h7.5"/><path d="m3 11 1.3-1h16.2a1.5 1.5 0 0 1 1.4 2l-2.1 6.5a2 2 0 0 1-1.9 1.5H5a2 2 0 0 1-1.9-2.5L3 11Z"/></>,
  "folder-plus": <><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6H10l2 2h7.5A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5v-11Z"/><path d="M12 11v6m-3-3h6"/></>,
  "star": <path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>,
  "clock": <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/></>,
  "tools": <><path d="M14.5 6.5a4.5 4.5 0 0 0-5.9 5.9L3.5 17.5a2.1 2.1 0 0 0 3 3l5.1-5.1a4.5 4.5 0 0 0 5.9-5.9l-3 3-3-3 3-3Z"/></>,
  "filter": <><path d="M4 6h16M7 12h10M10 18h4"/><circle cx="8" cy="6" r="1.4" fill="currentColor" stroke="none"/><circle cx="15" cy="12" r="1.4" fill="currentColor" stroke="none"/></>,
  "sun": <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></>,
  "moon": <path d="M20.5 14.2A8.5 8.5 0 0 1 9.8 3.5 8.5 8.5 0 1 0 20.5 14.2Z"/>,
  "theme-auto": <><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8m-4-4v4M12 7v7m-3.5-3.5h7"/></>,
  "user": <><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20a7.5 7.5 0 0 1 15 0"/></>,
  "refresh": <><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/></>,
  "arrow-up-right": <><path d="M7 17 17 7M7 7h10v10"/></>,
  "arrow-left": <><path d="m14 18-6-6 6-6M8 12h12"/></>,
  "arrow-down": <><path d="M12 4v15m-6-6 6 6 6-6"/></>,
  "chevron-right": <path d="m9 18 6-6-6-6"/>,
  "more": <><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></>,
  "menu": <path d="M4 6h16M4 12h16M4 18h16"/>,
  "grid": <><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></>,
  "list": <><path d="M9 6h12M9 12h12M9 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01" strokeWidth="3"/></>,
  "compact": <path d="M4 5h16M4 10h16M4 15h16M4 20h16"/>,
  "activity": <path d="M3 12h4l3-8 4 16 3-8h4"/>,
  "inbox": <><path d="M4 4h16l2 11v4H2v-4L4 4Z"/><path d="M2 14h5l2 3h6l2-3h5"/></>,
  "share": <><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.7 10.7 6.6-4.4m-6.6 7 6.6 4.4"/></>,
  "database": <><ellipse cx="12" cy="5" rx="8.5" ry="3"/><path d="M3.5 5v14c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3V5M3.5 12c0 1.7 3.8 3 8.5 3s8.5-1.3 8.5-3"/></>,
  "route": <><circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M8.5 18H12a3 3 0 0 0 3-3V9a3 3 0 0 1 3-3"/></>,
  "check": <path d="m5 12 4 4L19 6"/>,
  "alert": <><path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5m0 3h.01"/></>,
  "edit": <><path d="m4 16.5-.8 4.3 4.3-.8L19 8.5 15.5 5 4 16.5Z"/><path d="m13.8 6.7 3.5 3.5"/></>,
  "undo": <><path d="M9 14 4 9l5-5"/><path d="M4 9h9a7 7 0 0 1 0 14h-2"/></>,
  "ban": <><circle cx="12" cy="12" r="9"/><path d="m5.6 5.6 12.8 12.8"/></>,
  "history": <><path d="M3 12a9 9 0 1 0 2.6-6.4L3 8"/><path d="M3 3v5h5m4-1v5l3 2"/></>,
  "file-text": <><path d="M7 3.5h7l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V5A1.5 1.5 0 0 1 7 3.5Z"/><path d="M14 4v4h4M9 12h6M9 16h6"/></>,
  "briefcase": <><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5.5A1.5 1.5 0 0 1 9.5 4h5A1.5 1.5 0 0 1 16 5.5V7M3 12h18M10 12v2h4v-2"/></>,
  "copy": <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h3"/></>,
  "sparkles": <><path d="m12 3 1.4 5.6L19 10l-5.6 1.4L12 17l-1.4-5.6L5 10l5.6-1.4L12 3Z"/><path d="m19 15 .7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7L19 15ZM5 3l.6 1.9L7.5 5.5l-1.9.6L5 8l-.6-1.9L2.5 5.5l1.9-.6L5 3Z"/></>,
  "send": <><path d="m22 2-7 20-4-9-9-4 20-7Z"/><path d="M22 2 11 13"/></>,
};

export function kindIconName(kind: string): IconName {
  if (kind === "PDF" || kind === "Word") return "doc";
  if (kind === "Excel") return "sheet";
  if (kind === "รูปภาพ") return "image";
  return "file";
}

export function Icon({ name, size = 16, className = "" }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      className={"ui-icon " + className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={name}
    >
      {SHAPES[name]}
    </svg>
  );
}
