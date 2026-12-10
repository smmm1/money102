import ArchiveIcon from "./ArchiveIcon";

type BrandedLoadingProps = {
  message?: string;
};

export default function BrandedLoading({ message = "กำลังเปิดคลังเอกสาร…" }: BrandedLoadingProps) {
  return (
    <main className="bm-loading-shell" role="status" aria-live="polite" aria-busy="true">
      <div className="bm-loading-card">
        <span className="papra-brand-mark bm-loading-mark" aria-hidden="true">b.</span>
        <span className="bm-loading-indicator" aria-hidden="true">
          <ArchiveIcon name="loader-circle" size={18} />
        </span>
        <p>{message}</p>
        <span className="bm-loading-caption">BACKUPMILKY</span>
      </div>
    </main>
  );
}
