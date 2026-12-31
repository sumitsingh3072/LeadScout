import { toast } from "sonner";
import { useState, type ReactNode } from "react";
import { ChevronsUpDown, Inbox, Link2, LogOut, Menu, Moon, Play, Sun, Target, UserRound, History } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Logo } from "@/components/Logo";
import { setTheme, useIsDark } from "@/lib/theme";
import { useCounts, useStore } from "@/lib/store";
import { signOut } from "@/lib/auth";
import { cn } from "@/lib/utils";

export type AppRoute = "inbox" | "runs" | "customer" | "connections" | "account";

const nav: { id: AppRoute; label: string; icon: React.ElementType }[] = [
  { id: "inbox", label: "Lead inbox", icon: Inbox },
  { id: "runs", label: "Runs", icon: History },
  { id: "customer", label: "Ideal customer", icon: Target },
  { id: "connections", label: "Connections", icon: Link2 },
  { id: "account", label: "Account", icon: UserRound },
];

function SideNav({ route, onNavigate }: { route: AppRoute; onNavigate?: () => void }) {
  const { schedule, connected, user, workspace, startScout } = useStore();
  const review = useCounts().review;
  const conn = ["slack", "sheets", "n8n"].filter((k) => connected[k]).length;
  const label = (workspace.name || user.email || "LeadScout").replace(/[^A-Za-z0-9 ]/g, "");
  const marks = label.match(/\b[A-Za-z0-9]|[A-Z]/g) ?? [];
  const initials = (marks.length > 1 ? marks.join("") : label).slice(0, 2).toUpperCase();
  const [starting, setStarting] = useState(false);
  const run = async () => {
    setStarting(true);
    await startScout();
    setStarting(false);
  };
  const dark = useIsDark();
  return (
    <div className="flex h-full flex-col gap-1 p-3">
      <a href="#home" className="mb-4 px-2 pt-1.5" aria-label="LeadScout home"><Logo /></a>

      <DropdownMenu>
        <DropdownMenuTrigger className="mb-3 flex items-center gap-2.5 rounded-xl bg-white px-2.5 py-2 text-left shadow-sm ring-1 ring-black/5 outline-none focus-visible:ring-2 focus-visible:ring-ink">
          <span className="grid size-8 place-items-center rounded-lg bg-ink text-sm font-semibold text-paper">{initials}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">{workspace.name || "Your workspace"}</span>
            <span className="block truncate text-xs text-soft">{user.name ? `${user.name.split(" ")[0]} · ` : ""}Free plan</span>
          </span>
          <ChevronsUpDown className="size-4 text-soft" aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuLabel className="truncate">{user.email}</DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => (location.hash = "#account")}><UserRound />Account</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setTheme(!dark)}>{dark ? <Sun /> : <Moon />}{dark ? "Light mode" : "Dark mode"}</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => signOut().then(() => { location.hash = "#home"; }, (e: Error) => toast.error(e.message))}><LogOut />Log out</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      <nav aria-label="App" className="flex flex-col gap-0.5">
        {nav.map(({ id, label, icon: Icon }) => {
          const on = id === route;
          const count = id === "inbox" ? review : id === "connections" ? conn : 0;
          return (
            <a
              key={id}
              href={`#${id}`}
              onClick={onNavigate}
              aria-current={on ? "page" : undefined}
              className={cn("flex h-10 items-center gap-2.5 rounded-lg px-2.5 text-[15px]", on ? "bg-white font-semibold shadow-sm ring-1 ring-black/5" : "text-soft hover:bg-white/60 hover:text-ink")}
            >
              <Icon className="size-[18px]" aria-hidden />
              <span className="flex-1">{label}</span>
              {count > 0 && <span className={cn("rounded-full px-1.5 text-xs tabular-nums", id === "inbox" ? "bg-yellow font-semibold text-[#111]" : "text-soft")}>{count}</span>}
            </a>
          );
        })}
      </nav>

      <div className="mt-auto rounded-2xl bg-white p-3.5 shadow-sm ring-1 ring-black/5">
        <div className="text-sm font-semibold">{schedule.on ? `Next run ${schedule.every === "week" ? "Monday" : "tomorrow"} ${schedule.at}` : "Manual runs"}</div>
        <p className="mt-0.5 text-xs leading-relaxed text-soft">{schedule.on ? "Or run now for fresh leads." : "No schedule. Run whenever you need leads."}</p>
        <Button size="sm" className="mt-3 w-full bg-yellow text-[#111] hover:bg-yellow/85" disabled={starting} onClick={run}><Play className="size-4" />Run now</Button>
      </div>
    </div>
  );
}

export function AppShell({ route, title, sub, actions, children }: { route: AppRoute; title: string; sub?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-svh bg-paper lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <aside className="sticky top-0 hidden h-svh border-r bg-concrete-2 lg:block">
        <SideNav route={route} />
      </aside>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="left" className="w-[280px] bg-concrete-2 p-0">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SheetDescription className="sr-only">Move between LeadScout screens</SheetDescription>
          <SideNav route={route} onNavigate={() => setOpen(false)} />
        </SheetContent>
      </Sheet>

      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b bg-paper/90 px-4 backdrop-blur-md lg:hidden">
          <Button variant="ghost" size="icon" aria-label="Open menu" onClick={() => setOpen(true)}><Menu className="size-5" /></Button>
          <Logo />
        </header>
        <div className="border-b px-5 py-5 sm:px-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="min-w-0">
              <h1 className="text-[28px] leading-tight font-semibold tracking-[-0.025em] sm:text-[32px]">{title}</h1>
              {sub && <div className="mt-1 text-[15px] text-soft">{sub}</div>}
            </div>
            {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
          </div>
        </div>
        <main>{children}</main>
      </div>
    </div>
  );
}
