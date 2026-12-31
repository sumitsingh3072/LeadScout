/**
 * Typed client for the LeadScout API (backend/). Seven endpoints, GET and POST only.
 * Every call sends the Neon Auth access token. `live` is false in the local demo.
 */
import { accessToken, live } from "@/lib/auth";
import type { Profile } from "@/lib/store";

// Without VITE_API_URL the API is on the same origin.
const BASE = ((import.meta.env.VITE_API_URL as string | undefined) || "/api/v1").replace(/\/$/, "");
export { live };

export type WorkspaceInclude = "user" | "profile" | "schedule" | "sending" | "digest" | "usage" | "counts" | "connections" | "lastRun";
export type Provider = "gmail" | "outlook" | "slack" | "sheets" | "n8n";
export type LeadStatus = "review" | "approved" | "skipped" | "sent";

export type Workspace = {
  id: string;
  name: string;
  active: boolean;
  user?: { name: string; email: string; avatarUrl?: string | null };
  profile?: (Profile & { pagesRead: string[]; status: "draft" | "confirmed" }) | null;
  schedule?: { on: boolean; every: "day" | "weekday" | "week"; at: string; tz: string; nextRunAt?: string | null };
  sending?: { from: string | null; mailbox: "gmail" | "outlook" | null; daily: number; signature: string };
  digest?: { on: boolean };
  usage?: { leadsToday: number; dailyCap: number; resetsAt: string; leadsThisMonth: number; minutesPer100: number };
  counts?: { review: number; approved: number; skipped: number; sentThisWeek: number };
  connections?: Partial<Record<Provider, { status: "connected" | "off" | "error"; label?: string | null }>>;
  lastRun?: RunSummary | null;
  estimate?: { matches: number };
};

export type RunSummary = { id: string; number: number; kind: "scout" | "profile"; status: RunStatus; trigger: "manual" | "schedule"; startedAt: string; finishedAt?: string | null; scanned: number; strong: number };
export type RunStatus = "queued" | "running" | "done" | "failed" | "capped";
export type RunEvent = { id: number; at: string; text: string };
export type RunDetail = RunSummary & {
  phase: string;
  progress: number;
  counters: { found: number; processed: number; strong: number; drafted: number };
  segments: Record<string, number>;
  error: string | null;
  steps?: { label: string; state: "done" | "active" | "waiting" }[];
  events?: RunEvent[];
  leads?: LeadRow[];
  profile?: Workspace["profile"];
};

export type LeadRow = { id: string; company: string; site: string | null; why: string; segment: string; city: string | null; industry: string | null; fit: number; status: LeadStatus };
export type LeadDetail = {
  lead: LeadRow & { industry: string | null; size: string | null; founded: string | null; email: string | null; sendAt?: string | null; sentAt?: string | null };
  signals?: { text: string; source: string; when: string; url?: string | null }[];
  draft?: { subject: string; body: string } | null;
  company?: { k: string; v: string }[];
};
export type LeadList = {
  items: LeadRow[];
  next: string | null;
  stats?: Workspace["counts"];
  segments?: Record<string, number>;
  run?: RunSummary | null;
};

export class ApiError extends Error {
  constructor(public status: number, public body: unknown) {
    super(typeof body === "object" && body && "detail" in body ? String((body as { detail: unknown }).detail) : `API error ${status}`);
  }
}

type Query = Record<string, string | number | boolean | undefined | null | string[]>;
function qs(q?: Query) {
  if (!q) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) {
    if (v === undefined || v === null || v === "") continue;
    p.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}

async function call<T>(method: "GET" | "POST", path: string, opts: { query?: Query; body?: unknown } = {}): Promise<T> {
  const token = await accessToken();
  const res = await fetch(`${BASE}${path}${qs(opts.query)}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

export type WorkspaceUpdate = Partial<{
  profile: Partial<Profile> & { status?: "draft" | "confirmed" };
  schedule: Partial<NonNullable<Workspace["schedule"]>>;
  sending: Partial<Pick<NonNullable<Workspace["sending"]>, "daily" | "signature">>;
  digest: { on: boolean };
  user: { name: string };
  active: boolean;
}>;

export type LeadQuery = {
  run?: string;
  segment?: string;
  minFit?: number;
  status?: LeadStatus;
  q?: string;
  sort?: "fit" | "newest" | "company";
  limit?: number;
  cursor?: string;
  include?: ("stats" | "segments" | "run")[];
};

export const api = {
  /** 1. GET /workspace */
  workspace: (include: WorkspaceInclude[]) => call<Workspace>("GET", "/workspace", { query: { include } }),
  /** 2. POST /workspace. With dryRun the profile is checked and estimated, not saved. */
  saveWorkspace: (body: WorkspaceUpdate, dryRun = false) => call<Workspace>("POST", "/workspace", { body, query: { dryRun: dryRun || undefined } }),
  /** 3. POST /runs */
  startRun: (body: { kind: "scout"; limit: number } | { kind: "profile"; website?: string }) =>
    call<{ id: string; number: number; status: RunStatus }>("POST", "/runs", { body }),
  /** 4. GET /runs */
  runs: (query: { kind?: "scout" | "profile"; limit?: number; cursor?: string } = {}) => call<{ items: RunSummary[]; next: string | null }>("GET", "/runs", { query }),
  /** 4. GET /runs/{id} */
  run: (id: string, query: { include?: ("steps" | "events" | "leads" | "profile")[]; since?: number; leadsLimit?: number } = {}) =>
    call<RunDetail>("GET", `/runs/${encodeURIComponent(id)}`, { query }),
  /** 5. GET /leads */
  leads: (query: LeadQuery = {}) => call<LeadList>("GET", "/leads", { query }),
  /** 5. GET /leads/{id} */
  lead: (id: string, include: ("signals" | "draft" | "company")[] = ["signals", "draft", "company"]) =>
    call<LeadDetail>("GET", `/leads/${encodeURIComponent(id)}`, { query: { include } }),
  /** 5. GET /leads?format=xlsx: downloads the file with the same filters as the list. */
  exportLeads: async (query: LeadQuery = {}) => {
    const token = await accessToken();
    const res = await fetch(`${BASE}/leads${qs({ ...query, include: undefined, format: "xlsx" })}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) throw new ApiError(res.status, await res.json().catch(() => null));
    const name = /filename="?([^";]+)"?/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? "leads.xlsx";
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    a.click();
    URL.revokeObjectURL(url);
  },
  /** 6. POST /leads */
  updateLeads: (body: { ids: string[]; status?: Exclude<LeadStatus, "sent">; draft?: { subject: string; body: string } | { rewrite: "shorter" } }) =>
    call<{ items: (LeadRow & { sendAt?: string | null; email?: string | null; draft?: { subject: string | null; body: string | null } | null })[]; counts: Workspace["counts"] }>("POST", "/leads", { body }),
  /** 7. POST /integrations/{provider}. {} for a mailbox, {url} for Slack, Sheets or n8n, {active:false} to disconnect. */
  integration: (provider: Provider, body: { url?: string; active?: boolean } = {}) =>
    call<{ authorizeUrl?: string; status?: string; test?: string }>("POST", `/integrations/${provider}`, { body }),
};
