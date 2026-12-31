import { useEffect, useState } from "react";
import { Check, ExternalLink, FileSpreadsheet, Loader2, Lock, Play, Search, Sparkles, Wand2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { FitRing } from "@/components/FitRing";
import { useStore, type LeadStatus } from "@/lib/store";
import { formatSendAt, segmentTabs, useInbox, useLeadDetail, type InboxLead, type InboxStatus } from "@/lib/leads";
import { formatStarted } from "@/lib/runs";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";

const OPT_OUT = "If this isn’t relevant, reply “no thanks” and we won’t write again.";

function StatusPill({ s }: { s: InboxStatus }) {
  if (s === "sent") return <span className="inline-flex items-center gap-1 rounded-full bg-concrete-2 px-2 py-0.5 text-xs font-semibold"><Check className="size-3" />Sent</span>;
  if (s === "approved") return <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-xs font-semibold text-paper"><Check className="size-3" />Approved</span>;
  if (s === "skipped") return <span className="rounded-full bg-concrete-2 px-2 py-0.5 text-xs font-medium text-soft">Skipped</span>;
  return null;
}

type SetStatus = (ids: string[], s: LeadStatus) => Promise<Record<string, string | null> | null>;

function LeadDetail({ lead, setStatus }: { lead: InboxLead; setStatus: SetStatus }) {
  const { sending } = useStore();
  const { detail, extra, editDraft, commitDraft, rewriteShorter, setSendAt, hasDraft } = useLeadDetail(lead);
  const st = lead.status;
  const change = async (s: LeadStatus) => {
    await commitDraft();
    const r = await setStatus([lead.id], s);
    if (r) setSendAt(r[lead.id] ?? null);
    return r;
  };
  const approve = async () => {
    const r = await change("approved");
    if (!r) return;
    const when = formatSendAt(r[lead.id] ?? null);
    const from = sending.from || "your mailbox";
    const msg = !r[lead.id] && !detail?.email ? `${lead.company} approved. No contact email found, so it won't send.`
      : !sending.mailbox ? `${lead.company} approved. Connect a mailbox in Account to send it.`
      : when ? `${lead.company} approved. Sends ${when} from ${from}.`
      : `${lead.company} approved.`;
    toast.success(msg, { action: { label: "Undo", onClick: () => change("review") } });
  };
  const skip = async () => {
    if (await change("skipped")) toast(`${lead.company} skipped. The agent will rank similar leads lower.`, { action: { label: "Undo", onClick: () => change("review") } });
  };
  const industry = lead.industry || extra.industry;
  const city = lead.city || extra.city;
  const sendAt = formatSendAt(detail?.sendAt ?? null);
  const queued = st === "sent" ? "Sent."
    : st !== "approved" ? "Nothing sends without your approval."
    : !sendAt ? "Approved. No contact email, so nothing is queued."
    : !sending.mailbox ? `Queued for ${sendAt}. Connect a mailbox in Account to send it.`
    : `Queued. Sends ${sendAt}.`;

  if (!detail) {
    return <div className="flex items-center gap-2 py-10 text-sm text-soft"><Loader2 className="size-4 animate-spin" />Loading {lead.company}…</div>;
  }

  return (
    <article className="min-w-0" aria-label={`${lead.company} details`}>
      <div className="flex items-start gap-4">
        <FitRing value={lead.fit} size={56} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-2xl font-semibold tracking-[-0.02em]">{lead.company}</h2>
            <StatusPill s={st} />
          </div>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-soft">
            {lead.site && <a href={`https://${lead.site}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:text-ink">{lead.site}<ExternalLink className="size-3.5" aria-hidden /></a>}
            {industry && <><span aria-hidden>·</span>{industry}</>}{city && <><span aria-hidden>·</span>{city}</>}
          </p>
        </div>
        {lead.segment && <Badge variant="secondary" className="hidden shrink-0 sm:inline-flex">{lead.segment}</Badge>}
      </div>

      <section className="mt-7">
        <h3 className="text-sm font-semibold">Why now</h3>
        <ul className="mt-2.5 space-y-2">
          {detail.signals.length === 0 && <li className="text-sm text-soft">No signals found on their site.</li>}
          {detail.signals.map((s) => (
            <li key={s.text} className="flex gap-3 rounded-xl bg-concrete-2 px-3.5 py-3 text-[15px]">
              <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
              <span className="min-w-0 flex-1">{s.text}<span className="mt-0.5 block text-sm text-soft">{s.source} · {s.when}</span></span>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-7">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold">First email{detail.email && <span className="block text-xs font-normal text-soft">to {detail.email}</span>}</h3>
          <Button variant="ghost" size="sm" onClick={rewriteShorter} disabled={!hasDraft || st === "sent"}><Wand2 className="size-4" />Rewrite shorter</Button>
        </div>
        {!hasDraft && <p className="mt-1 text-sm text-soft">No draft: this lead scored below 70. Write one below if you want to send it.</p>}
        <div className="mt-2 overflow-hidden rounded-2xl border bg-white">
          <div className="flex items-center gap-2 border-b px-3.5">
            <Label htmlFor={`subj-${lead.id}`} className="text-sm font-normal text-soft">Subject</Label>
            <input
              id={`subj-${lead.id}`}
              value={detail.subject}
              onChange={(e) => editDraft({ subject: e.target.value })}
              onBlur={commitDraft}
              readOnly={st === "sent"}
              className="h-11 min-w-0 flex-1 bg-transparent text-[15px] font-medium outline-none"
            />
          </div>
          <label htmlFor={`body-${lead.id}`} className="sr-only">Email body</label>
          <Textarea
            id={`body-${lead.id}`}
            value={detail.body}
            onChange={(e) => editDraft({ body: e.target.value })}
            onBlur={commitDraft}
            readOnly={st === "sent"}
            className="min-h-32 rounded-none border-0 px-3.5 py-3 text-[15px] leading-relaxed shadow-none focus-visible:ring-0 dark:bg-transparent"
          />
          <p className="px-3.5 pb-3 text-sm text-soft">{sending.signature && <>{sending.signature}<br /></>}{OPT_OUT}</p>
        </div>
      </section>

      <div className="sticky bottom-0 -mx-1 mt-5 flex flex-wrap items-center justify-between gap-3 bg-paper/90 px-1 py-3 backdrop-blur">
        <span className="text-sm text-soft">{queued}</span>
        <div className="flex gap-2">
          <Button variant="outline" onClick={skip} disabled={st === "skipped" || st === "sent"}><X className="size-4" />Skip</Button>
          <Button onClick={approve} disabled={st === "approved" || st === "sent"}><Check className="size-4" />{st === "approved" ? "Approved" : "Approve email"}</Button>
        </div>
      </div>

      <section className="mt-7">
        <h3 className="text-sm font-semibold">Company</h3>
        <dl className="mt-2.5 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border">
          {detail.facts.map((f) => (
            <div key={f.k} className="bg-white px-3.5 py-3">
              <dt className="text-xs text-soft">{f.k}</dt>
              <dd className="mt-0.5 text-[15px] font-medium">{f.v}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-7 mb-4 flex items-start gap-3 rounded-2xl border border-dashed border-input p-4">
        <Lock className="mt-0.5 size-4 shrink-0 text-soft" aria-hidden />
        <div>
          <div className="flex items-center gap-2 text-[15px] font-semibold">Decision-maker <Badge className="bg-yellow text-[#111]">Coming soon</Badge></div>
          <p className="mt-1 text-sm text-soft">The right person’s name and role. Until then the email goes to the company’s public contact address.</p>
        </div>
      </section>
    </article>
  );
}

export function InboxPage() {
  const { startScout, lastRun, loaded } = useStore();
  const [seg, setSeg] = useState("All");
  const [q, setQ] = useState("");
  const [minFit, setMinFit] = useState("0");
  const [show, setShow] = useState<"all" | InboxStatus>("all");
  const inbox = useInbox({ segment: seg, q, minFit: Number(minFit), show });
  const { items: list, counts, segments, run } = inbox;
  const [selected, setSelected] = useState<string | null>(null);
  const [checked, setChecked] = useState<string[]>([]);
  const [sheet, setSheet] = useState(false);

  useEffect(() => {
    if (list.length && !list.some((l) => l.id === selected)) setSelected(list[0].id);
  }, [list]); // eslint-disable-line react-hooks/exhaustive-deps

  const lead = list.find((l) => l.id === selected) ?? list[0];
  const bulk = async (s: LeadStatus) => {
    const r = await inbox.setStatus(checked, s);
    if (!r) return;
    const queued = Object.values(r).filter(Boolean).length;
    toast.success(`${checked.length} leads ${s === "approved" ? `approved${queued < checked.length && s === "approved" ? `, ${queued} queued to send` : ""}` : "skipped"}.`);
    setChecked([]);
  };
  const sub = run
    ? `Run ${run.number} · ${formatStarted(run.startedAt).replace("Today, ", "today ")} · ${run.scanned} scanned, ${run.strong} strong fits${run.status === "running" || run.status === "queued" ? " · still running" : ""}`
    : inbox.loading || !loaded ? "Loading…" : "No runs yet. Start one to fill your inbox.";
  const empty = !inbox.loading && loaded && !run && !lastRun;

  return (
    <AppShell
      route="inbox"
      title="Lead inbox"
      sub={sub}
      actions={
        <Button variant="outline" onClick={inbox.exportXlsx} disabled={!run}>
          <FileSpreadsheet className="size-4" />Export to Excel
        </Button>
      }
    >
      <div className="grid grid-cols-3 divide-x border-b sm:grid-cols-4">
        {[
          { k: "Waiting for you", v: counts.review },
          { k: "Approved", v: counts.approved },
          { k: "Skipped", v: counts.skipped },
          { k: "Sent this week", v: counts.sentThisWeek },
        ].map((c, i) => (
          <div key={c.k} className={cn("px-5 py-4 sm:px-8", i === 3 && "hidden sm:block")}>
            <div className="text-2xl font-semibold tabular-nums">{c.v}</div>
            <div className="text-sm text-soft">{c.k}</div>
          </div>
        ))}
      </div>

      <div className="overflow-x-auto overflow-y-hidden border-b px-3 [scrollbar-width:none] sm:px-6">
        <Tabs value={seg} onValueChange={setSeg}>
          <TabsList className="h-12 gap-1 rounded-none bg-transparent p-0">
            {segmentTabs.map((s) => (
              <TabsTrigger key={s} value={s} className="h-12 flex-none rounded-none border-0 px-3 text-sm data-[state=active]:bg-transparent data-[state=active]:font-semibold data-[state=active]:shadow-[inset_0_-2px_0_var(--ink)] dark:data-[state=active]:border-0 dark:data-[state=active]:bg-transparent dark:data-[state=active]:text-ink">
                {s}<span className="ml-1.5 text-xs tabular-nums text-soft">{segments[s] ?? 0}</span>
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(340px,0.9fr)_minmax(0,1.4fr)]">
        <section className="min-w-0 border-r" aria-label="Leads">
          <div className="flex flex-wrap items-center gap-2 border-b p-3 sm:px-5">
            <div className="relative min-w-[150px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-soft" aria-hidden />
              <label htmlFor="lead-search" className="sr-only">Search leads</label>
              <Input id="lead-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search leads" className="h-10 pl-9 text-base" />
            </div>
            <Select value={minFit} onValueChange={setMinFit}>
              <SelectTrigger className="h-10 w-[104px]" aria-label="Minimum fit"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="0">Any fit</SelectItem>
                <SelectItem value="80">Fit 80+</SelectItem>
                <SelectItem value="90">Fit 90+</SelectItem>
              </SelectContent>
            </Select>
            <Select value={show} onValueChange={(v) => setShow(v as typeof show)}>
              <SelectTrigger className="h-10 w-[128px]" aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                <SelectItem value="review">Waiting</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="skipped">Skipped</SelectItem>
                <SelectItem value="sent">Sent</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {checked.length > 0 && (
            <div className="flex items-center justify-between gap-3 border-b bg-yellow px-4 py-2.5 text-sm font-medium sm:px-5">
              <span>{checked.length} selected</span>
              <div className="flex gap-2">
                <Button size="sm" variant="ghost" className="text-[#111] hover:bg-black/10" onClick={() => bulk("skipped")}>Skip</Button>
                <Button size="sm" className="bg-[#111] text-white hover:bg-[#111]/85" onClick={() => bulk("approved")}>Approve all</Button>
              </div>
            </div>
          )}

          <ul className="divide-y">
            {list.map((l) => (
              <li key={l.id} className={cn("flex items-center gap-3 px-4 transition-colors sm:px-5", l.id === lead?.id ? "bg-yellow/30 dark:bg-yellow/10" : "hover:bg-concrete-2/60", l.status === "skipped" && "opacity-55")}>
                <Checkbox
                  aria-label={`Select ${l.company}`}
                  checked={checked.includes(l.id)}
                  onCheckedChange={(c) => setChecked((x) => (c ? [...x, l.id] : x.filter((i) => i !== l.id)))}
                />
                <button
                  className="flex min-w-0 flex-1 items-center gap-3 py-3.5 text-left"
                  aria-pressed={l.id === lead?.id}
                  onClick={() => {
                    setSelected(l.id);
                    if (window.innerWidth < 1024) setSheet(true);
                  }}
                >
                  <FitRing value={l.fit} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2"><span className="truncate text-[15px] font-semibold">{l.company}</span><StatusPill s={l.status} /></span>
                    <span className="block truncate text-sm text-soft">{l.why}</span>
                    <span className="mt-0.5 block truncate text-xs text-soft">{[l.segment, l.city].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
            {inbox.loading && list.length === 0 && <li className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-soft"><Loader2 className="size-4 animate-spin" />Loading leads…</li>}
            {!inbox.loading && list.length === 0 && !empty && <li className="px-5 py-10 text-center text-sm text-soft">No leads match these filters.</li>}
            {empty && (
              <li className="px-5 py-12 text-center">
                <p className="text-[15px] font-semibold">Your inbox is empty</p>
                <p className="mt-1 text-sm text-soft">Start a run and the agent fills it with scored leads and draft emails.</p>
                <Button className="mt-4 bg-yellow text-[#111] hover:bg-yellow/85" onClick={() => startScout()}><Play className="size-4" />Run now</Button>
              </li>
            )}
          </ul>
          {inbox.sample && <p className="px-5 py-4 text-xs text-soft">Sample data: showing {list.length} of 28 strong fits. Company names are made up.</p>}
        </section>

        <section className="hidden min-w-0 px-8 py-7 lg:block">
          {lead ? <LeadDetail key={lead.id} lead={lead} setStatus={inbox.setStatus} /> : !inbox.loading && <p className="py-10 text-sm text-soft">Pick a lead to see why it fits and its draft email.</p>}
        </section>
      </div>

      <Sheet open={sheet} onOpenChange={setSheet}>
        <SheetContent side="right" className="w-full overflow-y-auto bg-paper p-5 sm:max-w-lg lg:hidden">
          <SheetTitle className="sr-only">{lead?.company ?? "Lead"}</SheetTitle>
          <SheetDescription className="sr-only">Lead details and draft email</SheetDescription>
          <div className="pt-6">{lead && <LeadDetail key={lead.id} lead={lead} setStatus={inbox.setStatus} />}</div>
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
