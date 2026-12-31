import { useState, type ReactNode } from "react";
import { Building2, Lock, MapPin, Plus, ShoppingBag, Store, X } from "lucide-react";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { businessTypes, industryOptions, signalOptions, sizeOptions } from "@/data/app";
import type { Profile } from "@/lib/store";
import { cn } from "@/lib/utils";

const typeIcon = { b2b: Building2, local: MapPin, stores: ShoppingBag, partners: Store };

export function Row({ title, help, children, htmlFor }: { title: string; help?: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="grid gap-4 border-t py-7 first:border-t-0 first:pt-0 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.6fr)] md:gap-10">
      <div>
        {htmlFor ? (
          <Label htmlFor={htmlFor} className="text-base font-semibold">{title}</Label>
        ) : (
          <h3 className="text-base font-semibold">{title}</h3>
        )}
        {help && <p className="mt-1 text-sm leading-relaxed text-soft">{help}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

const chip =
  "h-9 flex-none rounded-full border border-input bg-paper px-3.5 text-sm font-medium shadow-none data-[state=on]:border-ink data-[state=on]:bg-ink data-[state=on]:text-paper";

function TagInput({ id, values, onChange, placeholder }: { id: string; values: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const v = text.trim();
    if (v && !values.includes(v)) onChange([...values, v]);
    setText("");
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-input bg-paper p-2 focus-within:border-ink">
      {values.map((v) => (
        <span key={v} className="inline-flex h-8 items-center gap-1 rounded-full bg-concrete-2 pr-1 pl-3 text-sm font-medium">
          {v}
          <button type="button" className="grid size-6 place-items-center rounded-full hover:bg-concrete" aria-label={`Remove ${v}`} onClick={() => onChange(values.filter((x) => x !== v))}>
            <X className="size-3.5" />
          </button>
        </span>
      ))}
      <input
        id={id}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === ",") {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
        placeholder={placeholder}
        className="h-8 min-w-[140px] flex-1 bg-transparent px-1.5 text-base outline-none placeholder:text-soft"
      />
    </div>
  );
}

export function ProfileForm({ value, onChange }: { value: Profile; onChange: (p: Profile) => void }) {
  const set = <K extends keyof Profile>(k: K, v: Profile[K]) => onChange({ ...value, [k]: v });
  const [customIndustry, setCustomIndustry] = useState("");
  const industryList = Array.from(new Set([...industryOptions, ...value.industries]));

  return (
    <div>
      <Row title="What you sell" help="Drafted from your website. Fix it in your own words; the agent uses it to judge fit and write emails." htmlFor="pf-offer">
        <Textarea id="pf-offer" value={value.offer} onChange={(e) => set("offer", e.target.value)} className="min-h-24 text-base" />
      </Row>

      <Row title="Who you sell to" help="This decides where the agent looks for leads.">
        <RadioGroup value={value.businessType} onValueChange={(v) => set("businessType", v as Profile["businessType"])} className="grid gap-3 sm:grid-cols-2">
          {businessTypes.map((t) => {
            const Icon = typeIcon[t.id];
            const on = value.businessType === t.id;
            return (
              <Label
                key={t.id}
                htmlFor={`bt-${t.id}`}
                className={cn(
                  "flex cursor-pointer flex-col items-start gap-2 rounded-2xl border bg-paper p-4 transition-colors",
                  on ? "border-ink ring-1 ring-ink" : "border-input hover:border-soft",
                )}
              >
                <span className="flex w-full items-center justify-between">
                  <span className={cn("grid size-9 place-items-center rounded-xl", on ? "bg-yellow text-[#111]" : "bg-concrete-2")}>
                    <Icon className="size-[18px]" aria-hidden />
                  </span>
                  <RadioGroupItem id={`bt-${t.id}`} value={t.id} />
                </span>
                <span className="text-[15px] font-semibold">{t.label}</span>
                <span className="text-sm leading-snug font-normal text-soft">{t.note}</span>
              </Label>
            );
          })}
        </RadioGroup>
      </Row>

      <Row title="Industries" help="Pick the ones you serve, or add your own.">
        <ToggleGroup type="multiple" value={value.industries} onValueChange={(v) => set("industries", v)} spacing={2} className="flex w-full flex-wrap justify-start gap-2" aria-label="Industries">
          {industryList.map((i) => (
            <ToggleGroupItem key={i} value={i} className={chip}>{i}</ToggleGroupItem>
          ))}
        </ToggleGroup>
        <form
          className="mt-3 flex max-w-sm gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const v = customIndustry.trim();
            if (v && !value.industries.includes(v)) set("industries", [...value.industries, v]);
            setCustomIndustry("");
          }}
        >
          <label htmlFor="pf-ind" className="sr-only">Add an industry</label>
          <Input id="pf-ind" value={customIndustry} onChange={(e) => setCustomIndustry(e.target.value)} placeholder="Add an industry" className="h-10 text-base" />
          <button type="submit" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-md border px-3 text-sm font-medium hover:bg-concrete-2"><Plus className="size-4" />Add</button>
        </form>
      </Row>

      <Row title="Company size" help="Number of people at the companies you want.">
        <ToggleGroup type="multiple" value={value.sizes} onValueChange={(v) => set("sizes", v)} spacing={2} className="flex w-full flex-wrap justify-start gap-2" aria-label="Company size">
          {sizeOptions.map((s) => (
            <ToggleGroupItem key={s} value={s} className={chip}>{s}</ToggleGroupItem>
          ))}
        </ToggleGroup>
      </Row>

      <Row title="Regions" help="Countries, states or cities. Press Enter after each." htmlFor="pf-regions">
        <TagInput id="pf-regions" values={value.regions} onChange={(v) => set("regions", v)} placeholder="Add a region" />
      </Row>

      <Row title="Buying signals" help="Leads showing these rank higher and the first email mentions them.">
        <div className="grid gap-2 sm:grid-cols-2">
          {signalOptions.map((s) => {
            const on = value.signals.includes(s.id);
            return (
              <Label key={s.id} htmlFor={`sig-${s.id}`} className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border px-3.5 py-2.5 text-sm font-medium", on ? "border-ink bg-paper" : "border-input bg-paper")}>
                <Checkbox id={`sig-${s.id}`} checked={on} onCheckedChange={(c) => set("signals", c ? [...value.signals, s.id] : value.signals.filter((x) => x !== s.id))} />
                {s.label}
              </Label>
            );
          })}
        </div>
      </Row>

      <Row title="Leave out" help="Customers you already have, competitors, or anyone you never want to contact. One per line." htmlFor="pf-ex">
        <Textarea id="pf-ex" value={value.exclude} onChange={(e) => set("exclude", e.target.value)} placeholder={"existingcustomer.com\nA competitor name"} className="min-h-24 text-base" />
      </Row>

      <Row title="Decision-maker contacts" help="Names and roles of the right person at each lead.">
        <div className="flex items-start justify-between gap-4 rounded-2xl border border-dashed border-input p-4">
          <div className="flex gap-3">
            <Lock className="mt-0.5 size-4 shrink-0 text-soft" aria-hidden />
            <div>
              <div className="flex items-center gap-2 text-[15px] font-semibold">Find the right person <Badge className="bg-yellow text-[#111]">Coming soon</Badge></div>
              <p className="mt-1 text-sm text-soft">For now each lead comes with the company’s public contact route.</p>
            </div>
          </div>
          <Switch disabled aria-label="Find decision-makers, coming soon" />
        </div>
      </Row>
    </div>
  );
}
