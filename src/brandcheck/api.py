"""HTTP API for local or internal use.

It has NO login. Whoever can reach it can read every location and record decisions under any name.
Keep it on your own machine or behind your company's access control, which also has to decide who
may open which location.
"""

from __future__ import annotations

from datetime import date
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from .cases import CaseError, Event
from .edits import Suggestion
from .findings import Report
from .llm import ModelError
from .message import draft_message
from .network_run import Case, LocationView, Overview
from .rules import Brand, Lang, RuleFileError
from .service import MAX_TEXT, NetworkService, Service


class CheckRequest(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=MAX_TEXT)]
    brand: str
    lang: Lang | None = None
    judge: bool = True


class SuggestRequest(BaseModel):
    text: Annotated[str, Field(min_length=1, max_length=MAX_TEXT)]
    brand: str
    lang: Lang | None = None


class SuggestResponse(BaseModel):
    report: Report
    suggestions: list[Suggestion]


class Decision(BaseModel):
    action: Literal["confirm", "accept", "dispute", "fix", "waive", "withdraw", "reopen"]
    by: Annotated[str, Field(min_length=1, max_length=200)]
    reason: Annotated[str, Field(max_length=2000)] = ""
    until: date | None = None


def create_app(service: Service | None = None, network: NetworkService | None = None) -> FastAPI:
    app = FastAPI(title="brandcheck", version="0.1.0")
    checks = service or Service.from_env()
    network = network or NetworkService.from_env()

    @app.exception_handler(ModelError)
    def model_failed(_: Request, error: ModelError) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, status_code=502)

    def known(brand_id: str) -> Brand:
        try:
            return checks.brand(brand_id)
        except KeyError as e:
            raise HTTPException(404, e.args[0]) from e

    @app.get("/brands")
    def brands() -> list[dict[str, str | int]]:
        return [
            {"id": b.id, "name": b.name, "version": b.version, "rules": len(b.rules)}
            for b in checks.brands.values()
        ]

    @app.get("/brands/{brand_id}")
    def brand(brand_id: str) -> Brand:
        return known(brand_id)

    @app.post("/check")
    def check(body: CheckRequest) -> Report:
        known(body.brand)
        return checks.check(body.text, body.brand, body.lang, body.judge)

    @app.post("/suggest")
    def suggest(body: SuggestRequest) -> SuggestResponse:
        known(body.brand)
        report, found = checks.suggest(body.text, body.brand, body.lang)
        return SuggestResponse(report=report, suggestions=found)

    if network is not None:
        _add_network(app, network)
    return app


def _add_network(app: FastAPI, network: NetworkService) -> None:
    @app.exception_handler(KeyError)
    def not_there(_: Request, error: KeyError) -> JSONResponse:
        return JSONResponse({"detail": str(error.args[0])}, status_code=404)

    @app.exception_handler(CaseError)
    def not_possible(_: Request, error: CaseError) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, status_code=409)

    @app.exception_handler(RuleFileError)
    def no_data(_: Request, error: RuleFileError) -> JSONResponse:
        return JSONResponse({"detail": str(error)}, status_code=503)

    @app.get("/network")
    def whole_network() -> Overview:
        """For the head office: every location."""
        return network.overview(date.today())

    @app.get("/network/locations/{location}")
    def one_location(location: str) -> LocationView:
        """Only this location's own texts, findings and numbers."""
        return network.location(location, date.today())

    @app.get("/network/locations/{location}/message")
    def message(location: str, lang: Lang | None = None) -> dict[str, str]:
        """A draft for a person to read and copy. Nothing is sent."""
        view = network.location(location, date.today())
        place = network.network.location(location)
        language = lang or (place.lang if place else "en")
        return {"draft": draft_message(network.network, view, language)}

    @app.post("/network/locations/{location}/findings/{case}")
    def decide(location: str, case: str, body: Decision) -> Case:
        event = Event(case=case, on=date.today(), **body.model_dump())
        return network.decide(location, event)
