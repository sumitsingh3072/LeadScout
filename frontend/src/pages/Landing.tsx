import { ArrowRight, Ban, Globe, Hand, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { BorderBeam } from "@/components/ui/border-beam";
import { Marquee } from "@/components/ui/marquee";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import SplitText from "@/components/effects/SplitText";
import { City3D } from "@/components/City3D";
import { InboxDemo } from "@/components/landing/InboxDemo";
import { SourcesBeam } from "@/components/landing/SourcesBeam";
import { Logo } from "@/components/Logo";
import { ThemeToggle } from "@/components/ThemeToggle";
import { exampleSearches, faqs, heroLeads } from "@/data/marketing";

function SiteInput({ id, cta, dark }: { id: string; cta: string; dark?: boolean }) {
  return (
    <form
      className="relative flex w-full max-w-xl items-center gap-2 rounded-2xl bg-white p-2 shadow-[0_18px_40px_-24px_rgba(0,0,0,0.45)] ring-1 ring-black/10"
      onSubmit={(e) => {
        e.preventDefault();
        location.hash = "#signup";
      }}
    >
      <label htmlFor={id} className="sr-only">Your company website</label>
      <Globe className="ml-2 size-5 shrink-0 text-soft" aria-hidden />
      <Input id={id} type="text" inputMode="url" placeholder="yourcompany.com" className="h-12 border-0 bg-transparent px-1 text-base shadow-none focus-visible:ring-0 dark:bg-transparent" />
      <Button type="submit" size="lg" className={dark ? "h-12 rounded-xl px-5 text-[15px]" : "h-12 rounded-xl bg-yellow px-5 text-[15px] text-[#111] hover:bg-yellow/85"}>
        {cta}
        <ArrowRight className="size-4" />
      </Button>
      {!dark && <BorderBeam size={90} duration={7} colorFrom="#ffe600" colorTo="#111111" borderWidth={2} />}
    </form>
  );
}

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-black/5 bg-paper/80 backdrop-blur-md">
      <nav aria-label="Main" className="mx-auto flex h-16 max-w-[1240px] items-center gap-8 px-5 sm:px-8">
        <a href="#home" aria-label="LeadScout home"><Logo /></a>
        <div className="hidden flex-1 gap-7 text-[15px] text-soft md:flex">
          <a className="hover:text-ink" href="#product">Product</a>
          <a className="hover:text-ink" href="#sources">Lead sources</a>
          <a className="hover:text-ink" href="#faq">FAQ</a>
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <ThemeToggle />
          <Button variant="ghost" className="hidden sm:inline-flex" asChild><a href="#inbox">Log in</a></Button>
          <Button asChild><a href="#signup">Get started</a></Button>
        </div>
      </nav>
    </header>
  );
}

export function Landing() {
  return (
    <div className="bg-paper">
      <Nav />

      <section className="relative overflow-hidden bg-concrete-2 dark:bg-[var(--sky)]">
        <div className="mx-auto grid max-w-[1240px] items-center gap-6 px-5 pt-12 pb-6 sm:px-8 lg:min-h-[calc(100svh-64px)] lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:py-0">
          <div className="relative z-10 lg:py-16">
              <p className="inline-flex items-center gap-2 rounded-full bg-white px-3 py-1.5 text-sm font-medium shadow-sm ring-1 ring-black/5">
                <span className="size-2 rounded-full bg-yellow ring-2 ring-ink/80" aria-hidden />
                Lead research agent for agencies, SaaS and local services
              </p>
            <SplitText
              tag="h1"
              text="Find the businesses ready to buy, and see why."
              trigger="load"
              splitType="words"
              delay={45}
              duration={0.9}
              textAlign="left"
              className="mt-6 text-[44px] leading-[1.02] font-semibold tracking-[-0.035em] sm:text-[60px] xl:text-[68px]"
            />
              <p className="mt-6 max-w-[470px] text-lg leading-relaxed text-soft">
                Paste your website. LeadScout works out who you sell to, finds matching businesses on maps and the web, reads their sites for buying signals and drafts a first email. Nothing is sent until you approve it.
              </p>
              <div className="mt-8"><SiteInput id="hero-site" cta="Start scouting" /></div>
              <p className="mt-4 text-sm text-soft">Free first run. No card. Works without a CRM.</p>
          </div>

          <div className="relative -mx-5 h-[440px] sm:-mx-8 sm:h-[560px] lg:mx-0 lg:-ml-[12%] lg:[mask-image:linear-gradient(to_right,transparent,black_16%)] lg:mr-[calc((1240px-100vw)/2)] lg:h-[calc(100svh-64px)] lg:max-h-[860px]">
            <City3D leads={heroLeads} className="absolute inset-0" />
            <p className="pointer-events-none absolute right-5 bottom-4 text-xs text-soft">Sample run · drag to rotate</p>
          </div>
        </div>
      </section>

      <div className="border-y border-black/10 bg-yellow py-4">
        <Marquee pauseOnHover className="[--duration:42s] [--gap:2.5rem]" aria-label="Example searches">
          {exampleSearches.map((s) => (
            <span key={s} className="flex items-center gap-3 text-lg font-medium whitespace-nowrap">
              <span className="size-1.5 rounded-full bg-[#111]" aria-hidden />
              {s}
            </span>
          ))}
        </Marquee>
      </div>

      <section id="product" className="px-5 py-20 sm:px-8 lg:py-28">
        <div className="mx-auto max-w-[1240px]">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h2 className="max-w-2xl text-4xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[52px]">Every lead arrives with the reason it’s on your list.</h2>
            <p className="max-w-sm text-[17px] text-soft">Sorted into segments, scored for fit, with a first email that cites the signal. Click around, it works.</p>
          </div>
          <div className="mt-12"><InboxDemo /></div>
          <p className="mt-3 text-sm text-soft">Sample data. Company names are made up.</p>
        </div>
      </section>

      <section id="sources" className="bg-concrete-2 px-5 py-20 sm:px-8 lg:py-28">
        <div className="mx-auto max-w-[1240px]">
          <h2 className="max-w-3xl text-4xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[52px]">Tell it what you sell to. It changes where it looks.</h2>
          <div className="mt-10"><SourcesBeam /></div>
        </div>
      </section>

      <section className="bg-night px-5 py-20 text-[#f4f4f0] sm:px-8 lg:py-28">
        <div className="mx-auto grid max-w-[1240px] gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <h2 className="text-4xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[52px]">Built so you never have to apologise for it.</h2>
          <ul className="grid gap-px overflow-hidden rounded-2xl bg-[#fff]/10 sm:grid-cols-3">
            {[
              { icon: Hand, title: "Your yes, every time", text: "No email leaves without your approval. Opt-out lines and daily limits are on by default." },
              { icon: ShieldCheck, title: "Official sources", text: "Google Places API, OpenStreetMap, open company data and public websites. Never LinkedIn scraping." },
              { icon: Ban, title: "No consumer lists", text: "B2C and D2C mode finds stores and distributors, not private people." },
            ].map(({ icon: Icon, title, text }) => (
              <li key={title} className="bg-night p-6">
                <Icon className="size-6 text-yellow" aria-hidden />
                <h3 className="mt-8 text-xl font-semibold">{title}</h3>
                <p className="mt-2 text-[15px] leading-relaxed text-[#f4f4f0]/65">{text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section id="faq" className="px-5 py-20 sm:px-8 lg:py-28">
        <div className="mx-auto grid max-w-[1240px] gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <h2 className="text-4xl leading-[1.05] font-semibold tracking-[-0.03em] sm:text-[52px]">Questions people ask first</h2>
          <Accordion type="single" collapsible defaultValue="q0" className="border-t border-ink">
            {faqs.map((f, i) => (
              <AccordionItem key={f.q} value={`q${i}`} className="border-black/10">
                <AccordionTrigger className="py-5 text-lg font-semibold hover:no-underline">{f.q}</AccordionTrigger>
                <AccordionContent className="pb-5 text-base leading-relaxed text-soft">{f.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      <section className="bg-yellow px-5 py-20 sm:px-8 lg:py-24">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-end justify-between gap-10">
          <div>
            <h2 className="max-w-2xl text-5xl leading-[1] font-semibold tracking-[-0.04em] sm:text-[72px]">Start with one website.</h2>
            <p className="mt-4 text-lg">Your profile is ready in about two minutes. The first run is on us.</p>
          </div>
          <SiteInput id="cta-site" cta="Build my profile" dark />
        </div>
      </section>

      <footer className="bg-paper px-5 py-10 sm:px-8">
        <div className="mx-auto flex max-w-[1240px] flex-wrap items-center justify-between gap-6 text-sm text-soft">
          <Logo className="text-ink" />
          <div className="flex flex-wrap gap-6">
            <a href="#product" className="hover:text-ink">Product</a>
            <a href="#sources" className="hover:text-ink">Lead sources</a>
            <a href="#faq" className="hover:text-ink">FAQ</a>
            <a href="./privacy.html" className="hover:text-ink">Privacy</a>
            <a href="./terms.html" className="hover:text-ink">Terms</a>
          </div>
          <span>© 2026 LeadScout</span>
        </div>
      </footer>
    </div>
  );
}
