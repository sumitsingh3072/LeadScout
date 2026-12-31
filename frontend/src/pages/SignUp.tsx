import { useState } from "react";
import { ArrowRight, Check, MailCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import DecryptedText from "@/components/effects/DecryptedText";
import { City3D } from "@/components/City3D";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { signupLeads } from "@/data/marketing";
import { live, pendingSite, sendCode, signInWithCode, signInWithGoogle } from "@/lib/auth";

const profile = [
  { k: "Business type", v: "B2B companies" },
  { k: "Industries", v: "Logistics, freight, distribution" },
  { k: "Company size", v: "11–200 people" },
  { k: "Regions", v: "India, UAE" },
  { k: "Buying signals", v: "Hiring sales reps, opening new sites" },
];

function Google() {
  return (
    <svg viewBox="0 0 24 24" className="size-[18px]" aria-hidden>
      <path fill="#4285F4" d="M22.6 12.3c0-.8-.1-1.6-.2-2.3H12v4.4h5.9c-.3 1.4-1 2.5-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8.1z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.7c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.6H2.1v2.8C3.9 20.5 7.7 23 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.1c-.2-.7-.4-1.4-.4-2.1s.1-1.4.4-2.1V7.1H2.1C1.4 8.6 1 10.2 1 12s.4 3.4 1.1 4.9l3.7-2.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.7l3.2-3.2C17.5 2.1 15 1 12 1 7.7 1 3.9 3.5 2.1 7.1l3.7 2.8c.9-2.7 3.3-4.5 6.2-4.5z" />
    </svg>
  );
}

export function SignUp() {
  const [email, setEmail] = useState("");
  const [site, setSite] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);

  /** Runs one sign-in step and shows what went wrong. The demo skips straight to the next screen. */
  const step = async (run: () => Promise<void>) => {
    if (!live) {
      location.hash = "#profile-setup";
      return;
    }
    setBusy(true);
    try {
      await run();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const google = () => {
    pendingSite.set(site);
    return step(signInWithGoogle);
  };

  const askCode = (e?: React.FormEvent) => {
    e?.preventDefault();
    pendingSite.set(site);
    const to = email.trim();
    return step(async () => {
      await sendCode(to);
      setCode("");
      setSentTo(to);
      if (!e) toast.success("Sent a new code.");
    });
  };

  // Signing in moves on to the next screen (useAuthRouting in App.tsx).
  const enterCode = (e: React.FormEvent) => {
    e.preventDefault();
    return step(() => signInWithCode(sentTo!, code));
  };

  return (
    <div className="grid min-h-svh bg-paper lg:grid-cols-2">
      <main className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between gap-4">
          <a href="#home" aria-label="Back to LeadScout home"><Logo /></a>
          <span className="flex items-center gap-2 text-sm text-soft"><ThemeToggle /><span>{live ? "Have an account? The same buttons sign you in." : <>Have an account? <a href="#inbox" className="font-semibold text-ink underline underline-offset-4">Log in</a></>}</span></span>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[420px]">
            <ol className="flex gap-2" aria-label="Sign-up progress">
              {["Account", "Profile", "First run"].map((s, i) => (
                <li key={s} className="flex-1">
                  <span className={i === 0 ? "block h-1.5 rounded-full bg-ink" : "block h-1.5 rounded-full bg-concrete"} aria-hidden />
                  <span className={i === 0 ? "mt-2 block text-sm font-semibold" : "mt-2 block text-sm text-soft"}>{s}</span>
                </li>
              ))}
            </ol>

            <h1 className="mt-10 text-[40px] leading-[1.05] font-semibold tracking-[-0.035em]">Create your account</h1>
            <p className="mt-3 text-[17px] text-soft">Your first run is free. No card, no sales call.</p>

            {sentTo ? (
              <form className="mt-8 rounded-2xl border bg-white p-5" onSubmit={enterCode}>
                <MailCheck className="size-6" aria-hidden />
                <div className="mt-3 text-lg font-semibold">Check your inbox</div>
                <p className="mt-1 text-sm text-soft" role="status">We sent a 6-digit code to {sentTo}. It lasts a few minutes.</p>
                <Label htmlFor="su-code" className="mt-4 text-sm">Code</Label>
                <Input id="su-code" autoFocus required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} title="The 6 digits from the email" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="mt-2 h-12 text-lg tracking-[0.3em]" />
                <Button type="submit" disabled={busy || code.length !== 6} className="mt-4 h-12 w-full text-[15px]">Continue<ArrowRight className="size-4" /></Button>
                <div className="mt-3 flex flex-wrap gap-2">
                  <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => askCode()}>Send a new code</Button>
                  <Button type="button" variant="ghost" size="sm" onClick={() => setSentTo(null)}>Use another email</Button>
                </div>
              </form>
            ) : (
            <>
            <Button variant="outline" className="mt-8 h-12 w-full text-[15px]" disabled={busy} onClick={google}><Google />Continue with Google</Button>

            <div className="my-6 flex items-center gap-4 text-sm text-soft">
              <Separator className="flex-1" />or with email<Separator className="flex-1" />
            </div>

            <form className="space-y-5" onSubmit={askCode}>
              <div className="space-y-2">
                <Label htmlFor="su-email" className="text-sm">Work email</Label>
                <Input id="su-email" type="email" required autoComplete="email" placeholder="you@company.com" value={email} onChange={(e) => setEmail(e.target.value)} className="h-12 text-base" />
              </div>
              <div className="space-y-2">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="su-site" className="text-sm">Company website</Label>
                  <span className="text-xs text-soft">Optional</span>
                </div>
                <div className="flex h-12 items-center overflow-hidden rounded-md border border-input shadow-xs focus-within:border-ink focus-within:ring-[3px] focus-within:ring-yellow">
                  <span className="flex h-full items-center border-r bg-concrete-2 px-3 text-sm text-soft" aria-hidden>https://</span>
                  <input id="su-site" inputMode="url" placeholder="yourcompany.com" value={site} onChange={(e) => setSite(e.target.value)} aria-describedby="su-site-help" className="h-full flex-1 bg-transparent px-3 text-base outline-none" />
                </div>
                <p id="su-site-help" className="text-sm text-soft">We read it to draft who you sell to. No website? Describe your customer on the next step.</p>
              </div>
              <Button type="submit" disabled={busy} className="h-12 w-full text-[15px]">Email me a code<ArrowRight className="size-4" /></Button>
            </form>
            </>
            )}
            <p className="mt-5 text-xs leading-relaxed text-soft">By continuing you agree to the <a href="./terms.html" className="underline">Terms</a> and <a href="./privacy.html" className="underline">Privacy policy</a>.</p>
          </div>
        </div>
      </main>

      <aside aria-label="What you get next" className="relative hidden overflow-hidden bg-concrete-2 lg:block dark:bg-[var(--sky)]">
        <City3D leads={signupLeads} tags={false} seed={23} distance={30} className="absolute inset-0" />
        <div className="relative flex h-full flex-col justify-between p-10 pointer-events-none">
          <h2 className="max-w-md text-[34px] leading-[1.08] font-semibold tracking-[-0.03em]">In two minutes, LeadScout knows who you sell to.</h2>
          <div className="pointer-events-auto w-full max-w-[420px] self-end rounded-2xl bg-white/95 p-5 shadow-[0_30px_60px_-30px_rgba(0,0,0,0.5)] ring-1 ring-black/5 backdrop-blur">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm text-soft">Drafted from routedesk.example</div>
                <div className="text-lg font-semibold">Your ideal customer</div>
              </div>
              <span className="rounded-full bg-yellow px-2.5 py-1 text-xs font-semibold">Draft</span>
            </div>
            <dl className="mt-4 divide-y divide-black/5">
              {profile.map((p, i) => (
                <div key={p.k} className="flex gap-4 py-2.5 text-sm">
                  <dt className="w-32 shrink-0 text-soft">{p.k}</dt>
                  <dd className="font-medium">
                    <DecryptedText text={p.v} animateOn="view" sequential revealDirection="start" speed={28 + i * 6} />
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-concrete-2 px-3.5 py-3 text-sm">
              <span className="flex items-center gap-2"><Check className="size-4" aria-hidden />About 214 matches for a first run</span>
              <span className="text-soft">Edit anytime</span>
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
