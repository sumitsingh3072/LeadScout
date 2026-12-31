import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Row } from "@/components/ProfileForm";
import { setTheme, useIsDark } from "@/lib/theme";
import { useStore } from "@/lib/store";
import { api, live } from "@/lib/api";
import { signOut } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { AppShell } from "@/components/layout/AppShell";

const mailboxes = [
  { id: "gmail", label: "Gmail" },
  { id: "outlook", label: "Outlook" },
] as const;

export function AccountPage() {
  const { sending, set, reset, save, refresh, user, workspace } = useStore();
  const [name, setName] = useState(user.name);
  useEffect(() => setName(user.name), [user.name]);
  const dark = useIsDark();
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const connect = async (id: "gmail" | "outlook") => {
    if (live) {
      try {
        const { authorizeUrl } = await api.integration(id);
        if (authorizeUrl) location.assign(authorizeUrl);
      } catch (e) {
        toast.error((e as Error).message);
      }
      return;
    }
    set({ sending: { ...sending, mailbox: id } });
    toast.success(`${id === "gmail" ? "Gmail" : "Outlook"} connected. In the live app you approve sending on ${id === "gmail" ? "Google" : "Microsoft"} first.`);
  };

  const disconnect = async () => {
    if (live && sending.mailbox) await api.integration(sending.mailbox, { active: false }).catch((e) => toast.error((e as Error).message));
    set({ sending: { ...sending, mailbox: null, from: live ? "" : sending.from } });
    if (live) refresh();
    toast("Mailbox disconnected. Approved emails wait until you connect one again.");
  };

  const deactivate = async () => {
    setBusy(true);
    try {
      if (live) {
        await api.saveWorkspace({ active: false });
        await signOut();
      } else {
        reset();
      }
      setConfirm(false);
      toast(live ? "Workspace deactivated. Sign in again to reactivate it." : "Demo reset. In the live app this deactivates the workspace.");
      location.hash = "#home";
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <AppShell route="account" title="Account" sub="Changes save as you go.">
      <div className="max-w-[1000px] px-5 py-8 sm:px-8">
        <Row title="Your details" help="Your email comes from how you signed in.">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="ac-name">Name</Label><Input id="ac-name" value={name} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name.trim() !== user.name && save({ user: { name: name.trim() } })} className="h-11 text-base" /></div>
            <div className="space-y-1.5"><Label htmlFor="ac-mail">Email</Label><Input id="ac-mail" type="email" value={user.email} readOnly className="h-11 bg-concrete-2 text-base" /></div>
          </div>
        </Row>

        <Row title="Sending" help="Approved emails go out from your own mailbox, spread through the day.">
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="text-sm font-medium">Send from</div>
              {sending.mailbox ? (
                <div className="flex max-w-md flex-wrap items-center justify-between gap-3 rounded-xl border bg-white p-3.5">
                  <div>
                    <div className="font-semibold">{sending.from}</div>
                    <div className="text-sm text-soft">{sending.mailbox === "gmail" ? "Gmail" : "Outlook"} · connected</div>
                  </div>
                  <Button variant="outline" size="sm" onClick={disconnect}>Disconnect</Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {mailboxes.map((m) => (
                    <Button key={m.id} variant="outline" onClick={() => connect(m.id)}>Connect {m.label}</Button>
                  ))}
                </div>
              )}
              <p className="text-sm text-soft">LeadScout can only send mail you approve. It never reads your inbox.</p>
            </div>
            <div>
              <div className="flex max-w-md items-baseline justify-between gap-4"><Label htmlFor="ac-daily">Most emails per day</Label><span className="text-xl font-semibold tabular-nums">{sending.daily}</span></div>
              <Slider id="ac-daily" className="mt-3 max-w-md" min={5} max={100} step={5} value={[sending.daily]} onValueChange={([v]) => set({ sending: { ...sending, daily: v } })} onValueCommit={([v]) => save({ sending: { daily: v } })} aria-label="Most emails per day" />
              <p className="mt-2 text-sm text-soft">New mailboxes do best under 40 a day.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ac-sig">Signature</Label>
              <Textarea id="ac-sig" value={sending.signature} onChange={(e) => set({ sending: { ...sending, signature: e.target.value } })} onBlur={(e) => save({ sending: { signature: e.target.value } })} className="min-h-20 max-w-md text-base" />
            </div>
            <div className="flex max-w-md items-start justify-between gap-4 rounded-xl bg-concrete-2 p-3.5">
              <div><div className="text-sm font-semibold">Opt-out line</div><p className="text-sm text-soft">Added to every email. Always on.</p></div>
              <Switch checked disabled aria-label="Opt-out line, always on" />
            </div>
          </div>
        </Row>

        <Row title="Appearance">
          <div className="inline-flex gap-1 rounded-xl bg-concrete-2 p-1" role="radiogroup" aria-label="Theme">
            {[
              { id: false, label: "Light", icon: Sun },
              { id: true, label: "Dark", icon: Moon },
            ].map(({ id, label, icon: Icon }) => (
              <button
                key={label}
                role="radio"
                aria-checked={dark === id}
                onClick={() => setTheme(id)}
                className={cn("inline-flex h-10 items-center gap-2 rounded-lg px-4 text-sm font-medium", dark === id ? "bg-white shadow-sm ring-1 ring-black/5" : "text-soft")}
              >
                <Icon className="size-4" aria-hidden />{label}
              </button>
            ))}
          </div>
        </Row>

        <Row title="Deactivate workspace" help="Stops schedules and sending and disconnects your mailbox. Your profile, runs and leads are kept.">
          <Button variant="outline" className="border-destructive/40 text-destructive hover:bg-destructive/10" onClick={() => setConfirm(true)}>Deactivate workspace</Button>
        </Row>
      </div>

      <Dialog open={confirm} onOpenChange={setConfirm}>
        <DialogContent className="bg-paper sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Deactivate {workspace.name || "this"} workspace?</DialogTitle>
            <DialogDescription>Scheduled runs stop, approved emails stay unsent and your mailbox is disconnected. Nothing is deleted: sign in again to reactivate.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button variant="destructive" disabled={busy} onClick={deactivate}>Deactivate</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
