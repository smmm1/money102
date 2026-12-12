type BrandedLoadingProps = {
  message?: string;
};

export default function BrandedLoading({ message = "กำลังเปิดคลังเอกสาร…" }: BrandedLoadingProps) {
  return (
    <div className="ui-loading" role="status" aria-live="polite" aria-busy="true">
      <div className="ui-loading-card">
        <span className="ui-loading-mark" aria-hidden="true">B</span>
        <span className="ui-loading-spin" aria-hidden="true" />
        <p>{message}</p>
      </div>
    </div>
  );
}
