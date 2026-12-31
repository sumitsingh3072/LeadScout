import { cn } from "@/lib/utils";

/** tone "auto" flips to a yellow mark in dark mode; "dark" always stays black (for use on yellow). */
export function Logo({ mark, className, tone = "auto" }: { mark?: boolean; className?: string; tone?: "auto" | "dark" }) {
  const auto = tone === "auto";
  const box = auto ? "fill-[#111] dark:fill-yellow" : "fill-[#111]";
  const line = auto ? "stroke-[#fff] dark:stroke-[#111]" : "stroke-[#fff]";
  const dot = auto ? "fill-yellow dark:fill-[#111]" : "fill-yellow";
  const icon = (
    <svg viewBox="0 0 32 32" className={cn(mark ? className : "size-7")} aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="9" className={box} />
      <path d="M9 22V10.5" className={line} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <path d="M9 22h6" className={line} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="21" cy="13" r="4.2" fill="none" className={line} strokeWidth="2.4" />
      <path d="m24 16.2 3 3" className={line} strokeWidth="2.6" strokeLinecap="round" fill="none" />
      <circle cx="21" cy="13" r="1.6" className={dot} />
    </svg>
  );
  if (mark) return icon;
  return (
    <span className={cn("inline-flex items-center gap-2 text-[19px] font-semibold tracking-[-0.02em]", className)}>
      {icon}
      LeadScout
    </span>
  );
}
