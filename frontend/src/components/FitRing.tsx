export function FitRing({ value, size = 40 }: { value: number; size?: number }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }} aria-label={`Fit score ${value}`}>
      <svg viewBox="0 0 40 40" className="size-full -rotate-90" aria-hidden>
        <circle cx="20" cy="20" r={r} fill="none" className="stroke-concrete-2" strokeWidth="4" />
        <circle cx="20" cy="20" r={r} fill="none" className={value >= 85 ? "stroke-ink" : "stroke-soft"} strokeWidth="4" strokeLinecap="round" strokeDasharray={`${(c * value) / 100} ${c}`} />
      </svg>
      <span className="absolute inset-0 grid place-items-center font-semibold tabular-nums" style={{ fontSize: size * 0.3 }}>{value}</span>
    </span>
  );
}
