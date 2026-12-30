"""Reading web pages: robots.txt, limits and private addresses. No test uses the network."""

import asyncio
from collections.abc import Callable
from datetime import date
from pathlib import Path
from typing import Any

import httpcore
import httpx
import pytest

from brandcheck.netguard import (
    BlockedAddress,
    GuardedBackend,
    check_url,
    guarded_client,
    is_public,
)
from brandcheck.network import Page, load_network
from brandcheck.pages import Limits, PageProblem, PageReader, read_pages

PAGE = (
    "<html><body><article><p>" + "Die Werkstatt ist offen. " * 20 + "</p></article></body></html>"
)
FAST = Limits(min_delay=0)
Answer = Callable[[httpx.Request], httpx.Response]


@pytest.mark.parametrize(
    "address",
    [
        "127.0.0.1", "10.0.0.5", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1",
        "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fe80::1%en0", "fd00::1",
        "::ffff:127.0.0.1", "::ffff:169.254.169.254", "64:ff9b::7f00:1", "2002:7f00:1::",
    ],
)  # fmt: skip
def test_addresses_that_are_never_opened(address: str) -> None:
    assert not is_public(address)
    assert is_public("93.184.215.14")


@pytest.mark.parametrize(
    "url", ["file:///etc/passwd", "http://", "http://u:p@a.example/", "http://a.example:6379/"]
)
def test_urls_that_are_refused(url: str) -> None:
    with pytest.raises(BlockedAddress):
        check_url(url)


class RecordingBackend(httpcore.AsyncMockBackend):
    def __init__(self) -> None:
        super().__init__([b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\n\r\nok"])
        self.connected: list[str] = []

    async def connect_tcp(self, host: str, *args: Any, **kwargs: Any) -> Any:
        self.connected.append(host)
        return await super().connect_tcp(host, *args, **kwargs)


def guarded_get(*answers: list[str]) -> list[str]:
    """Which addresses are opened when the name server gives these answers, one after another."""
    queue = list(answers)
    inner = RecordingBackend()

    async def resolve(host: str, port: int) -> list[str]:
        return queue.pop(0)

    async def get() -> None:
        async with guarded_client(GuardedBackend(resolve, inner)) as client:
            await client.get("http://a.example/")

    asyncio.run(get())
    return inner.connected


def test_the_checked_address_is_the_one_that_is_opened() -> None:
    # A second lookup would have said 127.0.0.1.
    assert guarded_get(["93.184.215.14"], ["127.0.0.1"]) == ["93.184.215.14"]


@pytest.mark.parametrize("answer", [["127.0.0.1"], ["93.184.215.14", "10.0.0.1"]])
def test_one_private_answer_blocks_the_host(answer: list[str]) -> None:
    with pytest.raises(BlockedAddress):
        guarded_get(answer)


def page(body: str = PAGE, kind: str = "text/html; charset=utf-8") -> httpx.Response:
    return httpx.Response(200, headers={"content-type": kind}, text=body)


def redirect(target: str) -> httpx.Response:
    return httpx.Response(302, headers={"location": target})


def reader(answer: Answer, robots: str | int = 404, limits: Limits = FAST) -> PageReader:
    def handle(request: httpx.Request) -> httpx.Response:
        if request.url.host == "169.254.169.254":
            raise BlockedAddress("not public")  # what the real connection raises
        if request.url.path == "/robots.txt":
            if isinstance(robots, int):
                return httpx.Response(robots)
            return httpx.Response(200, text=robots)
        return answer(request)

    result = PageReader(limits)
    result.client = httpx.AsyncClient(transport=httpx.MockTransport(handle))
    return result


def test_a_page_becomes_text() -> None:
    text = asyncio.run(reader(lambda _: page()).read("https://a.example/x"))
    assert text.startswith("Die Werkstatt ist offen.")
    assert "<" not in text


@pytest.mark.parametrize(
    ("made", "message"),
    [
        (lambda: reader(lambda _: page(), "User-agent: *\nDisallow: /x"), "does not allow"),
        (lambda: reader(lambda _: page(), 503), "could not be read"),
        (lambda: reader(lambda _: page(), "User-agent: *\nCrawl-delay: 900"), "900 seconds"),
        (lambda: reader(lambda _: httpx.Response(404)), "HTTP 404"),
        (lambda: reader(lambda _: page(kind="application/pdf")), "not a text page"),
        (lambda: reader(lambda _: page("<html></html>")), "no readable text"),
        (lambda: reader(lambda _: page(), limits=Limits(min_delay=0, max_bytes=50)), "larger than"),
        (lambda: reader(lambda r: redirect(str(r.url) + "1")), "too many redirects"),
        (lambda: reader(lambda _: redirect("file:///etc/passwd")), "address not allowed"),
        (lambda: reader(lambda _: redirect("http://169.254.169.254/")), "address not allowed"),
        (lambda: reader(lambda _: redirect("https://www.instagram.com/shop")), "social networks"),
    ],
)  # fmt: skip
def test_pages_that_are_not_read(made: Callable[[], PageReader], message: str) -> None:
    with pytest.raises(PageProblem, match=message):
        asyncio.run(made().read("https://a.example/x"))


def test_social_networks_are_not_even_asked() -> None:
    asked = []
    web = reader(lambda r: asked.append(r) or page())  # type: ignore[func-returns-value]
    with pytest.raises(PageProblem, match="export the posts"):
        asyncio.run(web.read("https://de-de.facebook.com/shop"))
    assert asked == []


def test_each_location_keeps_its_own_pages_and_problems() -> None:
    network = load_network(Path(__file__).parents[1] / "networks" / "wendelrad")
    network.locations[0].pages = [Page(url="https://a.example/1", channel="website")]
    network.locations[1].pages = [Page(url="https://x.com/shop", channel="social")]
    items, problems = asyncio.run(read_pages(network, date(2026, 11, 30), reader(lambda _: page())))
    assert [(i.location, i.channel, i.date) for i in items] == [
        ("husum", "website", date(2026, 11, 30))
    ]
    assert [(p[0], p[2].split(",")[0]) for p in problems] == [
        ("flensburg", "social networks are not read")
    ]
