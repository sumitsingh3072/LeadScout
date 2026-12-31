import type { CityLead } from "@/components/City3D";

export const heroLeads: CityLead[] = [
  { at: [1, 1], company: "Northwind Freight", fit: 92, reason: "Hiring 3 sales reps this week", side: "right" },
  { at: [-4, -2], company: "Lumen Route", fit: 88, reason: "Raised a seed round in November", side: "left" },
  { at: [4, -3], company: "Kestrel Cargo", fit: 86, reason: "Opening a warehouse in Chennai", side: "right" },
];

export const signupLeads: CityLead[] = [
  { at: [1, 1], company: "Northwind Freight", fit: 92, reason: "Hiring 3 sales reps", side: "right" },
  { at: [-2, -3], company: "Lumen Route", fit: 88, reason: "Seed round in November", side: "left" },
];

export type Lead = {
  id: string;
  company: string;
  site: string;
  meta: string;
  segment: "New startups" | "Growing" | "Established" | "Local";
  fit: number;
  why: string;
  signals: { text: string; source: string }[];
  subject: string;
  draft: string;
};

export const leads: Lead[] = [
  {
    id: "nw",
    company: "Northwind Freight",
    site: "northwindfreight.example",
    meta: "Logistics · Bengaluru · 40–60 people",
    segment: "Growing",
    fit: 92,
    why: "Hiring 3 sales reps this week",
    signals: [
      { text: "Hiring 3 sales development reps", source: "Careers page, 2 days ago" },
      { text: "Still takes bookings by email and spreadsheet", source: "Contact page" },
      { text: "Opening a new warehouse in Pune", source: "News, November" },
    ],
    subject: "Your three new SDRs and the Pune warehouse",
    draft:
      "Hi team, saw you’re hiring three SDRs while opening the Pune site. Most freight teams at that stage still quote from spreadsheets, which is where we help: one dispatch board your new reps can sell from on day one. Worth a 15-minute look?",
  },
  {
    id: "lr",
    company: "Lumen Route",
    site: "lumenroute.example",
    meta: "Fleet software · Pune · 11–50 people",
    segment: "New startups",
    fit: 88,
    why: "Raised a seed round in November",
    signals: [
      { text: "Announced a seed round", source: "Company blog, November" },
      { text: "First sales hire listed", source: "Careers page" },
      { text: "Founded in 2024", source: "Company data" },
    ],
    subject: "Congrats on the seed round",
    draft:
      "Hi Lumen team, congratulations on the round. Fleet startups we work with usually set up dispatch and quoting right after their first sales hire. Happy to show how two of them did it in a week.",
  },
  {
    id: "kc",
    company: "Kestrel Cargo",
    site: "kestrelcargo.example",
    meta: "Freight · Mumbai · 120–200 people",
    segment: "Established",
    fit: 86,
    why: "Opening a warehouse in Chennai",
    signals: [
      { text: "New Chennai warehouse opening in Q1", source: "Press release" },
      { text: "Uses HubSpot for sales", source: "Site scripts" },
      { text: "Hiring an operations manager", source: "Careers page" },
    ],
    subject: "Running Chennai and Mumbai from one board",
    draft:
      "Hi Kestrel team, a second warehouse usually means a second spreadsheet. We help freight teams run both sites from one dispatch board that syncs with HubSpot. Open to a short call next week?",
  },
  {
    id: "hs",
    company: "Halden Supply",
    site: "haldensupply.example",
    meta: "Distribution · Delhi · 60–90 people",
    segment: "Growing",
    fit: 81,
    why: "Uses HubSpot, no dispatch tool",
    signals: [
      { text: "No dispatch or routing tool found", source: "Site and job posts" },
      { text: "Uses HubSpot", source: "Site scripts" },
    ],
    subject: "Dispatch that plugs into your HubSpot",
    draft: "Hi Halden team, noticed you run sales on HubSpot but dispatch by hand. We connect the two so orders flow straight to drivers. Worth a look?",
  },
  {
    id: "pm",
    company: "Pinecrest Movers",
    site: "pinecrestmovers.example",
    meta: "Moving · Hyderabad · 11–50 people",
    segment: "Local",
    fit: 77,
    why: "4.8 stars, 312 reviews, no online booking",
    signals: [
      { text: "No online booking on site", source: "Website" },
      { text: "4.8 stars from 312 reviews", source: "Google Maps" },
    ],
    subject: "Online booking for Pinecrest",
    draft: "Hi Pinecrest team, your reviews are great but customers still have to call to book. We add online booking in a day. Interested?",
  },
];

export const segments = ["All", "New startups", "Growing", "Established", "Local"] as const;
export const segmentCounts: Record<(typeof segments)[number], number> = { All: 96, "New startups": 15, Growing: 28, Established: 35, Local: 18 };

export const activity = [
  { t: "08:14", text: "Drafted 28 emails. Waiting for your approval." },
  { t: "08:12", text: "Scored 28 strong fits and sorted them into 6 segments." },
  { t: "08:09", text: "Read 96 websites and kept 310 signals with links." },
  { t: "08:05", text: "Northwind Freight is hiring 3 sales reps." },
  { t: "08:03", text: "Found 104 companies and removed 8 already seen." },
  { t: "08:01", text: "Planned 6 searches across India and UAE." },
  { t: "08:00", text: "Run 12 started from your saved profile." },
];

export const exampleSearches = [
  "Dental clinics in Pune",
  "Seed-stage SaaS hiring sales reps",
  "D2C skincare brands on Shopify",
  "Freight forwarders in Dubai",
  "Architecture studios in Bengaluru",
  "Coffee roasters selling online",
  "Physiotherapy clinics in Mumbai",
  "HR software for 50–200 person teams",
];

export const faqs = [
  { q: "Does it ever send emails on its own?", a: "No. Every draft waits until you approve it. Each one carries an opt-out line, and daily send limits are on by default." },
  { q: "Where do the leads come from?", a: "The official Google Places API and OpenStreetMap for local businesses; web search and open company datasets for B2B. Nothing is scraped against a site’s terms, and LinkedIn is never scraped." },
  { q: "Do I need a CRM?", a: "No. LeadScout works on its own with a lead inbox, an Excel export and a daily email digest. Connect Google Sheets, Slack or n8n only if you want to. HubSpot and GoHighLevel are coming later." },
  { q: "B2C and D2C mode: does it find consumers?", a: "Never. It finds businesses that sell to consumers, such as retailers, distributors and online stores, so you can partner with them." },
  { q: "Can it find the right person to contact?", a: "Coming soon: names and roles from company team pages, and email lookup through your own Hunter or Apollo account." },
];
