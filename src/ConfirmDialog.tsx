import { useEffect, useRef, useState } from "react";

// A small in-app confirmation box. Replaces the browser's plain popup.
// Usage: const ok = await askConfirm("ลบไฟล์นี้?", { danger: true });

type Request = {
  message: string;
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  danger: boolean;
  resolve: (ok: boolean) => void;
};

type Options = { title?: string; confirmLabel?: string; cancelLabel?: string; danger?: boolean };

let show: ((request: Request) => void) | null = null;

export function askConfirm(message: string, options: Options = {}): Promise<boolean> {
  return new Promise((resolve) => {
    const request: Request = {
      message,
      title: options.title ?? "ยืนยันการทำรายการ",
      confirmLabel: options.confirmLabel ?? "ยืนยัน",
      cancelLabel: options.cancelLabel ?? "ยกเลิก",
      danger: options.danger ?? false,
      resolve,
    };
    if (show) show(request);
    else resolve(window.confirm(message)); // fallback if the host is not mounted yet
  });
}

export function ConfirmHost() {
  const [request, setRequest] = useState<Request | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    show = (next) => {
      setRequest((prev) => {
        prev?.resolve(false);
        return next;
      });
    };
    return () => { show = null; };
  }, []);

  useEffect(() => {
    if (!request) return;
    const previous = document.activeElement as HTMLElement | null;
    // Focus the safe choice first so an accidental Enter does not delete anything.
    cancelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close(false);
      if (event.key === "Tab") {
        const items = [cancelRef.current, confirmRef.current].filter(Boolean) as HTMLButtonElement[];
        if (items.length === 0) return;
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        event.preventDefault();
        const next = event.shiftKey ? (index <= 0 ? items.length - 1 : index - 1) : (index + 1) % items.length;
        items[next].focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previous?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);

  const close = (ok: boolean) => {
    setRequest((current) => {
      current?.resolve(ok);
      return null;
    });
  };

  if (!request) return null;
  const titleId = "confirm-title";
  const descId = "confirm-desc";
  return (
    <div className="v2-dialog-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) close(false); }}>
      <div className="v2-dialog confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={descId}>
        <h2 id={titleId}>{request.title}</h2>
        <p id={descId} className="confirm-message">{request.message}</p>
        <div className="confirm-actions">
          <button ref={cancelRef} type="button" className="v2-btn" onClick={() => close(false)}>{request.cancelLabel}</button>
          <button ref={confirmRef} type="button" className={"v2-btn " + (request.danger ? "v2-danger" : "v2-primary")} onClick={() => close(true)}>{request.confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}
