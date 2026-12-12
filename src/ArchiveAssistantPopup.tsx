import { useEffect, useRef, useState } from "react";
import { getApiBaseUrl, SESSION_STORAGE_KEY } from "./lib/auth-api";
import type { DocumentRecord } from "./lib/document-api";
import { Icon as ArchiveIcon } from "./icons";

type Match = { documentId: string; page: number | null; location: string; quote: string; reason: string; confidence: number; verified: boolean };
type Result = { answer: string; matches: Match[]; notFound: boolean; indexedDocuments?: number; totalDocuments?: number };
type Message = { role: "user" | "assistant"; text: string; matches?: Match[]; error?: boolean };

export default function ArchiveAssistantPopup({ documents, onOpenDocument }: { documents: DocumentRecord[]; onOpenDocument: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState<"chat" | "documents">("chat");
  const [messages, setMessages] = useState<Message[]>([{ role: "assistant", text: "สวัสดีครับ คุยกันได้เลย จะถามความรู้ทั่วไป ขอคำแนะนำ หรือระดมความคิดก็ได้ครับ" }]);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);
  const base = getApiBaseUrl();

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy, open]);

  const send = async () => {
    const query = input.trim();
    if (!query || busy) return;
    const token = sessionStorage.getItem(SESSION_STORAGE_KEY) || "";
    if (!token || !base) { setError("เซสชันหมดอายุ กรุณาเข้าสู่ระบบใหม่"); return; }
    setInput("");
    setError("");
    setMessages(current => [...current, { role: "user", text: query }]);
    setBusy(true);
    try {
      const history = [...messages, { role: "user" as const, text: query }];
      const endpoint = mode === "chat" ? "/api/archive/ai/chat" : "/api/archive/ai/assistant";
      const requestBody = mode === "chat"
        ? { messages: history.slice(-8).map(item => ({ role: item.role === "assistant" ? "model" : "user", text: item.text })) }
        : { query };
      const response = await fetch(base + endpoint, {
        method: "POST",
        headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
        cache: "no-store",
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (response.status === 409 || payload.needsIndex) {
          setMessages(current => [...current, { role: "assistant", text: "ตอนนี้ยังไม่มีข้อความที่จัดทำดัชนีเพียงพอสำหรับคำถามนี้ เปิดผู้ช่วย AI แบบเต็มหน้าเพื่อให้ระบบอ่านข้อความจากไฟล์ก่อน แล้วกลับมาถามในหน้าต่างนี้ได้ครับ", error: true }]);
          return;
        }
        throw new Error(payload.error || "ส่งคำถามไม่สำเร็จ (" + response.status + ")");
      }
      const result = payload as Result;
      setMessages(current => [...current, { role: "assistant", text: result.answer || (mode === "chat" ? "ยังไม่มีคำตอบ ลองถามอีกครั้งได้ครับ" : "ไม่พบคำตอบจากเอกสารที่อ่านได้"), matches: mode === "documents" && Array.isArray(result.matches) ? result.matches : [] }]);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "เชื่อมต่อ AI ไม่สำเร็จ";
      setError(message);
      setMessages(current => [...current, { role: "assistant", text: message, error: true }]);
    } finally {
      setBusy(false);
    }
  };

  const docName = (id: string) => documents.find(doc => doc.id === id)?.name || "เปิดเอกสาร";
  return <>
    {open && <section role="dialog" aria-label="AI ผู้ช่วยเอกสาร" className="backupmilky-ai-popup">
      <header className="backupmilky-ai-popup-header">
        <div className="backupmilky-ai-popup-brand"><span className="backupmilky-ai-popup-mark"><ArchiveIcon name="sparkles" size={18} /></span><span><strong>AI ผู้ช่วยเอกสาร</strong><small>ค้นหาจากคลังส่วนตัวของคุณ</small></span></div>
        <div className="backupmilky-ai-popup-actions"><a href="/?page=assistant" title="เปิดผู้ช่วยเต็มหน้า" aria-label="เปิดผู้ช่วยเต็มหน้า"><ArchiveIcon name="arrow-up-right" size={16} /></a><button type="button" onClick={() => setOpen(false)} aria-label="ปิดแชต"><ArchiveIcon name="close" size={16} /></button></div>
      </header>
      <div className="backupmilky-ai-mode" role="group" aria-label="โหมด AI">
        <button type="button" className={mode === "chat" ? "is-active" : ""} onClick={() => { setMode("chat"); setError(""); }}>คุยทั่วไป</button>
        <button type="button" className={mode === "documents" ? "is-active" : ""} onClick={() => { setMode("documents"); setError(""); }}>ถามเอกสาร</button>
      </div>
      <div className="backupmilky-ai-popup-messages" aria-live="polite">
        {messages.map((message, index) => <article key={index} className={"backupmilky-ai-message " + (message.role === "user" ? "is-user" : "is-assistant")}>
          <p>{message.text}</p>
          {message.error && message.text.includes("จัดทำดัชนี") && <a className="backupmilky-ai-full-link" href="/?page=assistant">เปิดผู้ช่วยเต็มหน้าเพื่อเตรียมเอกสาร <ArchiveIcon name="arrow-up-right" size={13} /></a>}
          {message.matches?.length ? <div className="backupmilky-ai-matches">{message.matches.map((match, matchIndex) => <button type="button" key={match.documentId + "-" + matchIndex} onClick={() => { onOpenDocument(match.documentId); setOpen(false); }}><strong>{docName(match.documentId)}</strong><span>{match.page ? "หน้า " + match.page : match.location || "พบข้อมูลที่เกี่ยวข้อง"} · {Math.round(match.confidence * 100)}%</span>{match.quote && <small>“{match.quote}”</small>}</button>)}</div> : null}
        </article>)}
        {busy && <div className="backupmilky-ai-typing"><i/><i/><i/> กำลังค้นเอกสาร…</div>}
        <div ref={endRef}/>
      </div>
      {error && <div className="backupmilky-ai-popup-error">{error}</div>}
      <form className="backupmilky-ai-popup-form" onSubmit={event => { event.preventDefault(); void send(); }}>
        <textarea value={input} onChange={event => setInput(event.target.value)} onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); void send(); } }} placeholder={mode === "chat" ? "พิมพ์ข้อความเพื่อคุยกับ AI…" : "ถามเกี่ยวกับเอกสารในคลัง…"} rows={1} maxLength={1200} disabled={busy}/>
        <button type="submit" disabled={busy || !input.trim()} aria-label="ส่งข้อความ"><ArchiveIcon name="send" size={16} /></button>
      </form>
      <footer className="backupmilky-ai-popup-foot">{mode === "chat" ? "แชตทั่วไป · ไม่ต้องเลือกเอกสาร" : "โหมดเอกสาร · อ้างอิงจากไฟล์ในคลังของคุณ"}</footer>
    </section>}
    <button type="button" className={"backupmilky-ai-fab " + (open ? "is-open" : "")} onClick={() => { setOpen(value => !value); setError(""); }} aria-label={open ? "ปิด AI ผู้ช่วยเอกสาร" : "เปิด AI ผู้ช่วยเอกสาร"} title="AI ผู้ช่วยเอกสาร">
      <span aria-hidden="true"><ArchiveIcon name={open ? "close" : "sparkles"} size={22} /></span><small>AI</small>
    </button>
    <style>{`
      .backupmilky-ai-fab{position:fixed;right:22px;bottom:24px;z-index:1200;width:62px;height:62px;border:0;border-radius:50%;background:#385b43;color:#fff;box-shadow:0 8px 28px #1c382b40;display:flex;align-items:center;justify-content:center;gap:3px;cursor:pointer;font:inherit}
      .backupmilky-ai-fab span{font-size:23px;line-height:1}.backupmilky-ai-fab small{font-size:10px;font-weight:800}.backupmilky-ai-fab.is-open{background:#263b2d}
      .backupmilky-ai-popup{position:fixed;right:22px;bottom:98px;z-index:1200;width:min(390px,calc(100vw - 28px));height:min(590px,calc(100dvh - 130px));display:flex;flex-direction:column;overflow:hidden;border:1px solid var(--papra-border,#e3e7e1);border-radius:18px;background:var(--papra-card,#fff);color:var(--papra-text,#292d29);box-shadow:0 18px 60px #18271d35}
      .backupmilky-ai-popup-header{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid var(--papra-border,#e7e9e4)}
      .backupmilky-ai-popup-brand{display:flex;align-items:center;gap:10px}.backupmilky-ai-popup-mark{width:36px;height:36px;display:grid;place-items:center;border-radius:12px;background:#e9f0e9;color:#385b43;font-size:20px}.backupmilky-ai-popup-brand strong,.backupmilky-ai-popup-brand small{display:block}.backupmilky-ai-popup-brand strong{font-size:14px}.backupmilky-ai-popup-brand small{font-size:11px;opacity:.65;margin-top:2px}
      .backupmilky-ai-popup-actions{display:flex;gap:8px}.backupmilky-ai-popup-actions a,.backupmilky-ai-popup-actions button{width:32px;height:32px;display:grid;place-items:center;border:1px solid var(--papra-border,#e7e9e4);border-radius:9px;background:transparent;color:inherit;text-decoration:none;font:inherit;font-size:18px;cursor:pointer}
      .backupmilky-ai-mode{display:flex;gap:5px;padding:8px 12px 0}.backupmilky-ai-mode button{flex:1;border:1px solid var(--papra-border,#e7e9e4);border-radius:9px;padding:8px;background:transparent;color:inherit;font:inherit;font-size:12px;font-weight:650;cursor:pointer}.backupmilky-ai-mode button.is-active{background:#e9f0e9;border-color:#c8d8c9;color:#31543b}
      .backupmilky-ai-popup-messages{flex:1;min-height:0;overflow:auto;padding:14px;display:flex;flex-direction:column;gap:12px}.backupmilky-ai-message{max-width:92%;padding:10px 12px;border-radius:14px;font-size:13px;line-height:1.55;white-space:pre-wrap;overflow-wrap:anywhere}.backupmilky-ai-message p{margin:0}.backupmilky-ai-message.is-assistant{align-self:flex-start;background:var(--papra-bg,#f4f6f2);border:1px solid var(--papra-border,#e7e9e4)}.backupmilky-ai-message.is-user{align-self:flex-end;background:#385b43;color:#fff}
      .backupmilky-ai-matches{display:grid;gap:7px;margin-top:10px}.backupmilky-ai-matches button{width:100%;display:grid;gap:3px;text-align:left;padding:9px;border:1px solid var(--papra-border,#dfe3dc);border-radius:10px;background:var(--papra-card,#fff);color:inherit;cursor:pointer}.backupmilky-ai-matches button strong{font-size:12px}.backupmilky-ai-matches button span,.backupmilky-ai-matches button small{font-size:11px;opacity:.7}.backupmilky-ai-full-link{display:inline-block;margin-top:8px;color:#385b43;font-size:12px;font-weight:700}
      .backupmilky-ai-typing{align-self:flex-start;display:flex;align-items:center;gap:4px;padding:8px 10px;color:var(--papra-muted,#727970);font-size:12px}.backupmilky-ai-typing i{width:5px;height:5px;border-radius:50%;background:#78927b;animation:backupmilky-ai-pulse 1s infinite alternate}.backupmilky-ai-typing i:nth-child(2){animation-delay:.2s}.backupmilky-ai-typing i:nth-child(3){animation-delay:.4s}@keyframes backupmilky-ai-pulse{to{opacity:.25;transform:translateY(-2px)}}
      .backupmilky-ai-popup-error{padding:0 14px 8px;color:#a13e32;font-size:11px}.backupmilky-ai-popup-form{display:flex;gap:8px;align-items:flex-end;padding:10px 12px;border-top:1px solid var(--papra-border,#e7e9e4)}.backupmilky-ai-popup-form textarea{flex:1;min-width:0;max-height:100px;resize:none;border:1px solid var(--papra-border,#dfe3dc);border-radius:12px;padding:10px 12px;background:var(--papra-input,#fff);color:inherit;font:inherit;font-size:13px;outline-offset:2px}.backupmilky-ai-popup-form button{width:38px;height:38px;flex:none;border:0;border-radius:11px;background:#385b43;color:white;font-size:22px;cursor:pointer}.backupmilky-ai-popup-form button:disabled{opacity:.45;cursor:not-allowed}.backupmilky-ai-popup-foot{padding:0 14px 10px;text-align:center;font-size:10px;opacity:.55}
      @media(max-width:520px){.backupmilky-ai-fab{right:14px;bottom:86px;width:54px;height:54px}.backupmilky-ai-popup{right:8px;bottom:148px;width:calc(100vw - 16px);height:min(590px,calc(100dvh - 170px))}}
    `}</style>
  </>;
}
