# Autonomous Sales Machine — Deployment Guide

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────────┐
│                     PRODUCTION TOPOLOGY                         │
├─────────────────────────────────────────────────────────────────┤
│                                                                 │
│  ┌──────────────┐     ┌──────────────┐     ┌────────────────┐  │
│  │   Nginx      │────▶│  Next.js App │────▶│  PostgreSQL    │  │
│  │   (443/80)   │     │  (port 3000) │     │  (port 5432)   │  │
│  └──────────────┘     └──────┬───────┘     └────────────────┘  │
│                              │                                  │
│                              ▼                                  │
│                       ┌──────────────┐     ┌────────────────┐  │
│                       │  BullMQ      │────▶│  Redis         │  │
│                       │  Processors  │     │  (port 6379)   │  │
│                       └──────┬───────┘     └────────────────┘  │
│                              │                                  │
│               ┌──────────────┴──────────────┐                  │
│               │         VPS Workers          │                  │
│               │  (Playwright / Python)       │                  │
│               │  POST results → /api/worker/ │                  │
│               │  callback                    │                  │
│               └─────────────────────────────┘                  │
└─────────────────────────────────────────────────────────────────┘
```

---

## Prerequisites

- Ubuntu 22.04+ VPS (min 4GB RAM for Playwright workers)
- Node.js 20+
- Python 3.12+
- Docker + Docker Compose v2
- Domain with DNS pointed to server IP
- SendGrid account (or Postmark)
- PostgreSQL 16 (managed or self-hosted)

---

## Step 1: Clone & Configure

```bash
git clone https://github.com/your-org/autonomous-sales-machine.git
cd autonomous-sales-machine
cp .env.template .env
```

Edit `.env` with ALL required values:
```bash
nano .env
# Required: DATABASE_URL, REDIS_PASSWORD, JWT_SECRET, JWT_REFRESH_SECRET,
#           SENDGRID_API_KEY, FROM_EMAIL, WORKER_SECRET
```

---

## Step 2: Database Setup

```bash
# Start PostgreSQL
docker-compose -f infra/docker/docker-compose.yml up -d postgres

# Wait for health check
docker-compose -f infra/docker/docker-compose.yml ps

# Run migrations
cd packages/db
npx prisma migrate deploy

# Seed initial admin user
npx ts-node scripts/seed-admin.ts
```

---

## Step 3: Build & Deploy Web App

```bash
# Build all packages
npm ci
npm run build

# Start with Docker Compose (production)
docker-compose -f infra/docker/docker-compose.yml --profile prod up -d

# Verify health
curl https://yourdomain.com/api/health
```

---

## Step 4: Deploy Python Workers on VPS

```bash
# SSH into worker VPS
ssh worker@worker.yourdomain.com

# Install dependencies
cd /opt/asm-workers
pip install -r requirements.txt
playwright install chromium
playwright install-deps chromium

# Configure environment
cat > .env << EOF
WORKER_ID=worker-001
API_BASE_URL=https://yourdomain.com
REDIS_URL=redis://:REDIS_PASSWORD@redis.yourdomain.com:6379
WORKER_SECRET=your_worker_secret_here
WORKER_CONCURRENCY=3
LOG_LEVEL=INFO
VPS_JOB_BASE_URL=https://worker.yourdomain.com/jobs
EOF

# Run as systemd service
sudo cat > /etc/systemd/system/asm-worker.service << EOF
[Unit]
Description=ASM Playwright Worker
After=network.target

[Service]
Type=simple
User=worker
WorkingDirectory=/opt/asm-workers
EnvironmentFile=/opt/asm-workers/.env
ExecStart=/usr/bin/python3 main.py
Restart=always
RestartSec=10

[Install]
WantedBy=multi-user.target
EOF

sudo systemctl enable asm-worker
sudo systemctl start asm-worker
sudo systemctl status asm-worker
```

---

## Step 5: SSL Certificate

```bash
# Using Certbot
docker run --rm -v certbot_data:/etc/letsencrypt -v certbot_www:/var/www/certbot \
  certbot/certbot certonly --webroot \
  -w /var/www/certbot \
  -d yourdomain.com \
  --email admin@yourdomain.com \
  --agree-tos --no-eff-email

# Restart nginx
docker-compose -f infra/docker/docker-compose.yml restart nginx
```

---

## Step 6: Configure SendGrid Webhook

1. Go to SendGrid → Settings → Mail Settings → Event Webhook
2. Set HTTP POST URL: `https://yourdomain.com/api/email/webhook`
3. Enable: `delivered`, `open`, `click`, `bounce`
4. Copy signing key → set `SENDGRID_WEBHOOK_SECRET` in `.env`

---

## Step 7: Seed First Policy

```bash
# Create an admin policy via API
curl -X POST https://yourdomain.com/api/policies \
  -H "Authorization: Bearer YOUR_JWT" \
  -H "Content-Type: application/json" \
  -d '{
    "name": "Texas Restaurants",
    "vertical": "restaurants",
    "source": "google_maps",
    "dorkTemplate": "{vertical} near {city} Texas",
    "maxLeadsPerRun": 50,
    "dailySpendCap": 100,
    "stopLossAmount": 500,
    "minScoreToEmail": 65,
    "cronSchedule": "0 9 * * 1-5"
  }'
```

---

## Step 8: Trigger First Run

```bash
# Manual trigger
curl -X POST https://yourdomain.com/api/runs \
  -H "Authorization: Bearer YOUR_JWT" \
  -H "Content-Type: application/json" \
  -d '{"policyId": "POLICY_ID_FROM_STEP_7"}'

# Monitor
curl https://yourdomain.com/api/health
```

---

## Monitoring & Ops

### View Logs
```bash
docker-compose -f infra/docker/docker-compose.yml logs -f web
docker-compose -f infra/docker/docker-compose.yml logs -f queue-processor
```

### Database access
```bash
docker exec -it asm-postgres psql -U asm_user -d asm_db
```

### Redis CLI
```bash
docker exec -it asm-redis redis-cli -a YOUR_REDIS_PASSWORD
> KEYS *
> LLEN bull:worker_scrape_jobs:wait
```

### Check queue stats
```bash
curl https://yourdomain.com/api/health | jq '.queues'
```

### Manual report generation
```bash
curl -X POST https://yourdomain.com/api/reports \
  -H "Authorization: Bearer YOUR_JWT" \
  -H "Content-Type: application/json" \
  -d '{"type": "same_day", "timezone": "America/Chicago"}'
```

---

## Security Checklist

- [ ] All secrets rotated from `.env.template` defaults
- [ ] `WORKER_SECRET` is 32+ random chars — never expose publicly
- [ ] JWT secrets are 64+ chars, different for access and refresh
- [ ] PostgreSQL not exposed on public IP (internal only)
- [ ] Redis has password, `bind 127.0.0.1` or VPN-only
- [ ] Nginx rate-limits `/api/worker/callback` to worker IPs only
- [ ] SendGrid webhook signature verification enabled
- [ ] RBAC: first admin user created via seed script, not API

---

## Queue Names Reference

| Queue | Purpose |
|-------|---------|
| `discovery_jobs` | Policy → generate scrape targets |
| `worker_scrape_jobs` | Dispatch to Python VPS workers |
| `verification_jobs` | Verify email/phone/web presence |
| `lead_scoring_jobs` | 5-dimension lead scoring |
| `email_jobs` | Triggered outreach |
| `task_routing_jobs` | Create + assign tasks |
| `report_jobs` | Async report generation |
| `self_healing_jobs` | Retry, suppress, quarantine |

---

## API Contract Summary

| Method | Route | Auth | Description |
|--------|-------|------|-------------|
| POST | `/api/auth/login` | None | Get JWT token |
| GET | `/api/leads` | VIEWER+ | List leads |
| GET | `/api/leads/:id` | VIEWER+ | Lead detail + history |
| PATCH | `/api/leads/:id` | OPERATOR+ | Update lead |
| GET | `/api/runs` | VIEWER+ | List runs |
| POST | `/api/runs` | OPERATOR+ | Trigger run |
| GET | `/api/agents` | VIEWER+ | List agents |
| POST | `/api/agents` | ADMIN | Create agent |
| POST | `/api/agents/:id/lifecycle` | ADMIN | Change lifecycle |
| GET | `/api/policies` | VIEWER+ | List policies |
| POST | `/api/policies` | ADMIN | Create policy |
| POST | `/api/reports` | ANALYST+ | Request report |
| GET | `/api/reports/:id` | VIEWER+ | Get report result |
| POST | `/api/worker/callback` | Worker Secret | Receive scrape results |
| POST | `/api/email/webhook` | SendGrid Sig | Receive email events |
| GET | `/api/health` | None | System health |
