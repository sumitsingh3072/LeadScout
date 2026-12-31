import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, FileText, Globe, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NumberTicker } from "@/components/ui/number-ticker";
import { City3D } from "@/components/City3D";
import { ProfileForm } from "@/components/ProfileForm";
import { FitRing } from "@/components/FitRing";
import { businessTypes, signalOptions } from "@/data/app";
import { signupLeads } from "@/data/marketing";
import { estimateMatches, pickProfile, useStore } from "@/lib/store";
import { api, live } from "@/lib/api";
import { isFinished, watchRun } from "@/lib/runs";
import { FooterBar, OnboardingHeader, Steps } from "@/components/layout/OnboardingFrame";

/** "https://acme.example/pricing/" -> "Pricing" */
export function pageName(url: string) {
  if (!url.includes("/")) return url;
  const path = url.replace(/^https?:\/\/[^/]+/, "").replace(/\/$/, "");
  const last = path.split("/").filter(Boolean).pop();
  return last ? last.replace(/[-_]/g, " ").replace(/^./, (c) => c.toUpperCase()) : "Home";
}

export function ProfileSetup() {
  const { profile, profileMeta, loaded, set, save, refresh, readWebsite } = useStore();
  const [reading, setReading] = useState(false);
  const [site, setSite] = useState("");
  const [saving, setSaving] = useState(false);
  const pagesRead = profileMeta.pagesRead.map(pageName);

  // Live: the website read may already be running (started at sign-up). Follow it.
  useEffect(() => {
    if (!live || !loaded) return;
    let stop = false;
    api.runs({ kind: "profile", limit: 1 }).then(async ({ items }) => {
      const r = items[0];
      if (!r || isFinished(r.status) || stop) return;
      setReading(true);
      const done = await watchRun(r.id).catch(() => null);
      if (stop) return;
      setReading(false);
      await refresh();
    });
    return () => {
      stop = true;
    };
  }, [loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const read = async (website?: string) => {
    setReading(true);
    const p = await readWebsite(website);
    setReading(false);
    if (p) set({ profile: pickProfile(p), profileMeta: { exists: true, status: "draft", pagesRead: p.pagesRead } });
  };

  const confirm = async () => {
    setSaving(true);
    const ok = await save({ profile: { ...profile, status: "confirmed" } });
    setSaving(false);
    if (ok) location.hash = "#first-run";
  };
  const needsSite = live && loaded && !reading && !profileMeta.exists;
  const n = estimateMatches(profile);
  const type = businessTypes.find((t) => t.id === profile.businessType)!;
  const topSignal = signalOptions.find((s) => s.id === profile.signals[0]);

  return (
    <div className="min-h-svh bg-paper">
      <OnboardingHeader step={1} />
      <main className="mx-auto grid max-w-[1240px] grid-cols-[minmax(0,1fr)] gap-10 px-5 pt-8 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:gap-14 lg:pt-12">
        <div className="min-w-0">
          <div className="mb-8 md:hidden"><Steps current={1} /></div>
          <h1 className="text-[34px] leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[44px]">Check who we think you sell to</h1>
          <p className="mt-3 max-w-xl text-[17px] text-soft">We read your website and drafted this profile. Change anything that’s off; you can edit it later too.</p>

          {needsSite ? (
            <form className="mt-8 flex flex-wrap items-end gap-3 rounded-2xl bg-concrete-2 p-4" onSubmit={(e) => { e.preventDefault(); if (site.trim()) read(site.trim()); }}>
              <div className="min-w-[220px] flex-1 space-y-1.5">
                <Label htmlFor="ps-site">Your company website</Label>
                <Input id="ps-site" value={site} onChange={(e) => setSite(e.target.value)} placeholder="yourcompany.com" className="h-11 bg-white text-base" />
              </div>
              <Button type="submit" className="h-11" disabled={!site.trim()}><Globe className="size-4" />Read website</Button>
              <p className="basis-full text-sm text-soft">Or fill in the profile below by hand.</p>
            </form>
          ) : (
            <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3 rounded-2xl bg-concrete-2 px-4 py-3.5" aria-live="polite">
              <span className="flex items-center gap-2 text-[15px] font-semibold"><Globe className="size-4" aria-hidden />{profile.website || "Your website"}</span>
              <span className="flex flex-wrap items-center gap-1.5 text-sm text-soft">
                {reading ? <><Loader2 className="size-4 animate-spin" aria-hidden />Reading your website and drafting the profile. About a minute.</>
                  : pagesRead.length ? <><FileText className="size-4" aria-hidden />Read {pagesRead.length} pages: {pagesRead.join(", ")}</> : null}
              </span>
              {profile.website && (
                <Button variant="ghost" size="sm" className="ml-auto" disabled={reading} onClick={() => read(profile.website)}>
                  <RefreshCw className="size-4" />Read again
                </Button>
              )}
            </div>
          )}

          <div className={reading ? "pointer-events-none mt-10 opacity-50" : "mt-10"}>
            <ProfileForm value={profile} onChange={(p) => set({ profile: p })} />
          </div>
        </div>

        <aside className="hidden lg:block" aria-label="Profile preview">
          <div className="sticky top-[96px] space-y-4">
            <div className="relative h-[250px] overflow-hidden rounded-3xl bg-concrete-2 dark:bg-[var(--sky)]">
              <City3D leads={signupLeads} tags={false} seed={5} distance={27} className="absolute inset-0" />
            </div>
            <div className="rounded-3xl border bg-white p-5">
              <div className="text-sm text-soft">First run would scan about</div>
              <div className="mt-1 text-5xl font-semibold tracking-[-0.03em] tabular-nums"><NumberTicker value={n} key={n} startValue={Math.max(0, n - 20)} /></div>
              <div className="text-sm text-soft">{type.label} in {profile.regions.join(", ") || "any region"}</div>
              <div className="mt-5 border-t pt-4 text-sm text-soft">A lead from this profile would look like:</div>
              <div className="mt-3 flex items-center gap-3 rounded-2xl bg-concrete-2 p-3">
                <FitRing value={92} />
                <div className="min-w-0">
                  <div className="truncate font-semibold">Northwind Freight</div>
                  <div className="truncate text-sm text-soft">{topSignal ? topSignal.label : "Matches your profile"}</div>
                </div>
              </div>
              <p className="mt-3 text-xs text-soft">Sample lead. Real ones arrive after your first run.</p>
            </div>
          </div>
        </aside>
      </main>
      <FooterBar>
        <Button variant="ghost" asChild><a href="#signup"><ArrowLeft className="size-4" />Back</a></Button>
        <div className="flex items-center gap-4">
          <span className="hidden text-sm text-soft sm:inline">About {n} businesses to scan</span>
          <Button size="lg" className="h-11 px-5" disabled={reading || saving || !profile.offer.trim()} onClick={confirm}>Looks right, continue<ArrowRight className="size-4" /></Button>
        </div>
      </FooterBar>
    </div>
  );
}
