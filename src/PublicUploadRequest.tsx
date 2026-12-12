import { useEffect, useRef, useState } from "react";
import { getApiBaseUrl } from "./lib/auth-api";
import { Icon } from "./icons";
import BrandMark from "./BrandMark";

type RequestInfo = { title: string; description: string; folderName: string; expiresAt: string; maxFileBytes: number };

const MAX_FILE_BYTES = 20 * 1024 * 1024;
const sizeLabel = (n: number) => (n < 1024 ? n + " B" : n < 1024 * 1024 ? (n / 1024).toFixed(1) + " KB" : (n / 1024 / 1024).toFixed(1) + " MB");

export default function PublicUploadRequest() {
  const base = getApiBaseUrl();
  const token = window.location.pathname.split("/").filter(Boolean).at(-1) || "";
  const [info, setInfo] = useState<RequestInfo | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch(base + "/api/public-upload-requests/" + encodeURIComponent(token), { cache: "no-store" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(payload.error || "เปิดลิงก์ไม่สำเร็จ");
        if (alive) setInfo(payload.request);
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : "ไม่สามารถเปิดลิงก์ได้");
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [base, token]);

  function choose(next: File | null) {
    setFile(next);
    setError("");
    setSuccess("");
  }

  async function upload() {
    if (!file) return;
    if (file.size > MAX_FILE_BYTES) {
      setError("ไฟล์มีขนาดเกิน 20 MB");
      return;
    }
    setBusy(true);
    setError("");
    setSuccess("");
    try {
      const form = new FormData();
      form.append("file", file, file.name);
      const response = await fetch(base + "/api/public-upload-requests/" + encodeURIComponent(token) + "/upload", { method: "POST", body: form, cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.error || "ส่งไฟล์ไม่สำเร็จ");
      setSuccess("ส่ง " + payload.name + " เรียบร้อยแล้ว");
      setFile(null);
      if (input.current) input.current.value = "";
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "อัปโหลดไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const tooLarge = Boolean(file && file.size > MAX_FILE_BYTES);

  return (
    <main className="ps">
      <header className="ps-top">
        <div className="ps-brand"><BrandMark className="ps-mark" />Backupmilky</div>
        <span className="ps-tag">ขอไฟล์</span>
      </header>

      <section className="ps-wrap ps-narrow">
        {busy && !info ? (
          <div className="ps-state"><p role="status">กำลังตรวจสอบลิงก์…</p></div>
        ) : !info ? (
          <div className="ps-state" role="alert"><h1>ไม่สามารถเปิดคำขอได้</h1><p>{error}</p></div>
        ) : (
          <>
            <div className="ps-title">
              <h1>{info.title}</h1>
              {info.description && <p className="ps-desc">{info.description}</p>}
            </div>

            <dl className="ps-meta">
              <div><dt>โฟลเดอร์ปลายทาง</dt><dd>{info.folderName}</dd></div>
              <div><dt>ขนาดสูงสุด</dt><dd>20 MB ต่อไฟล์</dd></div>
              <div><dt>หมดอายุ</dt><dd>{new Date(info.expiresAt).toLocaleString("th-TH")}</dd></div>
            </dl>

            <button
              type="button"
              className={"ps-drop" + (dragging ? " is-over" : "") + (file ? " has-file" : "")}
              onClick={() => input.current?.click()}
              onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => { e.preventDefault(); setDragging(false); choose(e.dataTransfer.files[0] ?? null); }}
              disabled={busy}
            >
              <Icon name="upload" size={22} />
              <strong>{file ? file.name : "ลากไฟล์มาวาง หรือกดเพื่อเลือก"}</strong>
              <span>{file ? sizeLabel(file.size) + (tooLarge ? " · เกินขนาดที่กำหนด" : "") : "ไฟล์ละไม่เกิน 20 MB"}</span>
            </button>
            <input id="external-upload-file" ref={input} type="file" hidden onChange={(e) => choose(e.target.files?.[0] ?? null)} />

            <div className="ps-actions">
              {file && <button type="button" className="ps-btn" onClick={() => choose(null)} disabled={busy}>เลือกไฟล์ใหม่</button>}
              <button type="button" className="ps-btn ps-primary" onClick={() => void upload()} disabled={busy || !file || tooLarge}>{busy ? "กำลังส่ง…" : "ส่งไฟล์"}</button>
            </div>

            {success && <p className="ps-ok" role="status">{success}</p>}
            {error && <p className="ps-error" role="alert">{error}</p>}

            <p className="ps-note">ระบบจะบันทึกไฟล์เข้าคลังของเจ้าของลิงก์โดยตรง</p>
          </>
        )}
      </section>

      <footer className="ps-foot">ลิงก์นี้จำกัดตามวันหมดอายุที่เจ้าของกำหนด</footer>
    </main>
  );
}
