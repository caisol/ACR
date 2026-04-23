# ◈ Autonomous Sales Machine

A governed, autonomous revenue engine that discovers leads, verifies them, scores them, executes outreach, tracks revenue, and optimizes itself.

**This is NOT a CRM. It is a profitable revenue generation system.**

---

## Architecture

```
┌─────────────────────────────────────────────────────────────┐
│  Next.js App (Web + API)          PostgreSQL + Prisma        │
│  ├── Dashboard UI                 Redis + BullMQ (8 queues)  │
│  ├── 25+ API routes               Python Playwright Workers  │
│  ├── RBAC (4 roles)               SendGrid Email Engine      │
│  └── BullMQ Processors            Self-Healing System        │
└─────────────────────────────────────────────────────────────┘
```

## Quickstart (5 minutes)

```bash
# 1. Clone and configure
git clone <repo>
cd autonomous-sales-machine
cp .env.template .env
# Edit .env — fill in DATABASE_URL, JWT_SECRET, SENDGRID_API_KEY, WORKER_SECRET

# 2. Install dependencies
npm install

# 3. Start infrastructure (PostgreSQL + Redis)
docker-compose -f infra/docker/docker-compose.yml up -d postgres redis

# 4. Run migrations + seed
make db-migrate
make db-seed

# 5. Start web app + queue processors
make dev

# 6. Open browser
open http://localhost:3000
# Login: admin@asm.local / ChangeMe123!
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | Next.js 14 + TypeScript + Recharts |
| Backend | Next.js API Routes + BullMQ Processors |
| Database | PostgreSQL 16 + Prisma ORM |
| Queue | Redis 7 + BullMQ (8 queues) |
| Scrapers | Python 3.12 + Playwright |
| Email | SendGrid (with webhook tracking) |
| Auth | JWT + RBAC (4 roles) |
| Infra | Docker Compose + Nginx |

## Core System Flow

```
AdminPolicy (dork + config)
       │
       ▼ cron / manual trigger
   discovery_jobs
       │
       ▼ per city/query
   worker_scrape_jobs ──► Python VPS Workers (Playwright)
                                    │
                         POST /api/worker/callback
                                    │
                               Lead created
                                    │
                       ┌───────────┴────────────┐
                       ▼                        ▼
               verification_jobs         (no contact data)
                       │                        │
                       ▼                 task_routing_jobs
               lead_scoring_jobs
                       │
               score ≥ minScore?
                YES ───┤
                       ▼
                 email_jobs ──► SendGrid
                                   │
                      POST /api/email/webhook
                                   │
                          EmailEvent updated
```

## Data Models

15 Prisma models: `User`, `Session`, `AdminPolicy`, `Lead`, `Run`, `Task`, `AgentProfile`, `AgentPerformanceDaily`, `AgentActionLog`, `WorkerJob`, `EmailEvent`, `EmailTemplate`, `SpendControl`, `ReportJob`, `SourceHealth`

## Key Non-Negotiable Rules (enforced in code)

- ✅ Every action logged (append-only `AgentActionLog`)
- ✅ Every worker result includes `workerId`, `retryCount`, `actionUrl`
- ✅ No silent failures — all errors persisted
- ✅ Agents are never deleted — only `DISABLED`
- ✅ No spend increase beyond active `SpendControl` limits
- ✅ Spend controls auto-trip and block new runs
- ✅ Source suppression on repeated failures
- ✅ Email template quarantine on poor performance
- ✅ Self-healing runs every 5 minutes

## Pages

| Page | Route |
|------|-------|
| Login | `/` |
| Dashboard | `/dashboard` |
| Leads | `/leads` |
| Runs | `/runs` |
| Agents | `/agents` |
| Policies | `/policies` |
| Reports | `/reports` |
| Spend Control | `/spend` |

## API Routes (25+)

See `DEPLOYMENT.md` for the full contract.

## Reports

Three types:
1. **Same-Day** — from 00:00 today to now, with hourly breakdown
2. **Hourly** — last 60 minutes
3. **Custom Range** — any start/end datetime, timezone-aware

All reports include: leads, emails, conversions, revenue, cost, ROI, retries, failures, by-agent, by-source, top leads.

## Deployment

See `DEPLOYMENT.md` for full production deployment guide including:
- Docker Compose setup
- SSL with Certbot
- VPS worker deployment with Supervisor
- SendGrid webhook configuration
- Spend control setup

## Development Commands

```bash
make install          # Install all deps
make dev              # Start local dev stack
make db-seed          # Seed admin + sample data
make db-studio        # Open Prisma Studio
make health           # Check API health
make workers-start    # Start Python workers
make docker-up        # Start production Docker stack
make logs-web         # Tail web app logs
```
