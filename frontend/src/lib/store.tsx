import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { appLeads } from "@/data/app";
import { api, ApiError, live, type RunDetail, type RunSummary, type Workspace, type WorkspaceUpdate } from "@/lib/api";
import { onAuth } from "@/lib/auth";
import { leadsChanged, watchRun } from "@/lib/runs";

export type Profile = {
  website: string;
  offer: string;
  businessType: "b2b" | "local" | "stores" | "partners";
  industries: string[];
  sizes: string[];
  regions: string[];
  signals: string[];
  exclude: string;
};

export type LeadStatus = "review" | "approved" | "skipped";
export type Counts = { review: number; approved: number; skipped: number; sentThisWeek: number };

type State = {
  /** Live mode: false until the first GET /workspace answers. Always true in the demo. */
  loaded: boolean;
  user: { name: string; email: string };
  workspace: { name: string; active: boolean };
  profile: Profile;
  profileMeta: { exists: boolean; status: "draft" | "confirmed"; pagesRead: string[] };
  /** Demo only: lead statuses and edited drafts. Live mode keeps these on the server. */
  status: Record<string, LeadStatus>;
  drafts: Record<string, { subject: string; body: string }>;
  /** Live mode: counts from the server. Demo: worked out from `status`. */
  counts: Counts | null;
  lastRun: RunSummary | null;
  connected: Record<string, boolean>;
  digest: { on: boolean };
  schedule: { on: boolean; every: "day" | "weekday" | "week"; at: string };
  sending: { from: string; mailbox: "gmail" | "outlook" | null; daily: number; signature: string };
  /** Gemini free tier: one AI call per lead, shared by the whole app. */
  usage: { leadsToday: number; dailyCap: number };
  firstRunDone: boolean;
};

const demoInitial: State = {
  loaded: true,
  user: { name: "Asha", email: "you@routedesk.example" },
  workspace: { name: "RouteDesk", active: true },
  profile: {
    website: "routedesk.example",
    offer: "Dispatch and quoting software for freight and logistics teams.",
    businessType: "b2b",
    industries: ["Logistics", "Freight", "Distribution"],
    sizes: ["11–50", "51–200"],
    regions: ["India", "UAE"],
    signals: ["hiring", "sites", "manual"],
    exclude: "",
  },
  profileMeta: { exists: true, status: "draft", pagesRead: ["Home", "Pricing", "Customers", "About", "Careers", "Blog"] },
  status: Object.fromEntries(appLeads.map((l) => [l.id, "review" as LeadStatus])),
  drafts: {},
  counts: null,
  lastRun: null,
  connected: {},
  digest: { on: true },
  schedule: { on: false, every: "weekday", at: "08:00" },
  sending: { from: "you@routedesk.example", mailbox: null, daily: 30, signature: "Asha, RouteDesk" },
  usage: { leadsToday: 0, dailyCap: 450 },
  firstRunDone: false,
};

const emptyProfile: Profile = { website: "", offer: "", businessType: "b2b", industries: [], sizes: [], regions: [], signals: [], exclude: "" };

const liveInitial: State = {
  ...demoInitial,
  loaded: false,
  user: { name: "", email: "" },
  workspace: { name: "", active: true },
  profile: emptyProfile,
  profileMeta: { exists: false, status: "draft", pagesRead: [] },
  status: {},
  counts: { review: 0, approved: 0, skipped: 0, sentThisWeek: 0 },
  sending: { from: "", mailbox: null, daily: 30, signature: "" },
};

const KEY = "leadscout-demo-state-v2";
const ALL: Parameters<typeof api.workspace>[0] = ["user", "profile", "schedule", "sending", "digest", "usage", "counts", "connections", "lastRun"];
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";

function load(): State {
  if (live) return liveInitial;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return { ...demoInitial, ...JSON.parse(raw), loaded: true };
  } catch {
    /* storage may be blocked */
  }
  return demoInitial;
}

/** GET /workspace, mapped onto the state the screens read. Only the parts it contains. */
function fromWorkspace(w: Workspace): Partial<State> {
  const out: Partial<State> = { loaded: true, workspace: { name: w.name, active: w.active } };
  if (w.user) out.user = { name: w.user.name, email: w.user.email };
  if (w.profile !== undefined) {
    const p = w.profile;
    out.profile = p ? { ...emptyProfile, ...pickProfile(p) } : emptyProfile;
    out.profileMeta = { exists: !!p, status: p?.status ?? "draft", pagesRead: p?.pagesRead ?? [] };
  }
  if (w.schedule) out.schedule = { on: w.schedule.on, every: w.schedule.every, at: w.schedule.at };
  if (w.sending) out.sending = { from: w.sending.from ?? "", mailbox: w.sending.mailbox, daily: w.sending.daily, signature: w.sending.signature };
  if (w.digest) out.digest = w.digest;
  if (w.usage) out.usage = { leadsToday: w.usage.leadsToday, dailyCap: w.usage.dailyCap };
  if (w.counts) out.counts = w.counts;
  if (w.connections) out.connected = Object.fromEntries(Object.entries(w.connections).map(([k, v]) => [k, v?.status === "connected"]));
  if (w.lastRun !== undefined) {
    out.lastRun = w.lastRun;
    out.firstRunDone = !!w.lastRun;
  }
  return out;
}

export function pickProfile(p: Partial<Profile>): Profile {
  return {
    website: p.website ?? "",
    offer: p.offer ?? "",
    businessType: p.businessType ?? "b2b",
    industries: p.industries ?? [],
    sizes: p.sizes ?? [],
    regions: p.regions ?? [],
    signals: p.signals ?? [],
    exclude: p.exclude ?? "",
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : "Something went wrong.");

type Ctx = State & {
  set: (patch: Partial<State> | ((s: State) => Partial<State>)) => void;
  reset: () => void;
  /** Live: reload the workspace from the API. Demo: nothing. */
  refresh: () => Promise<void>;
  /** Save settings. Updates the screen at once; in live mode also POST /workspace. */
  save: (update: WorkspaceUpdate) => Promise<boolean>;
  /** Start a scout run and follow it with toasts. Resolves with the run once it starts, or null. */
  startScout: (limit?: number) => Promise<{ id: string; number: number } | null>;
  /** Read the website again. Resolves with the drafted profile when the run finishes, or null. */
  readWebsite: (website?: string) => Promise<(Profile & { pagesRead: string[] }) | null>;
};
const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(load);
  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    if (live) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore */
    }
  }, [state]);

  const set: Ctx["set"] = useCallback((patch) => setState((s) => ({ ...s, ...(typeof patch === "function" ? patch(s) : patch) })), []);
  const reset = useCallback(() => setState(live ? liveInitial : demoInitial), []);

  const refresh = useCallback(async () => {
    if (!live) return;
    try {
      const w = await api.workspace(ALL);
      set(fromWorkspace(w));
      // Send times and schedules follow the user's time zone; new workspaces start in UTC.
      if (w.active && w.schedule && w.schedule.tz !== tz()) api.saveWorkspace({ schedule: { tz: tz() } }).catch(() => {});
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 401)) toast.error(`Couldn't load your workspace. ${message(e)}`);
    }
  }, [set]);

  // Live: load when signed in, clear when signed out, and report the mailbox OAuth result.
  useEffect(() => {
    if (!live) return;
    const stop = onAuth((event, session) => {
      if (event === "out") setState(liveInitial);
      else if (session) refresh();
    });
    const mailbox = new URLSearchParams(location.search).get("mailbox");
    if (mailbox) {
      if (mailbox === "connected") toast.success("Mailbox connected. Approved emails will send from it.");
      else if (mailbox === "error") toast.error("Couldn't connect the mailbox. Try again.");
      else toast("Mailbox not connected.");
      history.replaceState(null, "", location.pathname + location.hash);
    }
    return stop;
  }, [refresh]);

  const save: Ctx["save"] = useCallback(
    async (update) => {
      const s = stateRef.current;
      const local: Partial<State> = {};
      if (update.profile) {
        local.profile = { ...s.profile, ...pickProfile({ ...s.profile, ...update.profile }) };
        if (update.profile.status) local.profileMeta = { ...s.profileMeta, exists: true, status: update.profile.status };
      }
      if (update.schedule) local.schedule = { ...s.schedule, ...update.schedule };
      if (update.sending) local.sending = { ...s.sending, ...update.sending };
      if (update.digest) local.digest = update.digest;
      if (update.user) local.user = { ...s.user, ...update.user };
      set(local);
      if (!live) return true;
      try {
        const body = update.schedule ? { ...update, schedule: { ...update.schedule, tz: tz() } } : update;
        const w = await api.saveWorkspace(body);
        set(fromWorkspace(w));
        return true;
      } catch (e) {
        toast.error(`Not saved. ${message(e)}`);
        await refresh();
        return false;
      }
    },
    [set, refresh],
  );

  const startScout: Ctx["startScout"] = useCallback(
    async (limit) => {
      const s = stateRef.current;
      const left = Math.max(0, s.usage.dailyCap - s.usage.leadsToday);
      const n = Math.max(25, Math.min(100, limit ?? 50, Math.floor(left / 5) * 5));
      if (!live) {
        const next = (s.lastRun?.number ?? 12) + 1;
        const id = toast.loading(`Run ${next} started. Finding businesses…`);
        window.setTimeout(() => toast.success(`Run ${next} finished: 14 strong fits added to your inbox.`, { id }), 3200);
        return { id: String(next), number: next };
      }
      let started: { id: string; number: number };
      try {
        started = await api.startRun({ kind: "scout", limit: n });
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) toast("A run is already going. It will land in your inbox when it finishes.");
        else if (e instanceof ApiError && e.status === 429) toast.error("Today's free AI quota is used up. Runs work again after midnight Pacific time.");
        else toast.error(`Couldn't start a run. ${message(e)}`);
        return null;
      }
      const tid = toast.loading(`Run ${started.number} started. Finding businesses…`);
      watchRun(started.id, (r) => {
        if (r.status === "running" && r.counters.found) {
          toast.loading(`Run ${started.number}: read ${r.counters.processed} of ${r.counters.found}, ${r.counters.strong} strong fits so far`, { id: tid });
        }
      })
        .then((r: RunDetail) => {
          if (r.status === "failed") toast.error(`Run ${r.number} failed. ${r.error ?? ""}`, { id: tid });
          else toast.success(`Run ${r.number} finished: ${r.counters.strong} strong fits${r.status === "capped" ? " (stopped at today's free quota)" : ""}.`, {
            id: tid,
            action: { label: "Open inbox", onClick: () => (location.hash = "#inbox") },
          });
          leadsChanged();
          refresh();
        })
        .catch((e) => toast.error(`Lost track of run ${started.number}. ${message(e)}`, { id: tid }));
      return started;
    },
    [refresh],
  );

  const readWebsite: Ctx["readWebsite"] = useCallback(
    async (website) => {
      const s = stateRef.current;
      if (!live) {
        toast.success(`Read ${website || s.profile.website} again. Nothing new changed your profile.`);
        return null;
      }
      const tid = toast.loading(`Reading ${website || s.profile.website}…`);
      try {
        const run = await api.startRun({ kind: "profile", website: website || undefined });
        const done = await watchRun(run.id, () => {}, { include: ["profile"] });
        if (done.status !== "done" || !done.profile) {
          toast.error(done.error ?? "Couldn't read the website.", { id: tid });
          return null;
        }
        toast.success(`Read ${done.profile.pagesRead.length} pages of ${done.profile.website}.`, { id: tid });
        await refresh();
        return { ...pickProfile(done.profile), pagesRead: done.profile.pagesRead };
      } catch (e) {
        toast.error(e instanceof ApiError && e.status === 409 ? "Already reading your website." : message(e), { id: tid });
        return null;
      }
    },
    [refresh],
  );

  return <StoreCtx.Provider value={{ ...state, set, reset, refresh, save, startScout, readWebsite }}>{children}</StoreCtx.Provider>;
}

export function useStore() {
  const c = useContext(StoreCtx);
  if (!c) throw new Error("useStore outside StoreProvider");
  return c;
}

/** Lead counts for the inbox header and side nav, in both modes. */
export function useCounts(): Counts {
  const { counts, status } = useStore();
  if (live && counts) return counts;
  const v = Object.values(status);
  return { review: v.filter((s) => s === "review").length, approved: v.filter((s) => s === "approved").length, skipped: v.filter((s) => s === "skipped").length, sentThisWeek: 14 };
}

/** Rough size of the first run for the profile, so the preview reacts to edits. */
export function estimateMatches(p: Profile) {
  const base = { b2b: 160, local: 240, stores: 190, partners: 120 }[p.businessType];
  const f = 0.55 + p.industries.length * 0.12 + p.sizes.length * 0.1 + p.regions.length * 0.18 - p.signals.length * 0.05;
  return Math.max(20, Math.round((base * f) / 5) * 5);
}
