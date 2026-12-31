# LeadScout — frontend

Web app for **LeadScout**, an AI agent that finds businesses matching your ideal customer, explains why each one fits right now, and drafts a first email for you to approve.

This package is the full clickable UI: marketing site, sign-up, onboarding and the in-app screens. Without sign-in settings it runs on sample data stored in the browser.

![Landing page](docs/screenshots/landing-hero.jpg)

## Stack

- React 19 + TypeScript, built with Vite
- Tailwind CSS v4
- shadcn/ui (Radix) components, plus Magic UI and React Bits pieces
- three.js via React Three Fiber and drei for the 3D city
- motion and GSAP for animation, lucide-react for icons, sonner for toasts

## Getting started

Requires Node 20 or newer.

```bash
npm install
npm run dev        # http://localhost:5174
```

| Script              | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Start the dev server on port 5174     |
| `npm run build`     | Type-check and build to `dist/`       |
| `npm run preview`   | Serve the production build            |
| `npm run typecheck` | Type-check only                       |

## Screens

Routing is hash based, so the build works from any static host.

| Route            | Screen                                                        |
| ---------------- | ------------------------------------------------------------- |
| `#home`          | Landing page                                                  |
| `#signup`        | Sign up                                                       |
| `#profile-setup` | Onboarding: confirm the customer profile read from your site  |
| `#first-run`     | Onboarding: start and watch the first run                     |
| `#inbox`         | Lead inbox: fit scores, reasons, draft emails, approve / skip |
| `#runs`          | Run history, schedule and API spend                           |
| `#customer`      | Edit the ideal customer profile                               |
| `#connections`   | Email digest and optional integrations                        |
| `#account`       | Details, sending limits, budget, theme, delete workspace      |

Light mode is the default; the theme toggle (or Account → Appearance) switches to dark and remembers the choice. Adding `?theme=dark` to the URL forces dark mode, which is handy for screenshots.

## Project structure

```
src/
  main.tsx              entry point
  App.tsx               hash router and app-wide providers
  index.css             Tailwind setup, theme tokens (light + dark)
  pages/
    Landing.tsx, SignUp.tsx
    onboarding/         ProfileSetup, FirstRun
    app/                InboxPage, RunsPage, CustomerPage, ConnectionsPage, AccountPage
  components/
    layout/             AppShell (sidebar), OnboardingFrame
    landing/            landing-only sections (inbox demo, sources diagram)
    effects/            text animation components (React Bits)
    ui/                 shadcn/ui and Magic UI primitives
    City3D.tsx, FitRing.tsx, Logo.tsx, ProfileForm.tsx, ThemeToggle.tsx
  data/
    marketing.ts        sample content for the landing and sign-up pages
    app.ts              sample leads, runs, segments and integrations
  lib/
    store.tsx           demo state (React context, saved to localStorage)
    auth.ts             sign-in with Neon Auth (email code, Google)
    api.ts              typed client for the backend's /api/v1
    theme.ts            light / dark handling
    utils.ts            cn() class helper
api/neon.ts             passes /api/auth on to Neon Auth, so its cookies belong to this site
vercel.ts               Vercel settings: where /api goes
docs/screenshots/       screenshots of each screen
```

New shadcn components can be added with `npx shadcn@latest add <name>`; settings are in `components.json`.

## Demo mode and live mode

With no environment variables set, the app runs in **demo mode**: all companies, leads, runs and numbers are made up, and changes (approvals, profile edits, connections) are saved in `localStorage` under `leadscout-demo-state-v2`. **Account → Deactivate workspace** clears them.

Fill in `.env` (a copy of `.env.example`) for **live mode**:

| Variable | What it is |
| --- | --- |
| `NEON_AUTH_BASE_URL` | Neon's Auth URL, the same as in `backend/.env`. Without it the build is the demo |
| `NEON_AUTH_COOKIE_SECRET` | Any random string of 32 characters or more. Signs the session cookie |
| `API_URL` | Vercel only: the API address the backend deploy prints. Locally Vite sends `/api/v1` to `localhost:8000` |
| `VITE_CONTACT_EMAIL` | Shown on the privacy and terms pages. Needed online |
| `VITE_SHEETS_SHARE_EMAIL` | The backend's Google service account address, shown on the Sheets card |

In live mode sign-in goes through Neon Auth (a code by email, or Google) and every screen reads and writes through the API (`src/lib/api.ts`). `src/lib/store.tsx` loads the workspace, and `src/lib/leads.ts` serves the inbox and runs, with one code path for demo and live data. The backend lives in `../backend`; if it runs on a port other than 8000, start Vite with `API_PROXY=http://localhost:<port>`.
