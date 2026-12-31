import { useState } from "react";
import { Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useStore } from "@/lib/store";
import { useRunLog, useRuns, type RunRow } from "@/lib/leads";
import { ScheduleControls } from "@/pages/onboarding/FirstRun";
import { AppShell } from "@/components/layout/AppShell";

const statusNote: Record<string, string> = { running: "Running", queued: "Starting", failed: "Failed", capped: "Stopped at quota" };

export function RunsPage() {
  const { usage, startScout } = useStore();
  const { rows, loading, sample } = useRuns();
  const [open, setOpen] = useState<RunRow | null>(null);
  const log = useRunLog(open?.id ?? null);
  const left = Math.max(0, usage.dailyCap - usage.leadsToday);
  const max = Math.max(1, ...rows.map((r) => r.strong));
  const latest = rows[0]?.id;

  return (
    <AppShell
      route="runs"
      title="Runs"
      sub="Each run finds businesses, reads their sites and drafts emails. Nothing sends by itself."
      actions={<Button className="bg-yellow text-[#111] hover:bg-yellow/85" onClick={() => startScout()}><Play className="size-4" />Run now</Button>}
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-8 px-5 py-7 sm:px-8 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-8">
          {loading && <p className="flex items-center gap-2 text-sm text-soft"><Loader2 className="size-4 animate-spin" />Loading runs…</p>}
          {!loading && rows.length === 0 && (
            <div className="rounded-2xl border border-dashed p-8 text-center">
              <p className="text-[15px] font-semibold">No runs yet</p>
              <p className="mt-1 text-sm text-soft">Press Run now, or turn on a schedule.</p>
            </div>
          )}

          {rows.length > 0 && (
            <section aria-labelledby="fits-h">
              <h2 id="fits-h" className="text-base font-semibold">Strong fits per run</h2>
              <div className="mt-4 space-y-3">
                {[...rows].slice(0, 8).reverse().map((r) => (
                  <div key={r.id} className="grid grid-cols-[64px_minmax(0,1fr)_40px] items-center gap-3 text-sm">
                    <span className="text-soft">Run {r.number}</span>
                    <span className="h-3 rounded-full bg-concrete-2">
                      <span className={r.id === latest ? "block h-full rounded-full bg-yellow ring-1 ring-ink/60" : "block h-full rounded-full bg-ink/75"} style={{ width: `${(r.strong / max) * 100}%` }} />
                    </span>
                    <span className="text-right font-semibold tabular-nums">{r.strong}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {rows.length > 0 && (
            <section aria-labelledby="hist-h">
              <h2 id="hist-h" className="text-base font-semibold">History</h2>
              <div className="mt-3 overflow-x-auto rounded-2xl border">
                <Table className="min-w-[560px]">
                  <TableHeader>
                    <TableRow className="bg-concrete-2/60 hover:bg-concrete-2/60">
                      <TableHead>Run</TableHead>
                      <TableHead>Started</TableHead>
                      <TableHead>Took</TableHead>
                      <TableHead className="text-right">Scanned</TableHead>
                      <TableHead className="text-right">Strong fits</TableHead>
                      <TableHead><span className="sr-only">Log</span></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rows.map((r) => (
                      <TableRow key={r.id}>
                        <TableCell className="font-semibold">Run {r.number}</TableCell>
                        <TableCell>{r.started}<span className="block text-xs text-soft">{r.trigger}{statusNote[r.status] ? ` · ${statusNote[r.status]}` : ""}</span></TableCell>
                        <TableCell>{r.minutes ? `${r.minutes} min` : "—"}</TableCell>
                        <TableCell className="text-right tabular-nums">{r.scanned}</TableCell>
                        <TableCell className="text-right font-semibold tabular-nums">{r.strong}</TableCell>
                        <TableCell className="text-right"><Button variant="ghost" size="sm" onClick={() => setOpen(r)}>View log</Button></TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
              {sample && <p className="mt-2 text-xs text-soft">Sample data.</p>}
            </section>
          )}
        </div>

        <aside className="space-y-4">
          <ScheduleControls compact />
          <div className="rounded-2xl border bg-white p-4">
            <div className="text-[15px] font-semibold">Free leads left today</div>
            <div className="mt-2 flex items-baseline gap-1.5"><span className="text-3xl font-semibold tabular-nums">{left}</span><span className="text-sm text-soft">of {usage.dailyCap}</span></div>
            <div className="mt-3 h-2 rounded-full bg-concrete-2"><div className="h-full rounded-full bg-yellow" style={{ width: `${Math.min(100, (usage.leadsToday / usage.dailyCap) * 100)}%` }} /></div>
            <p className="mt-3 text-sm leading-snug text-soft">Each lead uses one free AI call. Resets at midnight Pacific time. A run stops when it runs out and keeps the leads it found.</p>
          </div>
        </aside>
      </div>

      <Sheet open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className="w-full overflow-y-auto bg-paper sm:max-w-md">
          {open && (
            <>
              <SheetHeader>
                <SheetTitle className="text-xl">Run {open.number} log</SheetTitle>
                <SheetDescription>{open.started} · {open.scanned} scanned · {open.strong} strong fits{open.minutes ? ` · ${open.minutes} min` : ""}</SheetDescription>
              </SheetHeader>
              <ol className="space-y-2 px-4 pb-6">
                {log.length === 0 && <li className="text-sm text-soft">Loading…</li>}
                {log.map((a, i) => (
                  <li key={i} className="rounded-xl bg-concrete-2 px-3.5 py-3 text-sm leading-snug">
                    <span className="mr-2 font-semibold tabular-nums">{a.t}</span>{a.text}
                  </li>
                ))}
              </ol>
            </>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
