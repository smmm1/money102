type BrandedLoadingProps = {
  message?: string;
};

export default function BrandedLoading({ message = "กำลังเปิดคลังเอกสาร…" }: BrandedLoadingProps) {
  return (
    <div className="ui-loading" role="status" aria-live="polite" aria-busy="true">
      <span className="ui-loading-spin" aria-hidden="true" />
      <p>{message}</p>
    </div>
  );
}
