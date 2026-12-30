"""Outbound requests that cannot reach private networks.

The check happens where the TCP connection is opened: the host name is resolved once,
every returned address is checked, and the connection goes to that checked address.
This covers redirects (each opens a connection through here) and DNS rebinding (there is
no second lookup between check and use). TLS still verifies the certificate against the
host name, because httpcore passes that separately.
"""

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable, Iterable
from urllib.parse import urlsplit

import httpcore
import httpx

Resolver = Callable[[str, int], Awaitable[list[str]]]

# Global by registry, but they embed an IPv4 address that may be private.
_IPV4_IN_IPV6 = [ipaddress.ip_network("64:ff9b::/96"), ipaddress.ip_network("2002::/16")]
_ALLOWED_PORTS = {80, 443}


class BlockedAddress(Exception):
    """The URL or the address behind it is not allowed."""


def check_url(url: str) -> str:
    """Return the URL if its form is acceptable, else raise BlockedAddress."""
    try:
        parts = urlsplit(url)
        port = parts.port
    except ValueError as exc:
        raise BlockedAddress(f"not a valid URL: {url}") from exc
    if parts.scheme not in ("http", "https"):
        raise BlockedAddress(f"only http and https are allowed: {url}")
    if not parts.hostname:
        raise BlockedAddress(f"URL has no host: {url}")
    if parts.username or parts.password:
        raise BlockedAddress("URLs with credentials are not allowed")
    if port is not None and port not in _ALLOWED_PORTS:
        raise BlockedAddress(f"port {port} is not allowed")
    return url


def is_public(address: str) -> bool:
    ip = ipaddress.ip_address(address.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address):
        if ip.ipv4_mapped:
            ip = ip.ipv4_mapped
        elif any(ip in net for net in _IPV4_IN_IPV6):
            return False
    return ip.is_global and not ip.is_multicast


async def system_resolver(host: str, port: int) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, port, type=socket.SOCK_STREAM)
    return list(dict.fromkeys(str(info[4][0]) for info in infos))


class GuardedBackend(httpcore.AsyncNetworkBackend):
    def __init__(
        self,
        resolver: Resolver = system_resolver,
        inner: httpcore.AsyncNetworkBackend | None = None,
    ) -> None:
        self._resolve = resolver
        self._inner = inner or httpcore.AnyIOBackend()

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Iterable[httpcore.SOCKET_OPTION] | None = None,
    ) -> httpcore.AsyncNetworkStream:
        try:
            addresses = await asyncio.wait_for(self._resolve(host, port), timeout)
        except (OSError, UnicodeError) as exc:
            raise httpcore.ConnectError(f"cannot resolve {host}") from exc
        if not addresses:
            raise httpcore.ConnectError(f"cannot resolve {host}")
        # One private address among public ones is enough to refuse the host.
        for address in addresses:
            if not is_public(address):
                raise BlockedAddress(f"{host} resolves to a non-public address")
        error: Exception | None = None
        for address in addresses:
            try:
                return await self._inner.connect_tcp(
                    address, port, timeout, local_address, socket_options
                )
            except (httpcore.ConnectError, httpcore.ConnectTimeout) as exc:
                error = exc
        raise error or httpcore.ConnectError(f"cannot connect to {host}")

    async def connect_unix_socket(
        self, *args: object, **kwargs: object
    ) -> httpcore.AsyncNetworkStream:
        raise BlockedAddress("unix sockets are not allowed")

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)


def guarded_client(backend: GuardedBackend | None = None, **kwargs: object) -> httpx.AsyncClient:
    """An httpx client that only talks to public addresses and ignores proxy variables."""
    transport = httpx.AsyncHTTPTransport(trust_env=False)
    # httpx has no public option for the network backend, so the pool is replaced.
    transport._pool = httpcore.AsyncConnectionPool(
        ssl_context=httpx.create_ssl_context(trust_env=False),
        max_connections=10,
        network_backend=backend or GuardedBackend(),
    )
    return httpx.AsyncClient(
        transport=transport,
        trust_env=False,
        follow_redirects=False,
        **kwargs,  # type: ignore[arg-type]
    )
