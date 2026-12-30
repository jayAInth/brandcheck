"""MCP server, so that a writing assistant can check its own draft before a person sees it."""

from __future__ import annotations

from datetime import date
from typing import Any

from mcp.server import MCPServer
from pydantic import BaseModel

from .edits import Suggestion
from .findings import Finding, Report
from .rules import Lang
from .service import MAX_TEXT, NetworkService, Service


class SuggestResult(BaseModel):
    report: Report
    suggestions: list[Suggestion]


class DraftResult(BaseModel):
    findings: list[Finding]
    note: str = "Code rules only: offers, contact details, names and words. Tone was not checked."


def create_server(
    service: Service | None = None, network: NetworkService | None = None
) -> MCPServer:
    checks = service or Service.from_env()
    places = network or NetworkService.from_env()
    server = MCPServer(
        "brandcheck",
        instructions=(
            "Checks marketing text against a brand's own rules. Read the rules before writing, "
            "check the draft after. If judgement.status is not_run, say that tone and framing "
            "were not checked. Suggestions are for a person to accept, nothing is changed here."
        ),
    )

    def checked(text: str) -> str:
        if not text.strip():
            raise ValueError("The text is empty.")
        if len(text) > MAX_TEXT:
            raise ValueError(f"The text is longer than {MAX_TEXT} characters.")
        return text

    @server.tool()
    def list_brands() -> list[str]:
        """Ids of the brands that can be checked."""
        return list(checks.brands)

    @server.tool()
    def get_rules(brand: str) -> dict[str, Any]:
        """The brand's active rules, with reasons and examples. Read this before writing."""
        found = checks.brand(brand)
        data = found.model_dump(mode="json", exclude_none=True)
        data["rules"] = [r for r in data["rules"] if r["id"] not in found.drafts]
        return data

    @server.tool()
    def check_text(text: str, brand: str, lang: Lang | None = None) -> Report:
        """Find rule violations. Offsets count Unicode code points."""
        return checks.check(checked(text), brand, lang, judge=True)

    @server.tool()
    def suggest_edits(text: str, brand: str, lang: Lang | None = None) -> SuggestResult:
        """Check the text and propose edits. Only use suggestions with status "offered"."""
        report, found = checks.suggest(checked(text), brand, lang)
        return SuggestResult(report=report, suggestions=found)

    if places is not None:

        @server.tool()
        def check_location_draft(
            text: str, location: str, channel: str, publish_on: date
        ) -> DraftResult:
            """Check a text that one franchise location wants to publish, on the day it goes out.

            Knows the offers valid on that day and the location's own contact details and rules.
            """
            return DraftResult(
                findings=places.check_draft(checked(text), location, channel, publish_on)
            )

    return server
