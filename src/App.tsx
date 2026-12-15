import { lazy, Suspense } from "react";
import BrandedLoading from "./BrandedLoading";
import { ConfirmHost } from "./ConfirmDialog";

const DocumentArchive = lazy(() => import("./DocumentArchive"));
const ArchiveIntelligence = lazy(() => import("./ArchiveIntelligence"));
const ArchiveAI = lazy(() => import("./ArchiveAI"));
const PublicShare = lazy(() => import("./PublicShare"));
const PublicUploadRequest = lazy(() => import("./PublicUploadRequest"));

export default function App() {
  const route = window.location.pathname.replace(/\/+$/, "");
  const isIntelligence = route === "/intelligence" || new URLSearchParams(window.location.search).get("page") === "intelligence";
  const isAssistant = route === "/assistant" || new URLSearchParams(window.location.search).get("page") === "assistant";
  const isShare = route.startsWith("/share/");
  const isUploadRequest = route.startsWith("/request/");
  return (
    <Suspense fallback={<BrandedLoading />}>
      {isAssistant ? <ArchiveAI /> : isIntelligence ? <ArchiveIntelligence /> : isShare ? <PublicShare /> : isUploadRequest ? <PublicUploadRequest /> : <DocumentArchive />}

      <ConfirmHost />
    </Suspense>
  );
}
