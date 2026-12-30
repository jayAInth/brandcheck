"""Read the public web pages that a network lists for its locations. Optional extra: web.

Only pages named in network.yml are opened, one at a time, if robots.txt allows it. Social networks
are not read: their posts sit behind logins and terms of use. Export them and check the file.
"""

from __future__ import annotations

import asyncio
import re
import time
import warnings
from dataclasses import dataclass
from datetime import date
from urllib.parse import urljoin, urlsplit, urlunsplit

import httpcore
import httpx
from protego import Protego

from .content import MAX_TEXT, Item
from .netguard import BlockedAddress, GuardedBackend, check_url, guarded_client
from .network import Network

with warnings.catch_warnings():
    warnings.simplefilter("ignore")  # about optional proxy support that is not used here
    import trafilatura

AGENT = "brandcheck/0.1 (+https://github.com/jayAInth/brandcheck)"
HTML = {"text/html", "application/xhtml+xml"}
SOCIAL = (
    "facebook.com", "instagram.com", "tiktok.com", "linkedin.com", "x.com", "twitter.com",
    "threads.net", "pinterest.com", "youtube.com", "snapchat.com",
)  # fmt: skip


class PageProblem(Exception):
    """This page was not read. The message is meant for the user."""


@dataclass(frozen=True)
class Limits:
    max_bytes: int = 2_000_000
    max_redirects: int = 5
    max_pages: int = 500
    seconds_per_page: float = 30.0
    min_delay: float = 2.0
    max_crawl_delay: float = 60.0


def is_social(url: str) -> bool:
    host = (urlsplit(url).hostname or "").lower()
    return any(host == s or host.endswith("." + s) for s in SOCIAL)


def page_text(html: str | bytes, url: str) -> str:
    text = trafilatura.extract(html, url=url, include_comments=False, favor_recall=True) or ""
    return re.sub(r"\n\s*\n+", "\n\n", text).strip()


class PageReader:
    def __init__(self, limits: Limits | None = None, backend: GuardedBackend | None = None) -> None:
        self.limits = limits or Limits()
        self.client = guarded_client(
            backend, headers={"User-Agent": AGENT}, timeout=httpx.Timeout(15.0)
        )
        self._robots: dict[str, Protego | None] = {}
        self._last: dict[str, float] = {}

    async def read(self, url: str) -> str:
        try:
            final, kind, body, charset = await self._follow(url.split("#")[0])
        except BlockedAddress as e:
            raise PageProblem(f"address not allowed: {e}") from e
        except TimeoutError as e:
            raise PageProblem("no answer in time") from e
        except (httpx.HTTPError, httpx.InvalidURL, httpcore.NetworkError) as e:
            raise PageProblem(f"not reachable ({type(e).__name__})") from e
        if kind in HTML:
            # Without a charset header the parser reads it from the document itself.
            source = body.decode(charset, errors="replace") if charset else body
            text = await asyncio.to_thread(page_text, source, final)
        else:
            text = body.decode(charset or "utf-8", errors="replace").strip()
        if not text:
            raise PageProblem("no readable text")
        if len(text) > MAX_TEXT:
            raise PageProblem(f"longer than {MAX_TEXT} characters")
        return text

    async def _follow(self, url: str) -> tuple[str, str, bytes, str | None]:
        for _ in range(self.limits.max_redirects + 1):
            check_url(url)
            if is_social(url):
                raise PageProblem("social networks are not read, export the posts instead")
            robots = await self._robots_for(url)
            if robots is None:
                raise PageProblem("robots.txt could not be read, so the page was left alone")
            if not robots.can_fetch(url, AGENT):
                raise PageProblem("robots.txt does not allow it")
            delay = max(self.limits.min_delay, float(robots.crawl_delay(AGENT) or 0))
            if delay > self.limits.max_crawl_delay:
                raise PageProblem(f"the site asks for {delay:.0f} seconds between requests")
            response, body = await self._get(url, delay)
            if response.is_redirect:
                url = urljoin(url, response.headers["location"])
                continue
            if response.status_code != 200:
                raise PageProblem(f"HTTP {response.status_code}")
            kind = response.headers.get("content-type", "").split(";")[0].strip().lower()
            if kind not in HTML | {"text/plain"}:
                raise PageProblem(f"not a text page ({kind or 'no type'})")
            return url, kind, body, response.charset_encoding
        raise PageProblem("too many redirects")

    async def _get(self, url: str, delay: float) -> tuple[httpx.Response, bytes]:
        host = urlsplit(url).netloc.lower()
        wait = self._last.get(host, -1e9) + delay - time.monotonic()
        if wait > 0:
            await asyncio.sleep(wait)
        try:
            # One limit for the whole transfer, so a slow drip cannot hold the run.
            async with (
                asyncio.timeout(self.limits.seconds_per_page),
                self.client.stream("GET", url) as response,
            ):
                body = bytearray()
                if not response.is_redirect:
                    # Counts unpacked bytes, so a small zip bomb stops here too.
                    async for chunk in response.aiter_bytes(65536):
                        body += chunk
                        if len(body) > self.limits.max_bytes:
                            raise PageProblem(f"larger than {self.limits.max_bytes} bytes")
                return response, bytes(body)
        finally:
            self._last[host] = time.monotonic()

    async def _robots_for(self, url: str) -> Protego | None:
        """None means "do not read" (RFC 9309, 2.3.1.4)."""
        parts = urlsplit(url)
        origin = f"{parts.scheme}://{parts.netloc.lower()}"
        if origin not in self._robots:
            address = urlunsplit((parts.scheme, parts.netloc, "/robots.txt", "", ""))
            self._robots[origin] = await self._load_robots(address)
        return self._robots[origin]

    async def _load_robots(self, url: str) -> Protego | None:
        for _ in range(self.limits.max_redirects + 1):
            check_url(url)
            try:
                response, body = await self._get(url, 0)
            except (httpx.HTTPError, TimeoutError, PageProblem):
                return None
            if response.is_redirect:
                url = urljoin(url, response.headers["location"])
                continue
            if response.status_code >= 500 or response.status_code == 429:
                return None
            if response.status_code >= 400:
                return Protego.parse("")
            return Protego.parse(body.decode("utf-8", errors="replace"))
        return None


async def read_pages(
    network: Network, today: date, reader: PageReader
) -> tuple[list[Item], list[tuple[str, str, str]]]:
    """Returns the texts and, for every page that was not read, location, URL and reason."""
    items: list[Item] = []
    problems: list[tuple[str, str, str]] = []
    count = 0
    for place in network.locations:
        for page in place.pages:
            count += 1
            try:
                if count > reader.limits.max_pages:
                    raise PageProblem(f"more than {reader.limits.max_pages} pages in one run")
                text = await reader.read(page.url)
            except PageProblem as e:
                problems.append((place.id, page.url, str(e)))
                continue
            items.append(
                Item(
                    id=f"{place.id}-{today.isoformat()}-{count}",
                    location=place.id,
                    channel=page.channel,
                    date=today,
                    url=page.url,
                    lang=place.lang,
                    text=text,
                )
            )
    return items, problems
