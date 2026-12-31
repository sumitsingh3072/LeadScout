import { useState } from "react";
import { Check, FileSpreadsheet, Inbox, Mail } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { integrations, laterIntegrations, type Integration } from "@/data/app";
import { useStore } from "@/lib/store";
import { api, live, type Provider } from "@/lib/api";
import { AppShell } from "@/components/layout/AppShell";

const SHEETS_EMAIL = (import.meta.env.VITE_SHEETS_SHARE_EMAIL as string | undefined) || "the LeadScout service account";

function ConnectDialog({ it, onClose }: { it: Integration | null; onClose: () => void }) {
  const { set, refresh } = useStore();
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  if (!it) return null;
  const connect = async () => {
    setBusy(true);
    try {
      if (live) await api.integration(it.id as Provider, { url: value.trim() });
      set((x) => ({ connected: { ...x.connected, [it.id]: true } }));
      if (live) refresh();
      toast.success(`${it.name} connected. We sent a test message.`);
      setValue("");
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="bg-paper sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Connect {it.name}</DialogTitle>
          <DialogDescription>{it.what}</DialogDescription>
        </DialogHeader>
        {it.setup === "url" && (
          <div className="space-y-2">
            <Label htmlFor="hook">{it.id === "slack" ? "Slack incoming webhook URL" : "Webhook URL"}</Label>
            <Input
              id="hook"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              placeholder={it.id === "slack" ? "https://hooks.slack.com/services/…" : "https://your-n8n.example/webhook/leads"}
              className="h-11 text-base"
            />
            <p className="text-sm text-soft">
              {it.id === "slack"
                ? "Create one in Slack under Apps › Incoming Webhooks and pick the channel. We post a summary when a run finishes."
                : "We send one POST per approved lead with company, signals and the email, and one when a run finishes."}
            </p>
          </div>
        )}
        {it.setup === "sheet" && (
          <div className="space-y-2">
            <Label htmlFor="sheet">Sheet link</Label>
            <Input id="sheet" value={value} onChange={(e) => setValue(e.target.value)} placeholder="Paste a Google Sheets link" className="h-11 text-base" />
            <p className="text-sm text-soft">
              First share the sheet as Editor with <span className="font-medium text-ink">{SHEETS_EMAIL}</span>. New rows are added after each run.
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={connect} disabled={busy || !value.trim()}>Connect</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ConnectionsPage() {
  const { connected, digest, sending, set, save } = useStore();
  const [dlg, setDlg] = useState<Integration | null>(null);

  return (
    <AppShell route="connections" title="Connections" sub="LeadScout works fully on its own. Connect other tools only if you want leads to land there too.">
      <div className="max-w-[1000px] space-y-10 px-5 py-8 sm:px-8">
        <section aria-labelledby="built-h">
          <h2 id="built-h" className="text-base font-semibold">Built in</h2>
          <div className="mt-3 divide-y rounded-2xl border bg-white">
            <div className="flex items-center gap-4 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-concrete-2"><Inbox className="size-5" aria-hidden /></span>
              <div className="min-w-0 flex-1"><div className="font-semibold">Lead inbox</div><p className="text-sm text-soft">Review, edit and approve every lead here.</p></div>
              <span className="flex items-center gap-1 text-sm font-medium"><Check className="size-4" />Always on</span>
            </div>
            <div className="flex items-center gap-4 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-concrete-2"><FileSpreadsheet className="size-5" aria-hidden /></span>
              <div className="min-w-0 flex-1"><div className="font-semibold">Excel export</div><p className="text-sm text-soft">Download any run as .xlsx from the inbox.</p></div>
              <span className="flex items-center gap-1 text-sm font-medium"><Check className="size-4" />Always on</span>
            </div>
            <div className="flex flex-wrap items-center gap-4 p-4">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-concrete-2"><Mail className="size-5" aria-hidden /></span>
              <div className="min-w-0 flex-1">
                <Label htmlFor="digest" className="font-semibold">Email digest</Label>
                <p className="text-sm text-soft">
                  A short email to you with the top leads after each run, sent from your mailbox.
                  {!sending.mailbox && <> <a href="#account" className="font-medium text-ink underline underline-offset-4">Connect a mailbox</a> to get it.</>}
                </p>
              </div>
              <Switch id="digest" checked={digest.on} onCheckedChange={(on) => save({ digest: { on } })} />
            </div>
          </div>
        </section>

        <section aria-labelledby="opt-h">
          <h2 id="opt-h" className="text-base font-semibold">Optional</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {integrations.map((it) => {
              const on = connected[it.id];
              return (
                <li key={it.id} className="flex flex-col rounded-2xl border bg-white p-4">
                  <div className="flex items-center gap-3">
                    <span className="grid size-10 place-items-center rounded-xl bg-ink text-sm font-semibold text-paper" aria-hidden>{it.mono}</span>
                    <div className="min-w-0 flex-1">
                      <div className="font-semibold">{it.name}</div>
                      <div className="text-xs text-soft">{on ? "Connected" : "Not connected"}</div>
                    </div>
                    {on && <span className="size-2.5 rounded-full bg-yellow ring-2 ring-ink/70" aria-hidden />}
                  </div>
                  <p className="mt-3 flex-1 text-sm leading-relaxed text-soft">{it.what}</p>
                  <div className="mt-4">
                    {on ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={async () => {
                          if (live) await api.integration(it.id as Provider, { active: false }).catch((e) => toast.error((e as Error).message));
                          set((x) => ({ connected: { ...x.connected, [it.id]: false } }));
                          toast(`${it.name} disconnected.`);
                        }}
                      >
                        Disconnect
                      </Button>
                    ) : (
                      <Button size="sm" onClick={() => setDlg(it)}>Connect</Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="later-h">
          <h2 id="later-h" className="text-base font-semibold">Coming later</h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2">
            {laterIntegrations.map((it) => (
              <li key={it.id} className="flex items-center gap-3 rounded-2xl border border-dashed p-4">
                <span className="grid size-10 place-items-center rounded-xl bg-concrete-2 text-sm font-semibold text-soft" aria-hidden>{it.mono}</span>
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{it.name}</div>
                  <p className="text-sm text-soft">{it.what}</p>
                </div>
                <span className="shrink-0 rounded-full bg-concrete-2 px-2.5 py-1 text-xs font-semibold text-soft">Later</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-soft">Until then, n8n can pass approved leads to any CRM.</p>
        </section>
      </div>
      <ConnectDialog it={dlg} onClose={() => setDlg(null)} />
    </AppShell>
  );
}
