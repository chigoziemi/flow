/** Flow's mark: three stacked rows of work, offset like a current. */
export function LogoMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <rect x="2" y="3.5" width="14" height="4.5" rx="2.25" fill="var(--label-oxblood)" />
      <rect x="5" y="9.75" width="17" height="4.5" rx="2.25" fill="var(--label-ochre)" />
      <rect x="2" y="16" width="11" height="4.5" rx="2.25" fill="currentColor" />
    </svg>
  );
}

export function Logo({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2 ${className}`}>
      <LogoMark />
      <span className="font-serif text-[19px] leading-none tracking-tight">
        Flow
        <span className="sr-only"> by Regwell</span>
      </span>
    </span>
  );
}
