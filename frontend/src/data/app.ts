// Sample data for the signed-in app screens. All companies are made up.
import { leads as demoLeads } from "@/data/marketing";

export const SEGMENTS = ["New startups", "Growing", "Established", "Enterprise & public", "Local", "Online stores"] as const;
export type Segment = (typeof SEGMENTS)[number];

export type AppLead = {
  id: string;
  company: string;
  site: string;
  industry: string;
  city: string;
  size: string;
  founded: number;
  segment: Segment;
  fit: number;
  why: string;
  signals: { text: string; source: string; when: string }[];
  facts: { k: string; v: string }[];
  subject: string;
  draft: string;
};

const extra: Omit<AppLead, "facts">[] = [
  {
    id: "cp",
    company: "Coastline Port Services",
    site: "coastlineport.example",
    industry: "Port operations",
    city: "Kochi",
    size: "1,000+ people",
    founded: 1998,
    segment: "Enterprise & public",
    fit: 84,
    why: "Open tender for a dispatch system",
    signals: [
      { text: "Published a tender for a truck dispatch system", source: "Tenders page", when: "5 days ago" },
      { text: "Expanding the container yard by 40%", source: "Annual report", when: "October" },
    ],
    subject: "Your dispatch tender, and a short demo",
    draft:
      "Hello, we saw the tender for a truck dispatch system and would like to take part. We run dispatch for yards of a similar size and can share a reference before the deadline. Who is the right person to send our questions to?",
  },
  {
    id: "kc2",
    company: "Kettle & Crate",
    site: "kettleandcrate.example",
    industry: "Kitchenware, online store",
    city: "Mumbai",
    size: "11–50 people",
    founded: 2021,
    segment: "Online stores",
    fit: 79,
    why: "Shipping 2,000+ orders a month, no carrier tool",
    signals: [
      { text: "About 2,000 orders a month from review count and catalogue size", source: "Store estimate", when: "This week" },
      { text: "Offers same-day delivery in 3 cities", source: "Shipping page", when: "Current" },
    ],
    subject: "Same-day delivery in three cities",
    draft:
      "Hi Kettle & Crate team, same-day delivery in three cities is hard to run from a spreadsheet. We help stores your size plan routes and book drivers from one screen. Would a 15-minute walkthrough help?",
  },
  {
    id: "vm",
    company: "Vega Medical Couriers",
    site: "vegacouriers.example",
    industry: "Medical courier",
    city: "Hyderabad",
    size: "51–200 people",
    founded: 2016,
    segment: "Established",
    fit: 83,
    why: "Two new hospital contracts announced",
    signals: [
      { text: "Announced contracts with two hospital groups", source: "News", when: "3 weeks ago" },
      { text: "Hiring 6 drivers and a dispatcher", source: "Careers page", when: "This week" },
    ],
    subject: "Six new drivers and a dispatcher",
    draft:
      "Hi Vega team, congratulations on the hospital contracts. With six drivers joining, many courier teams move dispatch off WhatsApp at this point. We can show you how others in medical logistics did it.",
  },
  {
    id: "tf",
    company: "Tarmac & Field",
    site: "tarmacfield.example",
    industry: "Farm produce haulage",
    city: "Nashik",
    size: "1–10 people",
    founded: 2025,
    segment: "New startups",
    fit: 76,
    why: "Launched this year, booking form on website",
    signals: [
      { text: "Website launched in March", source: "Domain and site", when: "2025" },
      { text: "Bookings taken through a web form", source: "Contact page", when: "Current" },
    ],
    subject: "Turning your booking form into a dispatch board",
    draft:
      "Hi, saw you take haulage bookings through a web form. We can turn those bookings into a dispatch board automatically, so nothing gets lost at harvest time. Free for teams under five trucks.",
  },
  {
    id: "sm",
    company: "Sunrise Movers",
    site: "sunrisemovers.example",
    industry: "Home and office moving",
    city: "Chennai",
    size: "11–50 people",
    founded: 2012,
    segment: "Local",
    fit: 72,
    why: "4.6 stars, many reviews mention late quotes",
    signals: [
      { text: "4.6 stars from 540 reviews", source: "Google Places", when: "Current" },
      { text: "12 recent reviews mention waiting for a quote", source: "Google Places", when: "Last 60 days" },
    ],
    subject: "Faster quotes for Sunrise Movers",
    draft:
      "Hi Sunrise team, your reviews are excellent, and a few mention waiting for quotes. We help movers send a quote within the hour from one screen. Happy to show you how.",
  },
];

const fromDemo: Omit<AppLead, "facts">[] = demoLeads.map((l) => {
  const [industry, city, size] = l.meta.split(" · ");
  return {
    id: l.id,
    company: l.company,
    site: l.site,
    industry,
    city,
    size,
    founded: l.id === "lr" ? 2024 : l.id === "nw" ? 2015 : 2009,
    segment: l.segment,
    fit: l.fit,
    why: l.why,
    signals: l.signals.map((s) => {
      const [source, when] = s.source.split(", ");
      return { text: s.text, source, when: when ?? "Current" };
    }),
    subject: l.subject,
    draft: l.draft,
  };
});

export const appLeads: AppLead[] = [...fromDemo, ...extra]
  .map((l) => ({
    ...l,
    facts: [
      { k: "Industry", v: l.industry },
      { k: "Location", v: l.city },
      { k: "Size", v: l.size },
      { k: "Founded", v: String(l.founded) },
    ],
  }))
  .sort((a, b) => b.fit - a.fit);

/** Totals for the whole run; the list above is a sample of it. */
export const segmentTotals: Record<Segment | "All", number> = {
  All: 96,
  "New startups": 15,
  Growing: 28,
  Established: 24,
  "Enterprise & public": 4,
  Local: 11,
  "Online stores": 14,
};

export type Run = { id: number; started: string; trigger: "Manual" | "Schedule"; minutes: number; scanned: number; strong: number };

export const runs: Run[] = [
  { id: 12, started: "Today, 08:00", trigger: "Manual", minutes: 9, scanned: 96, strong: 28 },
  { id: 11, started: "18 Dec, 09:12", trigger: "Manual", minutes: 8, scanned: 88, strong: 22 },
  { id: 10, started: "15 Dec, 08:00", trigger: "Schedule", minutes: 9, scanned: 100, strong: 26 },
  { id: 9, started: "11 Dec, 16:40", trigger: "Manual", minutes: 6, scanned: 64, strong: 15 },
  { id: 8, started: "8 Dec, 10:05", trigger: "Manual", minutes: 7, scanned: 80, strong: 18 },
  { id: 7, started: "4 Dec, 11:30", trigger: "Manual", minutes: 5, scanned: 50, strong: 11 },
];

export const runSteps = [
  { label: "Planning searches", detail: "Up to 6 searches across your regions" },
  { label: "Finding businesses", detail: "Web search, Google Places, OpenStreetMap" },
  { label: "Reading their websites", detail: "Careers, pricing, contact and news pages" },
  { label: "Scoring fit", detail: "Against your ideal customer" },
  { label: "Drafting first emails", detail: "One per strong fit, waiting for your approval" },
];

export type Integration = { id: string; name: string; mono: string; what: string; setup: "url" | "sheet" };

export const integrations: Integration[] = [
  { id: "sheets", name: "Google Sheets", mono: "Gs", what: "Append every strong fit to a sheet after each run.", setup: "sheet" },
  { id: "slack", name: "Slack", mono: "Sl", what: "Post a run summary to a channel when a run finishes.", setup: "url" },
  { id: "n8n", name: "n8n", mono: "n8", what: "Send each approved lead to your own webhook as JSON.", setup: "url" },
];

/** CRM pushes come in a later version. */
export const laterIntegrations = [
  { id: "hubspot", name: "HubSpot", mono: "Hs", what: "Create a company and contact for each lead you approve." },
  { id: "ghl", name: "GoHighLevel", mono: "GH", what: "Add approved leads to a pipeline stage you choose." },
];

export const businessTypes = [
  { id: "b2b", label: "B2B companies", note: "SaaS, agencies, services. Found through web search and company data." },
  { id: "local", label: "Local businesses", note: "Clinics, studios, shops. Found on Google Places and OpenStreetMap." },
  { id: "stores", label: "Online stores", note: "Shopify and other stores, by category and size." },
  { id: "partners", label: "B2C and D2C partners", note: "Retailers and distributors that sell to consumers. Never private people." },
] as const;

export const industryOptions = ["Logistics", "Freight", "Distribution", "Courier", "Warehousing", "Moving", "Cold chain", "Port operations"];
export const sizeOptions = ["1–10", "11–50", "51–200", "201–1,000", "1,000+"];
export const signalOptions = [
  { id: "hiring", label: "Hiring sales or ops roles" },
  { id: "funded", label: "Raised money recently" },
  { id: "sites", label: "Opening new locations" },
  { id: "manual", label: "Still works from email or spreadsheets" },
  { id: "competitor", label: "Uses a competing tool" },
  { id: "reviews", label: "Reviews mention slow service" },
];
