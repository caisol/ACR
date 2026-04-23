#!/usr/bin/env python3

import asyncio
import logging
import os
import uuid
from datetime import datetime, timezone

import aiohttp
from bullmq import Worker
from dotenv import load_dotenv
from playwright.async_api import async_playwright

load_dotenv()

WORKER_ID = os.environ.get("WORKER_ID", f"worker-{uuid.uuid4().hex[:6]}")
API_BASE = os.environ.get("API_BASE_URL", "http://localhost:3000")
WORKER_SECRET = os.environ.get("WORKER_SECRET", "dev-secret-123")
REDIS_URL = os.environ.get("REDIS_URL", "redis://172.17.0.3:6379")

logging.basicConfig(level=logging.INFO)


# ---------- LEAD MODEL ----------
class LeadCandidate:
    def nexus_score(lead):
        score = 0

        name = (lead.company_name or "").lower()

        # 🚫 kill junk
        if "google" in name:
            return 0
        if "search" in name:
            return 0
        if "maps" in name:
            return 0

        # ✅ real business signals
        if "restaurant" in name:
            score += 3
        if "grill" in name:
            score += 2
        if "cafe" in name:
            score += 2
        if "bar" in name:
            score += 2
        if "kitchen" in name:
            score += 2

        # base
        if len(name) > 5:
            score += 2

        return score
    def __init__(self, name, url, query):
        self.source = "google_search"
        self.vertical = "restaurants"
        self.company_name = name
        self.external_id = str(uuid.uuid4())
        self.city = "Frisco"
        self.state = "TX"
        self.map_url = url
        self.raw_data = {"query": query}


# ---------- SCRAPER (FIXED) ----------
async def scrape_google_search(page, query):
    url = f"https://www.google.com/search?q={query.replace(' ', '+')}"

    await page.goto(url, wait_until="domcontentloaded", timeout=60000)
    await page.wait_for_timeout(3000)

    try:
        results = await page.evaluate("""() => {
            const items = Array.from(document.querySelectorAll('div.yuRUbf a'));
            return items.slice(0, 3).map(el => ({
                name: el.innerText,
                url: el.href
            }));
        }""")

        if results and len(results) > 0 and results[0]["name"]:
            return LeadCandidate(
                results[0]["name"],
                results[0]["url"],
                query
            )

    except Exception as e:
        print("Extraction error:", e)

    # -------- FALLBACK --------
    title = await page.title()

    return LeadCandidate(
        title[:80],
        url,
        query
    )


# ---------- WORKER ----------
class ASMWorker:
    def __init__(self):
        self.browser = None
        self.session = None

    async def start(self):
        self.session = aiohttp.ClientSession(
            headers={"x-worker-secret": WORKER_SECRET}
        )

        playwright = await async_playwright().start()
        self.browser = await playwright.chromium.launch(headless=True)

        logging.info(f"🚀 Worker {WORKER_ID} started")

        Worker(
            "discovery_jobs",
            self.process_job,
            {"connection": REDIS_URL, "concurrency": 2},
        )

        logging.info("🎯 Listening to discovery_jobs")

        while True:
            await asyncio.sleep(5)

    async def process_job(self, job, token=None):
        data = job.data or {}
        query = data.get("dorkTemplate", "restaurants near Frisco TX")

        context = await self.browser.new_context()
        page = await context.new_page()

        try:
            lead = await scrape_google_search(page, query)
            score = nexus_score(lead)

            if score < 3:
                print(f"❌ Rejected lead: {lead.company_name}")
                return
            payload = {
                "jobId": str(job.id),
                "status": "success",
                "leadCandidate": {
                    "source": lead.source,
                    "vertical": lead.vertical,
                    "companyName": lead.company_name,
                    "externalId": lead.external_id,
                    "city": lead.city,
                    "state": lead.state,
                    "mapUrl": lead.map_url,
                    "rawData": lead.raw_data,
                },
                "evidence": [
                    {
                        "type": "html",
                        "url": lead.map_url,
                        "snippet": query,
                        "capturedAt": datetime.now(timezone.utc).isoformat(),
                    }
                ],
                "rawData": {
                    **lead.raw_data,
                    "nexusScore": score
                }
            }

            async with self.session.post(
                f"{API_BASE}/api/worker/callback",
                json=payload,
            ) as resp:
                print(f"✅ Callback status: {resp.status}")

        except Exception as e:
            print("❌ Worker error:", e)

        finally:
            await context.close()


# ---------- ENTRY ----------
if __name__ == "__main__":
    worker = ASMWorker()
    asyncio.run(worker.start())