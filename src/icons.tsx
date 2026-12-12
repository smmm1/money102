// One icon system for the workspace. All icons share a 24px grid, 1.8px stroke,
// round caps and joins, and inherit color from currentColor. Add new names here
// so every screen stays visually consistent and ready for motion later.
export type IconName =
  | "all" | "recent" | "pin" | "trash" | "folder" | "doc" | "sheet" | "image" | "file"
  | "plus" | "search" | "upload" | "logout" | "close" | "eye" | "download";

const PATHS: Record<IconName, string[]> = {
  all: ["M4 4h6v6H4z", "M14 4h6v6h-6z", "M4 14h6v6H4z", "M14 14h6v6h-6z"],
  recent: ["M12 7v5l3 2", "M3 12a9 9 0 1 0 3-6.7L3 8", "M3 3v5h5"],
  pin: ["M9 4h6l-1 6 3 3v2H7v-2l3-3z", "M12 15v6"],
  trash: ["M4 7h16", "M9 7V4h6v3", "M6 7l1 13h10l1-13"],
  folder: ["M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"],
  doc: ["M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z", "M14 3v5h5", "M9 13h6", "M9 17h6"],
  sheet: ["M3 4h18v16H3z", "M3 10h18", "M9 4v16"],
  image: ["M3 5h18v14H3z", "M8 10.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3", "M21 16l-5-5-8 8"],
  file: ["M6 3h8l4 4v14H6z", "M14 3v4h4"],
  plus: ["M12 5v14", "M5 12h14"],
  search: ["M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14", "M20 20l-4-4"],
  upload: ["M12 16V4", "M7 9l5-5 5 5", "M4 20h16"],
  logout: ["M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4", "M16 17l5-5-5-5", "M21 12H9"],
  close: ["M6 6l12 12", "M18 6L6 18"],
  eye: ["M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z", "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6"],
  download: ["M12 4v12", "M7 11l5 5 5-5", "M4 20h16"],
};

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
      {PATHS[name].map((d, i) => <path key={i} d={d} />)}
    </svg>
  );
}

// Maps a stored file kind to its icon.
export function kindIconName(kind: string): IconName {
  if (kind === "PDF" || kind === "Word") return "doc";
  if (kind === "Excel") return "sheet";
  if (kind === "รูปภาพ") return "image";
  return "file";
}
