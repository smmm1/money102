import { lazy, Suspense } from "react";

const DocumentArchive = lazy(() => import("./DocumentArchive"));
const ArchiveIntelligence = lazy(() => import("./ArchiveIntelligence"));
const ArchiveAI = lazy(() => import("./ArchiveAI"));
const PublicShare = lazy(() => import("./PublicShare"));
const OwnerBackoffice = lazy(() => import("./OwnerBackoffice"));

function AppLoading() {
  return (
    <main className="papra-login-shell" aria-live="polite">
      <div className="papra-login-card">
        <div className="papra-brand-mark">b.</div>
        <p>กำลังเปิดคลังเอกสาร…</p>
      </div>
    </main>
  );
}

export default function App() {
  const route = window.location.pathname.replace(/\/+$/, "");
  const isBackoffice = route === "/backoffice" || new URLSearchParams(window.location.search).get("view") === "backoffice";
  const isIntelligence = route === "/intelligence";
  const isAssistant = route === "/assistant";
  const isShare = route.startsWith("/share/");
  return (
    <Suspense fallback={<AppLoading />}>
      {isBackoffice ? <OwnerBackoffice /> : isAssistant ? <ArchiveAI /> : isIntelligence ? <ArchiveIntelligence /> : isShare ? <PublicShare /> : <DocumentArchive />}
      {!isBackoffice && !isIntelligence && !isAssistant && !isShare && Boolean(sessionStorage.getItem("backupmilky.session")) && (
        <>
          <a href="/assistant" aria-label="เปิด AI ผู้ช่วยเอกสาร" style={{ position: "fixed", right: 18, bottom: 92, zIndex: 80, padding: "10px 14px", borderRadius: 999, background: "#385b43", color: "#fff", textDecoration: "none", fontSize: 13, fontWeight: 700, boxShadow: "0 4px 18px #0002" }}>AI เอกสาร ✦</a>
          <a href="/intelligence" aria-label="เปิดเครื่องมือจัดการคลัง" style={{ position: "fixed", right: 18, bottom: 144, zIndex: 80, padding: "10px 14px", borderRadius: 999, background: "#35483a", color: "#fff", textDecoration: "none", fontSize: 13, fontWeight: 600, boxShadow: "0 4px 18px #0002" }}>เครื่องมือคลัง ↗</a>
        </>
      )}
    </Suspense>
  );
}
