# Makefile — Autonomous Sales Machine
# Usage: make <target>

.PHONY: install dev build db-migrate db-seed docker-up docker-down \
        workers-start zip clean help

## Install all dependencies
install:
	npm install
	cd apps/workers && pip install -r requirements.txt --break-system-packages
	cd apps/workers && playwright install chromium

## Start development (web + queue processor)
dev:
	cp -n .env.template .env 2>/dev/null || true
	docker-compose -f infra/docker/docker-compose.yml up -d postgres redis
	sleep 3
	npm run db:generate
	npm run db:migrate
	concurrently "npm run dev --workspace=apps/web" "npx ts-node apps/web/src/workers/start.ts"

## Build all packages for production
build:
	npm run build

## Generate Prisma client
db-generate:
	cd packages/db && npx prisma generate

## Run database migrations
db-migrate:
	cd packages/db && npx prisma migrate deploy

## Seed the database with admin user and sample data
db-seed:
	cd packages/db && npx ts-node prisma/seed.ts

## Open Prisma Studio
db-studio:
	cd packages/db && npx prisma studio

## Start full Docker stack (production)
docker-up:
	docker-compose -f infra/docker/docker-compose.yml --profile prod up -d

## Start Docker stack (dev, includes python worker)
docker-dev:
	docker-compose -f infra/docker/docker-compose.yml --profile dev up -d

## Stop all Docker containers
docker-down:
	docker-compose -f infra/docker/docker-compose.yml down

## Start Python workers locally
workers-start:
	cd apps/workers && python main.py

## View logs
logs-web:
	docker-compose -f infra/docker/docker-compose.yml logs -f web

logs-queue:
	docker-compose -f infra/docker/docker-compose.yml logs -f queue-processor

logs-workers:
	docker-compose -f infra/docker/docker-compose.yml logs -f python-worker

## Check system health
health:
	curl -s http://localhost:3000/api/health | jq .

## Reset everything (⚠ destroys all data)
reset:
	docker-compose -f infra/docker/docker-compose.yml down -v
	rm -rf packages/db/prisma/migrations/[0-9]*

## Help
help:
	@grep -E '^##' Makefile | sed 's/## //'
