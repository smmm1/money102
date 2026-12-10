import { lazy, Suspense } from "react";

const DocumentArchive = lazy(() => import("./DocumentArchive"));
const ArchiveIntelligence = lazy(() => import("./ArchiveIntelligence"));
const ArchiveAI = lazy(() => import("./ArchiveAI"));
const PublicShare = lazy(() => import("./PublicShare"));
const PublicUploadRequest = lazy(() => import("./PublicUploadRequest"));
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
  const isIntelligence = route === "/intelligence" || new URLSearchParams(window.location.search).get("page") === "intelligence";
  const isAssistant = route === "/assistant";
  const isShare = route.startsWith("/share/");
  const isUploadRequest = route.startsWith("/request/");
  return (
    <Suspense fallback={<AppLoading />}>
      {isBackoffice ? <OwnerBackoffice /> : isAssistant ? <ArchiveAI /> : isIntelligence ? <ArchiveIntelligence /> : isShare ? <PublicShare /> : isUploadRequest ? <PublicUploadRequest /> : <DocumentArchive />}

    </Suspense>
  );
}
