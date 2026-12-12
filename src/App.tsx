import { lazy, Suspense } from "react";
import BrandedLoading from "./BrandedLoading";

const DocumentArchive = lazy(() => import("./DocumentArchive"));
const ArchiveIntelligence = lazy(() => import("./ArchiveIntelligence"));
const ArchiveAI = lazy(() => import("./ArchiveAI"));
const PublicShare = lazy(() => import("./PublicShare"));
const PublicUploadRequest = lazy(() => import("./PublicUploadRequest"));
const OwnerBackoffice = lazy(() => import("./OwnerBackoffice"));

export default function App() {
  const route = window.location.pathname.replace(/\/+$/, "");
  const isBackoffice = route === "/backoffice" || new URLSearchParams(window.location.search).get("view") === "backoffice";
  const isIntelligence = route === "/intelligence" || new URLSearchParams(window.location.search).get("page") === "intelligence";
  const isAssistant = route === "/assistant" || new URLSearchParams(window.location.search).get("page") === "assistant";
  const isShare = route.startsWith("/share/");
  const isUploadRequest = route.startsWith("/request/");
  return (
    <Suspense fallback={<BrandedLoading />}>
      {isBackoffice ? <OwnerBackoffice /> : isAssistant ? <ArchiveAI /> : isIntelligence ? <ArchiveIntelligence /> : isShare ? <PublicShare /> : isUploadRequest ? <PublicUploadRequest /> : <DocumentArchive />}

    </Suspense>
  );
}
