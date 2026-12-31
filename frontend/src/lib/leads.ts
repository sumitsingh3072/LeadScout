/**
 * Lead and run data for the inbox and runs screens. The same hooks serve the demo (sample data
 * and localStorage) and live mode (the API), so the screens have one code path.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { appLeads, runs as demoRuns, segmentTotals, SEGMENTS } from "@/data/app";
import { activity } from "@/data/marketing";
import { api, live, type LeadDetail, type RunEvent, type RunSummary } from "@/lib/api";
import { useCounts, useStore, type Counts, type LeadStatus } from "@/lib/store";
import { formatStarted, LEADS_CHANGED, minutesBetween } from "@/lib/runs";

export type InboxStatus = LeadStatus | "sent";
export type InboxLead = { id: string; company: string; site: string; industry: string; city: string; segment: string; fit: number; why: string; status: InboxStatus };
export type InboxDetail = {
  signals: { text: string; source: string; when: string }[];
  facts: { k: string; v: string }[];
  subject: string;
  body: string;
  email: string | null;
  sendAt: string | null;
};
export type InboxFilters = { segment: string; q: string; minFit: number; show: "all" | InboxStatus };
export type RunHeader = { number: number; startedAt: string; scanned: number; strong: number; status: string } | null;

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

function useDebounced<T>(value: T, ms: number) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

// ---------- the inbox list ----------

export function useInbox(f: InboxFilters) {
  const store = useStore();
  const demoCounts = useCounts();
  const q = useDebounced(f.q, 300);
  const [items, setItems] = useState<InboxLead[]>([]);
  const [segments, setSegments] = useState<Record<string, number>>({});
  const [run, setRun] = useState<RunHeader>(null);
  const [loading, setLoading] = useState(live);
  const [reloadKey, setReloadKey] = useState(0);
  const reload = useCallback(() => setReloadKey((k) => k + 1), []);

  useEffect(() => {
    if (!live) return;
    addEventListener(LEADS_CHANGED, reload);
    return () => removeEventListener(LEADS_CHANGED, reload);
  }, [reload]);

  useEffect(() => {
    if (!live || !store.loaded) return;
    let stale = false;
    setLoading(true);
    api
      .leads({
        run: "latest",
        segment: f.segment === "All" ? undefined : f.segment,
        minFit: f.minFit || undefined,
        status: f.show === "all" ? undefined : f.show,
        q: q.trim() || undefined,
        limit: 100,
        include: ["stats", "segments", "run"],
      })
      .then((r) => {
        if (stale) return;
        setItems(r.items.map((l) => ({ ...l, site: l.site?.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "") ?? "", industry: l.industry ?? "", city: l.city ?? "" })));
        setSegments(r.segments ?? {});
        setRun(r.run ? { number: r.run.number, startedAt: r.run.startedAt, scanned: r.run.scanned, strong: r.run.strong, status: r.run.status } : null);
        if (r.stats) store.set({ counts: r.stats });
      })
      .catch((e) => !stale && toast.error(`Couldn't load leads. ${message(e)}`))
      .finally(() => !stale && setLoading(false));
    return () => {
      stale = true;
    };
  }, [f.segment, f.minFit, f.show, q, reloadKey, store.loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  const demoList = useMemo<InboxLead[]>(
    () =>
      live
        ? []
        : appLeads
            .map((l) => ({ ...l, status: store.status[l.id] ?? "review" }))
            .filter(
              (l) =>
                (f.segment === "All" || l.segment === f.segment) &&
                l.fit >= f.minFit &&
                (f.show === "all" || l.status === f.show) &&
                (!f.q || `${l.company} ${l.why} ${l.industry} ${l.city}`.toLowerCase().includes(f.q.toLowerCase())),
            ),
    [f.segment, f.q, f.minFit, f.show, store.status],
  );

  /** Approve, skip or move back to review. Resolves with each lead's send time, if it has one. */
  const setStatus = useCallback(
    async (ids: string[], status: LeadStatus): Promise<Record<string, string | null> | null> => {
      if (!live) {
        store.set((x) => ({ status: { ...x.status, ...Object.fromEntries(ids.map((id) => [id, status])) } }));
        return Object.fromEntries(ids.map((id) => [id, null]));
      }
      try {
        const r = await api.updateLeads({ ids, status });
        const byId = new Map(r.items.map((i) => [i.id, i]));
        setItems((xs) => xs.map((x) => (byId.has(x.id) ? { ...x, status: byId.get(x.id)!.status } : x)));
        if (r.counts) store.set({ counts: r.counts });
        return Object.fromEntries(r.items.map((i) => [i.id, i.sendAt ?? null]));
      } catch (e) {
        toast.error(`Not saved. ${message(e)}`);
        return null;
      }
    },
    [store],
  );

  const exportXlsx = useCallback(async () => {
    if (!live) {
      toast.success("leads-run-12.xlsx is ready", { description: "28 leads with signals, sources and drafts." });
      return;
    }
    try {
      await api.exportLeads({
        run: "latest",
        segment: f.segment === "All" ? undefined : f.segment,
        minFit: f.minFit || undefined,
        status: f.show === "all" ? undefined : f.show,
        q: f.q.trim() || undefined,
      });
    } catch (e) {
      toast.error(`Export failed. ${message(e)}`);
    }
  }, [f]);

  if (!live) {
    return {
      items: demoList,
      segments: segmentTotals as Record<string, number>,
      counts: demoCounts,
      run: { number: 12, startedAt: new Date(new Date().setHours(8, 0, 0, 0)).toISOString(), scanned: 96, strong: 28, status: "done" } as RunHeader,
      loading: false,
      sample: true,
      setStatus,
      exportXlsx,
      reload,
    };
  }
  return { items, segments, counts: store.counts ?? demoCounts, run, loading, sample: false, setStatus, exportXlsx, reload };
}

export const segmentTabs = ["All", ...SEGMENTS] as const;

// ---------- one lead ----------

function liveDetail(d: LeadDetail): InboxDetail {
  const l = d.lead;
  const facts = [
    l.industry && { k: "Industry", v: l.industry },
    l.city && { k: "Location", v: l.city },
    l.size && { k: "Size", v: `${l.size} people` },
    l.founded && { k: "Online since", v: l.founded },
    ...(d.company ?? []).filter((f) => !["Domain since"].includes(f.k)),
  ].filter(Boolean) as { k: string; v: string }[];
  return {
    signals: (d.signals ?? []).map((s) => ({ text: s.text, source: s.source, when: s.when })),
    facts,
    subject: d.draft?.subject ?? "",
    body: d.draft?.body ?? "",
    email: l.email,
    sendAt: l.sendAt ?? null,
  };
}

export function useLeadDetail(lead: InboxLead | undefined) {
  const store = useStore();
  const [detail, setDetail] = useState<InboxDetail | null>(null);
  const [extra, setExtra] = useState<{ industry: string; city: string }>({ industry: "", city: "" });
  const saved = useRef<{ subject: string; body: string } | null>(null);
  const id = lead?.id;

  useEffect(() => {
    setDetail(null);
    if (!id) return;
    if (!live) {
      const a = appLeads.find((l) => l.id === id);
      if (!a) return;
      const d = store.drafts[id] ?? { subject: a.subject, body: a.draft };
      setDetail({ signals: a.signals, facts: a.facts, subject: d.subject, body: d.body, email: `hello@${a.site}`, sendAt: null });
      setExtra({ industry: a.industry, city: a.city });
      return;
    }
    let stale = false;
    api
      .lead(id)
      .then((d) => {
        if (stale) return;
        const v = liveDetail(d);
        saved.current = { subject: v.subject, body: v.body };
        setDetail(v);
        setExtra({ industry: d.lead.industry ?? "", city: d.lead.city ?? "" });
      })
      .catch((e) => !stale && toast.error(`Couldn't load the lead. ${message(e)}`));
    return () => {
      stale = true;
    };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Edit the draft on screen; the demo saves at once, live mode on `commitDraft`. */
  const editDraft = (patch: Partial<{ subject: string; body: string }>) => {
    if (!detail || !id) return;
    const next = { subject: patch.subject ?? detail.subject, body: patch.body ?? detail.body };
    setDetail({ ...detail, ...next });
    if (!live) store.set((x) => ({ drafts: { ...x.drafts, [id]: next } }));
  };

  const commitDraft = async () => {
    if (!live || !detail || !id) return;
    const cur = { subject: detail.subject, body: detail.body };
    if (saved.current && saved.current.subject === cur.subject && saved.current.body === cur.body) return;
    try {
      await api.updateLeads({ ids: [id], draft: cur });
      saved.current = cur;
    } catch (e) {
      toast.error(`Draft not saved. ${message(e)}`);
    }
  };

  const rewriteShorter = async () => {
    if (!detail || !id) return;
    if (!live) {
      toast("Rewritten shorter. Kept the signal it mentions.");
      return;
    }
    const tid = toast.loading("Rewriting shorter…");
    try {
      await commitDraft();
      const r = await api.updateLeads({ ids: [id], draft: { rewrite: "shorter" } });
      const d = r.items[0]?.draft;
      if (d) {
        const next = { subject: d.subject ?? "", body: d.body ?? "" };
        saved.current = next;
        setDetail((x) => (x ? { ...x, ...next } : x));
      }
      toast.success("Rewritten shorter. Kept the signal it mentions.", { id: tid });
    } catch (e) {
      toast.error(message(e), { id: tid });
    }
  };

  const setSendAt = (sendAt: string | null) => setDetail((x) => (x ? { ...x, sendAt } : x));

  return { detail, extra, editDraft, commitDraft, rewriteShorter, setSendAt, hasDraft: !!(detail && (detail.subject || detail.body)) };
}

/** "09:00 tomorrow", "14:20 today", "Mon 23 Dec, 09:00". */
export function formatSendAt(iso: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const today = new Date();
  const tomorrow = new Date(Date.now() + 86400000);
  if (d.toDateString() === today.toDateString()) return `${time} today`;
  if (d.toDateString() === tomorrow.toDateString()) return `${time} tomorrow`;
  return `${d.toLocaleDateString([], { weekday: "short", day: "numeric", month: "short" })}, ${time}`;
}

// ---------- runs ----------

export type RunRow = { id: string; number: number; started: string; trigger: "Manual" | "Schedule"; minutes: number | null; scanned: number; strong: number; status: string };

export function useRuns() {
  const { loaded } = useStore();
  const [rows, setRows] = useState<RunRow[]>(
    live ? [] : demoRuns.map((r) => ({ id: String(r.id), number: r.id, started: r.started, trigger: r.trigger, minutes: r.minutes, scanned: r.scanned, strong: r.strong, status: "done" })),
  );
  const [loading, setLoading] = useState(live);
  const [key, setKey] = useState(0);

  useEffect(() => {
    if (!live) return;
    const on = () => setKey((k) => k + 1);
    addEventListener(LEADS_CHANGED, on);
    return () => removeEventListener(LEADS_CHANGED, on);
  }, []);

  useEffect(() => {
    if (!live || !loaded) return;
    api
      .runs({ kind: "scout", limit: 20 })
      .then((r) => setRows(r.items.map(toRow)))
      .catch((e) => toast.error(`Couldn't load runs. ${message(e)}`))
      .finally(() => setLoading(false));
  }, [loaded, key]);

  return { rows, loading, sample: !live };
}

function toRow(r: RunSummary): RunRow {
  return {
    id: r.id,
    number: r.number,
    started: formatStarted(r.startedAt),
    trigger: r.trigger === "schedule" ? "Schedule" : "Manual",
    minutes: minutesBetween(r.startedAt, r.finishedAt),
    scanned: r.scanned,
    strong: r.strong,
    status: r.status,
  };
}

/** A run's log for the side sheet. */
export function useRunLog(id: string | null) {
  const [events, setEvents] = useState<{ t: string; text: string }[]>([]);
  useEffect(() => {
    setEvents([]);
    if (!id) return;
    if (!live) {
      setEvents(activity);
      return;
    }
    api
      .run(id, { include: ["events"] })
      .then((r) => setEvents((r.events ?? []).map((e: RunEvent) => ({ t: new Date(e.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }), text: e.text }))))
      .catch((e) => toast.error(`Couldn't load the log. ${message(e)}`));
  }, [id]);
  return events;
}

export type { Counts };
