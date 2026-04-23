#!/usr/bin/env python3
"""
apps/workers/scrapers/facebook.py
Facebook Pages scraper for local business discovery.
Imported by main.py worker.
"""

import hashlib
import time
from datetime import datetime, timezone
from dataclasses import dataclass
from typing import Optional

from playwright.async_api import Page


@dataclass
class Evidence:
    type: str
    url: Optional[str]
    snippet: Optional[str]
    captured_at: str


@dataclass
class LeadCandidate:
    source: str
    vertical: str
    company_name: str
    external_id: Optional[str] = None
    contact_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    website: Optional[str] = None
    address: Optional[str] = None
    city: Optional[str] = None
    state: Optional[str] = None
    country: str = "US"
    linkedin_url: Optional[str] = None
    facebook_url: Optional[str] = None
    map_url: Optional[str] = None
    raw_data: Optional[dict] = None


class FacebookScraper:
    """Scrape Facebook Pages for local business leads"""

    async def scrape(
        self, page: Page, query: str, vertical: str
    ) -> tuple[Optional[LeadCandidate], list[Evidence]]:
        evidence = []
        t0 = time.time()

        try:
            # Search Facebook Pages
            encoded = query.replace(" ", "%20")
            url = f"https://www.facebook.com/search/pages/?q={encoded}"
            await page.goto(url, wait_until="domcontentloaded", timeout=30000)
            await page.wait_for_timeout(3000)

            # Handle cookie consent if present
            try:
                consent = page.locator('[data-cookiebanner="accept_button"]')
                if await consent.is_visible(timeout=2000):
                    await consent.click()
                    await page.wait_for_timeout(1000)
            except Exception:
                pass

            # Extract first result
            result = await page.evaluate("""() => {
                const items = document.querySelectorAll('[role="article"]');
                if (!items.length) return null;
                const first = items[0];
                const link = first.querySelector('a[href*="/pages/"]') ||
                             first.querySelector('a[href*="facebook.com/"]');
                const name = first.querySelector('span.x1lliihq')?.textContent?.trim() ||
                             first.querySelector('span[dir="auto"]')?.textContent?.trim();
                const location = first.querySelector('span.x1h0ha7o')?.textContent?.trim();
                return {
                    name,
                    url: link?.href,
                    location,
                };
            }""")

            if not result or not result.get("name"):
                # Try alternate selector pattern
                result = await page.evaluate("""() => {
                    const links = document.querySelectorAll('a[href*="/pages/"]');
                    if (!links.length) return null;
                    const first = links[0];
                    return { name: first.textContent?.trim(), url: first.href };
                }""")

            if not result or not result.get("name"):
                return None, evidence

            city, state = parse_location(result.get("location", ""))
            fb_url = result.get("url", "")
            external_id = hashlib.md5(
                f"facebook:{fb_url or result.get('name', '')}".encode()
            ).hexdigest()

            candidate = LeadCandidate(
                source="facebook",
                vertical=vertical,
                company_name=result["name"],
                external_id=external_id,
                city=city,
                state=state,
                facebook_url=fb_url,
                raw_data={
                    "searchQuery": query,
                    "location": result.get("location"),
                    "scrapedAt": datetime.now(timezone.utc).isoformat(),
                    "durationMs": int((time.time() - t0) * 1000),
                },
            )

            screenshot_path = f"/tmp/fb_{external_id[:8]}.png"
            await page.screenshot(path=screenshot_path)
            evidence.append(
                Evidence(
                    type="screenshot",
                    url=page.url,
                    snippet=f"Facebook Pages: {result['name']}",
                    captured_at=datetime.now(timezone.utc).isoformat(),
                )
            )

            return candidate, evidence

        except Exception as e:
            evidence.append(
                Evidence(
                    type="html",
                    url=None,
                    snippet=f"ERROR: {str(e)}",
                    captured_at=datetime.now(timezone.utc).isoformat(),
                )
            )
            return None, evidence


def parse_location(location: str) -> tuple[str, str]:
    parts = [p.strip() for p in location.split(",")]
    city = parts[0] if parts else ""
    state = parts[1] if len(parts) > 1 else ""
    return city, state
