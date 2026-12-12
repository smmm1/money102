import { useEffect, useMemo, useState } from "react";
import { getApiBaseUrl } from "./lib/auth-api";
import PreviewPane, { downloadBlob } from "./PreviewPane";
import { Icon } from "./icons";
import type { DocumentRecord } from "./lib/document-api";
import BrandMark from "./BrandMark";

type ShareInfo = { name: string; mimeType: string; size: number; expiresAt: string; passwordRequired: boolean; allowDownload: boolean };
type Blocked = "share_revoked" | "share_expired" | "share_unavailable" | "share_not_found";

const BLOCKED_TEXT: Record<Blocked, { title: string; body: string }> = {
  share_revoked: { title: "ลิงก์นี้ถูกปิดแล้ว", body: "เจ้าของคลังระงับการเข้าถึงลิงก์นี้ จึงไม่สามารถดูหรือดาวน์โหลดไฟล์ได้" },
  share_expired: { title: "ลิงก์นี้หมดอายุแล้ว", body: "ระยะเวลาการแชร์สิ้นสุดลงแล้ว ขอให้เจ้าของสร้างลิงก์ใหม่" },
  share_unavailable: { title: "ไฟล์นี้ไม่พร้อมใช้งาน", body: "ไฟล์อาจถูกย้ายหรือลบแล้ว ลองติดต่อเจ้าของไฟล์อีกครั้ง" },
  share_not_found: { title: "ไม่พบลิงก์นี้", body: "ตรวจสอบว่าคัดลอกลิงก์มาครบถ้วนแล้ว" },
};

const sizeLabel = (n: number) => (n < 1024 ? n + " B" : n < 1024 * 1024 ? (n / 1024).toFixed(1) + " KB" : (n / 1024 / 1024).toFixed(1) + " MB");

export default function PublicShare() {
  const base = getApiBaseUrl();
  const token = window.location.pathname.split("/").filter(Boolean).at(-1) || "";
  const [share, setShare] = useState<ShareInfo | null>(null);
  const [blocked, setBlocked] = useState<Blocked | "">("");
  const [loading, setLoading] = useState(true);
  const [password, setPassword] = useState("");
  const [accessToken, setAccessToken] = useState("");
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  const contentUrl = base + "/api/public-shares/" + encodeURIComponent(token) + "/content";
  const headers = useMemo<Record<string, string>>(() => (accessToken ? { Authorization: "Bearer " + accessToken } : {}) as Record<string, string>, [accessToken]);

  // Adapter so the shared preview pane can read this share's content.
  const api = useMemo(
    () => ({
      openContentBlob: async () => {
        const response = await fetch(contentUrl, { headers, cache: "no-store" });
        if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || "เปิดไฟล์ไม่สำเร็จ");
        return response.blob();
      },
      openContentStream: () => ({ url: contentUrl, headers }),
    }),
    [contentUrl, headers],
  );

  const markBlocked = (code?: string) => {
    if (code && code in BLOCKED_TEXT) setBlocked(code as Blocked);
  };

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const response = await fetch(base + "/api/public-shares/" + encodeURIComponent(token), { cache: "no-store" });
        const payload = await response.json().catch(() => ({}));
        if (!response.ok) {
          markBlocked(payload.code);
          throw new Error(payload.error || "ลิงก์นี้ไม่สามารถใช้งานได้");
        }
        if (alive) {
          setShare(payload.share);
          if (!payload.share.passwordRequired) setReady(true);
        }
      } catch (cause) {
        if (alive) setError(cause instanceof Error ? cause.message : "เปิดลิงก์ไม่สำเร็จ");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [base, token]);

  async function unlock() {
    setBusy(true);
    setError("");
    try {
      const response = await fetch(base + "/api/public-shares/" + encodeURIComponent(token) + "/unlock", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        markBlocked(payload.code);
        throw new Error(payload.error || "รหัสผ่านไม่ถูกต้อง");
      }
      setAccessToken(payload.accessToken);
      setReady(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ปลดล็อกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function download() {
    if (!share?.allowDownload) return;
    setDownloading(true);
    setError("");
    try {
      const response = await fetch(contentUrl + "?download=1", { headers, cache: "no-store" });
      if (!response.ok) {
        const payload = await response.json().catch(() => ({}));
        markBlocked(payload.code);
        throw new Error(payload.error || "ดาวน์โหลดไฟล์ไม่สำเร็จ");
      }
      downloadBlob(await response.blob(), share.name);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "ดาวน์โหลดไฟล์ไม่สำเร็จ");
    } finally {
      setDownloading(false);
    }
  }

  // Shape the share as the preview pane's document record.
  const doc: DocumentRecord | null = share
    ? {
        id: token,
        name: share.name,
        kind: "อื่นๆ",
        mimeType: share.mimeType,
        size: share.size,
        sha256: "",
        pinned: false,
        folderId: null,
        createdAt: share.expiresAt,
        updatedAt: share.expiresAt + "|" + token,
        deletedAt: null,
        purgeAt: null,
      }
    : null;

  return (
    <main className="ps">
      <header className="ps-top">
        <div className="ps-brand"><BrandMark className="ps-mark" />Backupmilky</div>
        <span className="ps-tag">ลิงก์แชร์</span>
      </header>

      <section className="ps-wrap">
        {blocked ? (
          <div className="ps-state" role="alert">
            <Icon name="close" size={28} />
            <h1>{BLOCKED_TEXT[blocked].title}</h1>
            <p>{BLOCKED_TEXT[blocked].body}</p>
          </div>
        ) : loading ? (
          <div className="ps-state"><p role="status">กำลังตรวจสอบลิงก์…</p></div>
        ) : !share ? (
          <div className="ps-state" role="alert"><h1>เปิดลิงก์ไม่ได้</h1><p>{error}</p></div>
        ) : (
          <>
            <div className="ps-head">
              <div className="ps-title">
                <h1>{share.name}</h1>
                <p>{sizeLabel(share.size)} · หมดอายุ {new Date(share.expiresAt).toLocaleString("th-TH")}</p>
              </div>
              {ready && share.allowDownload && (
                <button className="ps-btn ps-primary" onClick={() => void download()} disabled={downloading}>
                  <Icon name="download" size={15} />{downloading ? "กำลังดาวน์โหลด…" : "ดาวน์โหลด"}
                </button>
              )}
            </div>

            {!ready && share.passwordRequired && (
              <form
                className="ps-unlock"
                onSubmit={(e) => {
                  e.preventDefault();
                  void unlock();
                }}
              >
                <label htmlFor="share-password">ลิงก์นี้มีรหัสผ่าน</label>
                <input id="share-password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="กรอกรหัสผ่าน" />
                <button className="ps-btn ps-primary" type="submit" disabled={busy || !password}>{busy ? "กำลังตรวจสอบ…" : "เปิดไฟล์"}</button>
              </form>
            )}

            {!ready && !share.passwordRequired && (
              <button className="ps-btn ps-primary" onClick={() => setReady(true)}>ดูตัวอย่างไฟล์</button>
            )}

            {error && <p className="ps-error" role="alert">{error}</p>}

            {ready && doc && (
              <div className="ps-viewer">
                <PreviewPane key={token + ":" + accessToken} doc={doc} api={api} />
              </div>
            )}
          </>
        )}
      </section>

      <footer className="ps-foot">ลิงก์นี้จำกัดตามวันหมดอายุและสิทธิ์ที่เจ้าของกำหนด</footer>
    </main>
  );
}
