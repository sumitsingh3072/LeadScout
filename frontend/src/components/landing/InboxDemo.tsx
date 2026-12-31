import { useMemo, useState } from "react";
import { Check, Download, FileSpreadsheet, Inbox as InboxIcon, Link2, Pencil, Play, Settings, Sparkles, UserRound } from "lucide-react";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { AnimatedList } from "@/components/ui/animated-list";
import { NumberTicker } from "@/components/ui/number-ticker";
import { activity, leads, segmentCounts, segments } from "@/data/marketing";
import { cn } from "@/lib/utils";
import { FitRing } from "@/components/FitRing";

export function InboxDemo() {
  const [seg, setSeg] = useState<(typeof segments)[number]>("All");
  const [selected, setSelected] = useState(leads[0].id);
  const [approved, setApproved] = useState<string[]>([]);
  const list = useMemo(() => (seg === "All" ? leads : leads.filter((l) => l.segment === seg)), [seg]);
  const lead = leads.find((l) => l.id === selected) ?? leads[0];
  const isApproved = approved.includes(lead.id);

  return (
    <div className="overflow-hidden rounded-2xl border border-black/10 bg-white shadow-[0_40px_80px_-40px_rgba(0,0,0,0.35)]">
      <div className="flex">
        <nav aria-label="App" className="hidden w-[208px] shrink-0 flex-col gap-1 border-r bg-concrete-2/60 p-3 lg:flex">
          <div className="mb-3 flex items-center gap-2 px-2 py-1.5 text-[15px] font-semibold">
            <span className="grid size-6 place-items-center rounded-md bg-[#111] text-[11px] text-yellow">LS</span>
            Acme Dispatch
          </div>
          {[
            { icon: InboxIcon, label: "Lead inbox", on: true, n: 28 },
            { icon: Play, label: "Runs" },
            { icon: UserRound, label: "Ideal customer" },
            { icon: Link2, label: "Connections" },
            { icon: Settings, label: "Settings" },
          ].map(({ icon: Icon, label, on, n }) => (
            <button key={label} className={cn("flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm", on ? "bg-white font-semibold shadow-sm" : "text-soft hover:bg-white/60")}>
              <Icon className="size-4" aria-hidden />
              <span className="flex-1">{label}</span>
              {n ? <span className="text-xs tabular-nums text-soft">{n}</span> : null}
            </button>
          ))}
          <div className="mt-auto rounded-xl bg-white p-3 text-xs leading-relaxed text-soft shadow-sm">
            <div className="mb-1 font-semibold text-ink">Next run</div>
            Tomorrow 08:00, or press Run now any time.
          </div>
        </nav>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-8 gap-y-3 border-b px-5 py-4">
            <div>
              <div className="text-sm text-soft">Run 12 · today 08:00 · B2B logistics</div>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-6 gap-y-1">
                <span className="text-2xl font-semibold tabular-nums"><NumberTicker value={96} /> <span className="text-sm font-normal text-soft">scanned</span></span>
                <span className="text-2xl font-semibold tabular-nums"><NumberTicker value={28} /> <span className="text-sm font-normal text-soft">strong fits</span></span>
                <span className="text-2xl font-semibold tabular-nums"><NumberTicker value={9} /> <span className="text-sm font-normal text-soft">minutes</span></span>
              </div>
            </div>
            <div className="ml-auto flex gap-2">
              <Button variant="outline" size="sm"><FileSpreadsheet className="size-4" />Excel</Button>
              <Button size="sm"><Play className="size-4" />Run now</Button>
            </div>
          </div>

          <div className="overflow-x-auto overflow-y-hidden border-b px-4 [scrollbar-width:none]">
            <Tabs value={seg} onValueChange={(v) => setSeg(v as typeof seg)}>
              <TabsList className="h-12 gap-1 rounded-none bg-transparent p-0">
                {segments.map((s) => (
                  <TabsTrigger key={s} value={s} className="h-12 flex-none rounded-none border-0 px-3 text-sm data-[state=active]:bg-transparent data-[state=active]:shadow-[inset_0_-2px_0_var(--ink)] data-[state=active]:font-semibold dark:data-[state=active]:bg-transparent dark:data-[state=active]:border-0 dark:data-[state=active]:text-ink">
                    {s}
                    <span className="ml-1.5 text-xs tabular-nums text-soft">{segmentCounts[s]}</span>
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)] xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,0.8fr)]">
            <ul className="divide-y border-r" aria-label="Leads">
              {list.map((l) => (
                <li key={l.id}>
                  <button
                    onClick={() => setSelected(l.id)}
                    aria-pressed={l.id === selected}
                    className={cn("flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors", l.id === selected ? "bg-yellow/35 dark:bg-yellow/15" : "hover:bg-concrete-2/60")}
                  >
                    <FitRing value={l.fit} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2">
                        <span className="truncate text-[15px] font-semibold">{l.company}</span>
                        {approved.includes(l.id) && <Check className="size-4 shrink-0" aria-label="Approved" />}
                      </span>
                      <span className="block truncate text-[13px] text-soft">{l.why}</span>
                    </span>
                  </button>
                </li>
              ))}
              {list.length === 0 && <li className="px-4 py-6 text-sm text-soft">No sample leads in this tab.</li>}
            </ul>

            <section className="min-w-0 p-5" aria-label={`${lead.company} details`}>
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-xl font-semibold">{lead.company}</h3>
                  <p className="mt-0.5 truncate text-sm text-soft">{lead.site} · {lead.meta}</p>
                </div>
                <Badge variant="secondary" className="shrink-0">{lead.segment}</Badge>
              </div>
              <h4 className="mt-5 text-sm font-semibold">Why now</h4>
              <ul className="mt-2 space-y-2">
                {lead.signals.map((s) => (
                  <li key={s.text} className="flex gap-3 rounded-lg bg-concrete-2/70 px-3 py-2.5 text-sm">
                    <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
                    <span className="min-w-0 flex-1">{s.text}<span className="block text-xs text-soft">{s.source}</span></span>
                  </li>
                ))}
              </ul>
              <h4 className="mt-5 text-sm font-semibold">First email</h4>
              <div className="mt-2 rounded-xl border">
                <div className="border-b px-3.5 py-2.5 text-sm"><span className="text-soft">Subject </span>{lead.subject}</div>
                <p className="px-3.5 py-3 text-sm leading-relaxed">{lead.draft}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 border-t bg-concrete-2/50 px-3.5 py-2.5">
                  <span className="text-xs text-soft">{isApproved ? "Approved. Sends at 09:00." : "Opt-out line added. Waiting for you."}</span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm"><Pencil className="size-4" />Edit</Button>
                    <Button size="sm" className={cn(isApproved && "bg-yellow text-[#111] hover:bg-yellow")} onClick={() => setApproved((a) => (a.includes(lead.id) ? a : [...a, lead.id]))}>
                      <Check className="size-4" />{isApproved ? "Approved" : "Approve"}
                    </Button>
                  </div>
                </div>
              </div>
            </section>

            <aside className="hidden border-l bg-concrete-2/40 p-4 xl:block" aria-label="Agent activity">
              <h4 className="mb-3 flex items-center gap-2 text-sm font-semibold"><span className="size-2 rounded-full bg-ink" aria-hidden />Agent activity</h4>
              <AnimatedList delay={900} className="items-stretch gap-2">
                {[...activity].reverse().map((a) => (
                  <div key={a.t + a.text} className="rounded-lg bg-white p-2.5 text-[13px] leading-snug shadow-sm ring-1 ring-black/5">
                    <span className="mr-1.5 font-semibold tabular-nums">{a.t}</span>
                    {a.text}
                  </div>
                ))}
              </AnimatedList>
              <Button variant="ghost" size="sm" className="mt-3 w-full"><Download className="size-4" />Download run log</Button>
            </aside>
          </div>
        </div>
      </div>
    </div>
  );
}
