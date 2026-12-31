import { api, type RunDetail, type RunEvent } from "@/lib/api";

const FINISHED = new Set(["done", "failed", "capped"]);
export const isFinished = (status: string) => FINISHED.has(status);

/**
 * Poll a run every 2 seconds until it finishes. Events arrive incrementally (`since`), so
 * `onUpdate` gets the whole log so far each time. Resolves with the final run.
 */
export async function watchRun(
  id: string,
  onUpdate: (run: RunDetail, events: RunEvent[]) => void = () => {},
  opts: { include?: ("steps" | "events" | "leads" | "profile")[]; leadsLimit?: number; signal?: AbortSignal } = {},
): Promise<RunDetail> {
  const include = opts.include ?? ["steps", "events"];
  const events: RunEvent[] = [];
  let since = 0;
  for (;;) {
    if (opts.signal?.aborted) throw new DOMException("Stopped watching", "AbortError");
    const run = await api.run(id, { include, since, leadsLimit: opts.leadsLimit });
    if (run.events?.length) {
      events.push(...run.events);
      since = run.events[run.events.length - 1].id;
    }
    onUpdate(run, events);
    if (isFinished(run.status)) return run;
    await new Promise((r) => setTimeout(r, 2000));
  }
}

/** Fired on window when leads change outside the inbox (a run finished), so lists reload. */
export const LEADS_CHANGED = "leadscout:leads-changed";
export const leadsChanged = () => window.dispatchEvent(new Event(LEADS_CHANGED));

export function minutesBetween(a?: string | null, b?: string | null) {
  if (!a || !b) return null;
  return Math.max(1, Math.round((new Date(b).getTime() - new Date(a).getTime()) / 60000));
}

export function formatStarted(iso: string) {
  const d = new Date(iso);
  const today = new Date();
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  return `${d.getDate()} ${d.toLocaleString([], { month: "short" })}, ${time}`;
}
