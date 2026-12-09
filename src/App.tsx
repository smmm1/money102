import { lazy, Suspense } from "react";

const DocumentArchive = lazy(() => import("./DocumentArchive"));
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
  const isBackoffice = window.location.pathname.replace(/\/+$/, "") === "/backoffice";
  return (
    <Suspense fallback={<AppLoading />}>
      {isBackoffice ? <OwnerBackoffice /> : <DocumentArchive />}
    </Suspense>
  );
}
