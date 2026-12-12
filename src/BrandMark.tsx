type BrandMarkProps = {
  className?: string;
};

// Single logo used everywhere in the app: an ink tile with a page and a fold, matching public/favicon.svg.
export default function BrandMark({ className = "" }: BrandMarkProps) {
  return (
    <svg className={className} viewBox="0 0 64 64" aria-hidden="true" focusable="false">
      <rect x="3" y="3" width="58" height="58" rx="16" fill="#16202c"/><path d="M22 14h15l9 9v27a4 4 0 0 1-4 4H22a4 4 0 0 1-4-4V18a4 4 0 0 1 4-4z" fill="#fff"/><path d="M37 14v9h9" fill="none" stroke="#16202c" stroke-width="2.2" stroke-linejoin="round"/><rect x="25" y="34" width="16" height="2.6" rx="1.3" fill="#16202c"/><rect x="25" y="41" width="10" height="2.6" rx="1.3" fill="#16202c"/>
    </svg>
  );
}
