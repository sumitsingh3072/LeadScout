import { useEffect, useState } from "react";
import { LoaderCircle } from "lucide-react";
import { toast } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Toaster } from "@/components/ui/sonner";
import { StoreProvider } from "@/lib/store";
import { Landing } from "@/pages/Landing";
import { SignUp } from "@/pages/SignUp";
import { ProfileSetup } from "@/pages/onboarding/ProfileSetup";
import { FirstRun } from "@/pages/onboarding/FirstRun";
import { InboxPage } from "@/pages/app/InboxPage";
import { RunsPage } from "@/pages/app/RunsPage";
import { CustomerPage } from "@/pages/app/CustomerPage";
import { ConnectionsPage } from "@/pages/app/ConnectionsPage";
import { AccountPage } from "@/pages/app/AccountPage";
import { backFromGoogle, isSignedIn, live, onAuth, pendingSite } from "@/lib/auth";
import { api } from "@/lib/api";

const screens = {
  signup: SignUp,
  "profile-setup": ProfileSetup,
  "first-run": FirstRun,
  inbox: InboxPage,
  runs: RunsPage,
  customer: CustomerPage,
  connections: ConnectionsPage,
  account: AccountPage,
} as const;
type Screen = keyof typeof screens | "landing";

const read = (): Screen => {
  const h = location.hash.slice(1);
  return h in screens ? (h as Screen) : "landing";
};

function useRoute() {
  const [route, setRoute] = useState<Screen>(read);
  useEffect(() => {
    const on = () => {
      const next = read();
      setRoute((prev) => {
        // landing keeps its in-page anchors; every other switch starts at the top
        if (prev !== next) window.scrollTo(0, 0);
        return next;
      });
    };
    addEventListener("hashchange", on);
    return () => removeEventListener("hashchange", on);
  }, []);
  return route;
}

const googleFailed = "Google sign-in didn't finish. Try again, or use a code by email.";
const publicScreens: Screen[] = ["landing", "signup"];

/**
 * Live mode only. After Google or the emailed code, send new users to
 * profile setup (starting the website read if they typed one) and returning users to the inbox.
 * App screens need a session. Returns true while someone back from Google waits for their screen.
 */
function useAuthRouting(route: Screen): boolean {
  const [arriving, setArriving] = useState(backFromGoogle);

  useEffect(() => {
    if (!live) return;
    if (new URLSearchParams(location.search).get("signin") === "failed") {
      history.replaceState(null, "", `${location.pathname}#signup`);
      dispatchEvent(new HashChangeEvent("hashchange"));
      toast.error(googleFailed);
    }
    return onAuth(async (event, session) => {
      if (event === "out") {
        if (!publicScreens.includes(read())) location.hash = "#signup";
        return;
      }
      if (!session && backFromGoogle && read() === "landing") {
        location.hash = "#signup";
        toast.error(googleFailed);
        return;
      }
      if (event !== "in" || !session || !publicScreens.includes(read())) return;
      try {
        const ws = await api.workspace(["profile"]);
        if (!ws.active) await api.saveWorkspace({ active: true });
        if (ws.profile?.status === "confirmed") {
          location.hash = "#inbox";
          return;
        }
        const site = pendingSite.take();
        if (site) await api.startRun({ kind: "profile", website: site });
        location.hash = "#profile-setup";
      } catch {
        location.hash = "#profile-setup";
      }
    });
  }, []);

  useEffect(() => {
    if (route !== "landing") setArriving(false);
    if (!live || publicScreens.includes(route)) return;
    isSignedIn().then((yes) => {
      if (!yes) location.hash = "#signup";
    });
  }, [route]);

  return arriving && route === "landing";
}

function SigningIn() {
  return (
    <main className="grid min-h-svh place-items-center bg-background p-6">
      <p role="status" className="flex items-center gap-3 text-soft"><LoaderCircle className="size-5 animate-spin" aria-hidden />Signing you in…</p>
    </main>
  );
}

export default function App() {
  const route = useRoute();
  const arriving = useAuthRouting(route);
  const Page = route === "landing" ? Landing : screens[route];
  return (
    <StoreProvider>
      <TooltipProvider>
        {arriving ? <SigningIn /> : <Page />}
        <Toaster position="bottom-right" />
      </TooltipProvider>
    </StoreProvider>
  );
}
