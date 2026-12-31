import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { cn } from "@/lib/utils";

const steps = ["Account", "Profile", "First run"];

export function Steps({ current }: { current: number }) {
  return (
    <ol className="flex w-full max-w-[420px] gap-2" aria-label="Sign-up progress">
      {steps.map((s, i) => (
        <li key={s} className="flex-1" aria-current={i === current ? "step" : undefined}>
          <span className={cn("block h-1.5 rounded-full", i <= current ? "bg-ink" : "bg-concrete")} aria-hidden />
          <span className={cn("mt-2 flex items-center gap-1 text-sm", i === current ? "font-semibold" : "text-soft")}>
            {i < current && <Check className="size-3.5" aria-hidden />}
            {s}
          </span>
        </li>
      ))}
    </ol>
  );
}

export function OnboardingHeader({ step }: { step: number }) {
  return (
    <header className="sticky top-0 z-30 border-b border-border bg-paper/85 backdrop-blur-md">
      <div className="mx-auto flex h-[72px] max-w-[1240px] items-center gap-6 px-5 sm:px-8">
        <a href="#home" aria-label="LeadScout home"><Logo /></a>
        <div className="hidden flex-1 justify-center md:flex"><Steps current={step} /></div>
        <div className="ml-auto md:ml-0"><ThemeToggle /></div>
      </div>
    </header>
  );
}

export function FooterBar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-0 z-30 border-t border-border bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-3 px-5 py-3.5 sm:px-8">{children}</div>
    </div>
  );
}
