import { forwardRef, useRef, useState } from "react";
import { Building2, FileSpreadsheet, Globe, Inbox, Mail, Map, MapPin, Search, ShoppingBag, Webhook } from "lucide-react";
import { AnimatedBeam } from "@/components/ui/animated-beam";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Logo } from "@/components/Logo";
import { cn } from "@/lib/utils";
import { useIsDark } from "@/lib/theme";

type Market = "b2b" | "local" | "stores" | "partners";

const markets: { id: Market; label: string; note: string }[] = [
  { id: "b2b", label: "B2B companies", note: "Finds companies through web search and open company data, then reads their sites for hiring, funding and tools." },
  { id: "local", label: "Local businesses", note: "Pulls clinics, studios and shops from the official Google Places API and OpenStreetMap, with ratings and opening hours." },
  { id: "stores", label: "Online stores", note: "Finds stores by category and platform, then checks their catalogue, size and what they sell." },
  { id: "partners", label: "B2C and D2C partners", note: "Finds retailers and distributors that sell to consumers. Never private individuals." },
];

const sources = [
  { id: "maps", label: "Google Places", icon: MapPin, on: ["local"] },
  { id: "osm", label: "OpenStreetMap", icon: Map, on: ["local"] },
  { id: "web", label: "Web search", icon: Search, on: ["b2b", "stores", "partners"] },
  { id: "data", label: "Company data", icon: Building2, on: ["b2b", "partners"] },
  { id: "shops", label: "Store catalogues", icon: ShoppingBag, on: ["stores", "partners"] },
  { id: "sites", label: "Their websites", icon: Globe, on: ["b2b", "local", "stores", "partners"] },
];

const outputs = [
  { id: "inbox", label: "Lead inbox", icon: Inbox, built: true },
  { id: "xlsx", label: "Excel export", icon: FileSpreadsheet, built: true },
  { id: "mail", label: "Daily digest", icon: Mail, built: true },
  { id: "crm", label: "Sheets, Slack, n8n", icon: Webhook, built: false },
];

const Node = forwardRef<HTMLDivElement, { label: string; icon: React.ElementType; dim?: boolean; tone?: "plain" | "dashed" }>(
  ({ label, icon: Icon, dim, tone = "plain" }, ref) => (
    <div
      ref={ref}
      className={cn(
        "relative z-10 flex items-center gap-2 rounded-xl bg-white px-2.5 py-2 text-[13px] leading-tight font-medium sm:gap-2.5 sm:px-3.5 sm:py-2.5 sm:text-sm shadow-sm ring-1 ring-black/10 transition-opacity duration-300",
        tone === "dashed" && "bg-concrete-2 shadow-none ring-0 outline-1 outline-dashed outline-black/30",
        dim && "opacity-35",
      )}
    >
      <Icon className="hidden size-4 shrink-0 sm:block" aria-hidden />
      <span className="sm:truncate">{label}</span>
    </div>
  ),
);

export function SourcesBeam() {
  const [market, setMarket] = useState<Market>("b2b");
  const container = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLDivElement>(null);
  const srcRefs = sources.map(() => useRef<HTMLDivElement>(null)); // fixed-length list, stable order
  const outRefs = outputs.map(() => useRef<HTMLDivElement>(null));
  const dark = useIsDark();
  const line = dark ? "#f2f2ee" : "#111";
  const current = markets.find((m) => m.id === market)!;

  return (
    <div>
      <ToggleGroup
        type="single"
        value={market}
        onValueChange={(v) => v && setMarket(v as Market)}
        aria-label="Business type"
        className="flex w-full flex-wrap justify-start gap-1 rounded-2xl bg-white/70 p-1.5 ring-1 ring-black/10 sm:w-auto"
      >
        {markets.map((m) => (
          <ToggleGroupItem key={m.id} value={m.id} className="h-11 flex-none rounded-xl px-4 text-[15px] data-[state=on]:bg-ink data-[state=on]:text-white">
            {m.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <p className="mt-4 max-w-xl text-[17px] text-soft" aria-live="polite">{current.note}</p>

      <div ref={container} className="relative mt-10 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 sm:gap-16">
        <div className="flex flex-col gap-3">
          {sources.map((s, i) => (
            <Node key={s.id} ref={srcRefs[i]} label={s.label} icon={s.icon} dim={!s.on.includes(market)} />
          ))}
        </div>
        <div ref={hub} className="relative z-10 grid size-16 place-items-center rounded-2xl sm:rounded-3xl bg-yellow shadow-[0_20px_40px_-20px_rgba(0,0,0,0.45)] ring-1 ring-black/10 sm:size-32">
          <Logo mark tone="dark" className="size-8 sm:size-12" />
          <span className="sr-only">LeadScout</span>
        </div>
        <div className="flex flex-col gap-3">
          {outputs.map((o, i) => (
            <Node key={o.id} ref={outRefs[i]} label={o.label} icon={o.icon} tone={o.built ? "plain" : "dashed"} />
          ))}
        </div>

        {sources.map((s, i) =>
          s.on.includes(market) ? (
            <AnimatedBeam key={s.id + market} containerRef={container} fromRef={srcRefs[i]} toRef={hub} curvature={0} pathColor={line} pathOpacity={0.14} gradientStartColor={dark ? "#ffe600" : "#111"} gradientStopColor={line} duration={3.2} delay={i * 0.35} />
          ) : null,
        )}
        {outputs.map((o, i) => (
          <AnimatedBeam key={o.id} containerRef={container} fromRef={hub} toRef={outRefs[i]} curvature={0} pathColor={line} pathOpacity={0.14} gradientStartColor={dark ? "#ffe600" : "#b8a800"} gradientStopColor={line} duration={3.2} delay={1.2 + i * 0.3} />
        ))}
      </div>
      <div className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm text-soft">
        <span className="flex items-center gap-2"><span className="h-4 w-6 rounded-md bg-white ring-1 ring-black/10" aria-hidden />Built in, no accounts needed</span>
        <span className="flex items-center gap-2"><span className="h-4 w-6 rounded-md outline-1 outline-dashed outline-black/30" aria-hidden />Optional connections</span>
      </div>
    </div>
  );
}
