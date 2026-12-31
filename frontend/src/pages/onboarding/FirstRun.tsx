import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, Loader2, Mail, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { City3D } from "@/components/City3D";
import { FitRing } from "@/components/FitRing";
import { appLeads, businessTypes, runSteps, signalOptions } from "@/data/app";
import { heroLeads } from "@/data/marketing";
import { estimateMatches, useStore } from "@/lib/store";
import { api, ApiError, live, type RunDetail } from "@/lib/api";
import { leadsChanged, minutesBetween, watchRun } from "@/lib/runs";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { FooterBar, OnboardingHeader, Steps } from "@/components/layout/OnboardingFrame";

type Phase = "setup" | "running" | "done";
const RUN_MS = 9000;

export function ScheduleControls({ compact }: { compact?: boolean }) {
  const { schedule, save } = useStore();
  return (
    <div className={cn("rounded-2xl border bg-white", compact ? "p-4" : "p-5")}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <Label htmlFor="sched" className="text-[15px] font-semibold">Run on a schedule</Label>
          <p className="mt-1 text-sm text-soft">
            {schedule.on ? "Runs by itself and emails you a digest." : "Off. Runs only when you press Run now."}
          </p>
        </div>
        <Switch id="sched" checked={schedule.on} onCheckedChange={(on) => save({ schedule: { on } })} />
      </div>
      {schedule.on && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="sched-every" className="text-sm text-soft">Every</Label>
            <Select value={schedule.every} onValueChange={(v) => save({ schedule: { every: v as typeof schedule.every } })}>
              <SelectTrigger id="sched-every" className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="day">Day</SelectItem>
                <SelectItem value="weekday">Weekday</SelectItem>
                <SelectItem value="week">Monday</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sched-at" className="text-sm text-soft">At</Label>
            <Select value={schedule.at} onValueChange={(v) => save({ schedule: { at: v } })}>
              <SelectTrigger id="sched-at" className="h-10 w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                {["07:00", "08:00", "09:00", "12:00", "18:00"].map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}
    </div>
  );
}

export function FirstRun() {
  const { profile, usage, set, refresh } = useStore();
  const estimate = estimateMatches(profile);
  const left = Math.max(0, usage.dailyCap - usage.leadsToday);
  const maxTarget = Math.max(25, Math.min(100, Math.floor(left / 5) * 5));
  const [target, setTarget] = useState(Math.min(maxTarget, Math.max(25, Math.round(estimate / 5) * 5)));
  const [phase, setPhase] = useState<Phase>("setup");
  const [p, setP] = useState(0);
  const [liveRun, setLiveRun] = useState<RunDetail | null>(null);
  const [starting, setStarting] = useState(false);

  const runNow = async () => {
    if (!live) {
      setPhase("running");
      return;
    }
    setStarting(true);
    try {
      const started = await api.startRun({ kind: "scout", limit: target });
      setPhase("running");
      const done = await watchRun(started.id, (run) => setLiveRun(run), { include: ["steps", "leads"], leadsLimit: 6 });
      setLiveRun(done);
      setPhase("done");
      if (done.status === "failed") toast.error(done.error ?? "The run failed.");
      if (done.status === "capped") toast("Stopped at today's free AI quota. The leads found so far are in your inbox.");
      leadsChanged();
      refresh();
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) toast.error("Today's free AI quota is used up. Try again after midnight Pacific time.");
      else if (e instanceof ApiError && e.status === 409) toast("A run is already going. Open the inbox to see it.");
      else toast.error(e instanceof Error ? e.message : "Couldn't start the run.");
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (live || phase !== "running") return;
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / RUN_MS);
      setP(k);
      if (k >= 1) {
        window.clearInterval(id);
        setPhase("done");
        set((s) => ({ firstRunDone: true, usage: { ...s.usage, leadsToday: s.usage.leadsToday + target } }));
      }
    }, 120);
    return () => window.clearInterval(id);
  }, [phase]); // eslint-disable-line react-hooks/exhaustive-deps

  const clamp = (x: number) => Math.max(0, Math.min(1, x));
  const demoStrong = Math.round(target * 0.285);
  const lr = live ? liveRun : null;
  const progress = lr ? lr.progress : p;
  const activeStep = lr?.steps ? lr.steps.findIndex((x) => x.state === "active") : -1;
  const step = lr ? (activeStep >= 0 ? activeStep : runSteps.length - 1) : Math.min(runSteps.length - 1, Math.floor(p * runSteps.length));
  const scanned = lr ? lr.counters.processed : Math.round(Math.min(1, p / 0.6) * target);
  const strongTotal = lr ? lr.counters.strong : demoStrong;
  const strong = lr ? lr.counters.strong : Math.round(clamp((p - 0.55) / 0.3) * demoStrong);
  const drafted = lr ? lr.counters.drafted : Math.round(clamp((p - 0.8) / 0.2) * demoStrong);
  const found = lr ? (lr.leads ?? []).filter((l) => l.fit >= 70) : appLeads.slice(0, Math.floor(Math.max(0, (p - 0.5) / 0.45) * 6));
  const runNumber = lr?.number ?? 1;
  const type = businessTypes.find((t) => t.id === profile.businessType)!;
  // Gemini free tier: about 12 leads a minute with two jobs at a time
  const minutes = Math.max(3, Math.round(target / 11));
  const took = lr ? minutesBetween(lr.startedAt, lr.finishedAt) ?? minutes : minutes;

  return (
    <div className="flex min-h-svh flex-col bg-paper">
      <OnboardingHeader step={2} />
      <div className="grid flex-1 grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <main className="px-5 pt-8 pb-12 sm:px-8 lg:pl-[max(2rem,calc((100vw-1240px)/2+2rem))] lg:pr-12">
          <div className="mb-8 md:hidden"><Steps current={2} /></div>

          {phase === "setup" && (
            <div className="max-w-[560px]">
              <h1 className="text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[44px]">Start your first run</h1>
              <p className="mt-3 text-[17px] text-soft">The agent finds businesses, reads their sites and drafts a first email for each strong fit. Nothing gets sent.</p>

              <dl className="mt-8 divide-y rounded-2xl border bg-white">
                {[
                  { k: "Looking for", v: type.label },
                  { k: "Industries", v: profile.industries.join(", ") || "Any" },
                  { k: "Regions", v: profile.regions.join(", ") || "Any" },
                  { k: "Signals", v: profile.signals.map((s) => signalOptions.find((o) => o.id === s)?.label).filter(Boolean).join(", ") || "None" },
                ].map((r) => (
                  <div key={r.k} className="flex gap-4 px-4 py-3 text-sm">
                    <dt className="w-28 shrink-0 text-soft">{r.k}</dt>
                    <dd className="font-medium">{r.v}</dd>
                  </div>
                ))}
                <div className="px-4 py-2.5"><a href="#profile-setup" className="text-sm font-semibold underline underline-offset-4">Edit profile</a></div>
              </dl>

              <div className="mt-6 rounded-2xl border bg-white p-5">
                <div className="flex items-baseline justify-between gap-4">
                  <Label htmlFor="target" className="text-[15px] font-semibold">Businesses to scan</Label>
                  <span className="text-2xl font-semibold tabular-nums">{target}</span>
                </div>
                <Slider id="target" className="mt-4" min={25} max={maxTarget} step={5} value={[target]} onValueChange={([v]) => setTarget(v)} aria-label="Businesses to scan" />
                <div className="mt-3 flex justify-between gap-3 text-sm text-soft"><span>25</span><span className="text-center">About {minutes} minutes · {left} free leads left today</span><span>{maxTarget}</span></div>
              </div>

              <div className="mt-4"><ScheduleControls /></div>
            </div>
          )}

          {phase !== "setup" && (
            <div className="max-w-[560px]" aria-live="polite">
              <h1 className="text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[44px]">
                {phase === "done" ? (strongTotal ? `${strongTotal} strong fits are ready` : "The run finished") : "Scouting now"}
              </h1>
              <p className="mt-3 text-[17px] text-soft">
                {phase === "done"
                  ? strongTotal ? "Each one has its reasons and a draft email waiting for your approval." : "No strong fits this time. Every lead it read is in your inbox with its score; try widening your profile."
                  : "You can close this tab. We’ll email you when the run finishes."}
              </p>

              <div className="mt-8">
                <div className="flex justify-between text-sm"><span className="font-medium">{phase === "done" ? "Finished" : runSteps[step].label}</span><span className="tabular-nums text-soft">{Math.round(progress * 100)}%</span></div>
                <Progress value={progress * 100} className="mt-2 h-2 bg-concrete-2 [&>*]:bg-ink" />
              </div>

              <div className="mt-6 grid grid-cols-3 divide-x rounded-2xl border bg-white">
                {[
                  { k: "Scanned", v: scanned },
                  { k: "Strong fits", v: strong },
                  { k: "Emails drafted", v: drafted },
                ].map((c) => (
                  <div key={c.k} className="px-4 py-3.5">
                    <div className="text-3xl font-semibold tabular-nums">{c.v}</div>
                    <div className="text-sm text-soft">{c.k}</div>
                  </div>
                ))}
              </div>

              <ol className="mt-6 space-y-1">
                {runSteps.map((s, i) => {
                  const state = phase === "done" || i < step ? "done" : i === step ? "now" : "next";
                  return (
                    <li key={s.label} className={cn("flex items-center gap-3 rounded-xl px-3 py-2.5", state === "now" && "bg-concrete-2")}>
                      <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", state === "done" ? "bg-ink text-paper" : state === "now" ? "bg-yellow text-[#111]" : "border border-input")}>
                        {state === "done" ? <Check className="size-4" /> : state === "now" ? <Loader2 className="size-4 animate-spin" /> : null}
                      </span>
                      <span className="min-w-0">
                        <span className={cn("block text-[15px] font-medium", state === "next" && "text-soft")}>{s.label}</span>
                        <span className="block text-sm text-soft">{s.detail}</span>
                      </span>
                    </li>
                  );
                })}
              </ol>

              {found.length > 0 && (
                <div className="mt-6">
                  <h2 className="text-sm font-semibold">Strong fits so far</h2>
                  <ul className="mt-2 space-y-2">
                    {found.map((l) => (
                      <li key={l.id} className="flex animate-in items-center gap-3 rounded-xl border bg-white p-3 fade-in slide-in-from-bottom-2 duration-500">
                        <FitRing value={l.fit} size={36} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold">{l.company}</span>
                          <span className="block truncate text-sm text-soft">{l.why}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  {!live && <p className="mt-2 text-xs text-soft">Sample data.</p>}
                </div>
              )}
            </div>
          )}
        </main>

        <aside aria-label="Run map" className="relative hidden overflow-hidden bg-concrete-2 lg:sticky lg:top-[72px] lg:block lg:h-[calc(100svh-72px-69px)] lg:self-start dark:bg-[var(--sky)]">
          <City3D leads={heroLeads} tags={phase !== "setup" && progress > 0.5} seed={11} distance={34} className="absolute inset-0" />
          {phase === "running" && (
            <div className="pointer-events-none absolute top-6 left-6 inline-flex items-center gap-2 rounded-full bg-white px-3.5 py-2 text-sm font-medium shadow-sm ring-1 ring-black/5">
              <span className="size-2 animate-pulse rounded-full bg-yellow ring-2 ring-ink/70" aria-hidden />Run {runNumber} in progress
            </div>
          )}
        </aside>
      </div>

      <FooterBar>
        {phase === "setup" ? (
          <>
            <Button variant="ghost" asChild><a href="#profile-setup"><ArrowLeft className="size-4" />Back</a></Button>
            <div className="flex items-center gap-4">
              <span className="hidden text-sm text-soft sm:inline">First run is free</span>
              <Button size="lg" className="h-11 bg-yellow px-5 text-[#111] hover:bg-yellow/85" disabled={starting || target < 25} onClick={runNow}><Play className="size-4" />Run now</Button>
            </div>
          </>
        ) : phase === "running" ? (
          <>
            <span className="flex items-center gap-2 text-sm text-soft"><Mail className="size-4" aria-hidden />We’ll email you when it’s done</span>
            <Button variant="outline" asChild><a href="#inbox">Go to inbox now</a></Button>
          </>
        ) : (
          <>
            <span className="text-sm text-soft">Run {runNumber} · {lr ? scanned : target} scanned · {took} min</span>
            <Button size="lg" className="h-11 px-5" asChild><a href="#inbox">Open lead inbox<ArrowRight className="size-4" /></a></Button>
          </>
        )}
      </FooterBar>
    </div>
  );
}
