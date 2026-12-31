# LeadScout

An AI agent that finds businesses matching your ideal customer, explains why each one fits right now, and drafts a first email for you to approve. Nothing is sent until you approve it.

![Lead inbox](frontend/docs/screenshots/app-inbox.png)

| Part | Made with |
| --- | --- |
| Site | React 19, Vite, Tailwind CSS 4, on Vercel |
| API and worker | Python, FastAPI, on AWS Lambda |
| Jobs and schedules | Amazon SQS, EventBridge Scheduler |
| Data and sign-in | PostgreSQL and Neon Auth, on Neon |
| Research, scoring and drafts | Gemini |

- [backend/](backend/README.md): the API, the jobs, and how a run works
- [frontend/](frontend/README.md): the site, with a demo mode that needs no backend
- [docs/setup.md](docs/setup.md): putting it online
