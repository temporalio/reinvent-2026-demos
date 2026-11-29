"""HTTP endpoints for the Flight Deck UI."""

from __future__ import annotations

import dataclasses
import re
import uuid

from fastapi import APIRouter, Header, HTTPException
from pydantic import BaseModel, field_validator, model_validator
from temporalio.client import WorkflowUpdateFailedError
from temporalio.common import WorkflowIDReusePolicy
from temporalio.service import RPCError, RPCStatusCode

from ..config import settings
from ..temporal_client import get_client, wf_id, workflow_ui_url
from .activities import LEADERBOARD_ID
from .names import display_name, username_display_name
from .models import GameEvent, Telemetry
from .workflows import FlightSessionWorkflow, LeaderboardWorkflow, SessionInput

router = APIRouter(prefix="/flight", tags=["flight"])


@router.get('/capabilities')
async def capabilities():
    return {'touch_flight': True, 'cargo_score_loss': True, 'username_entry': True, 'version': 3}


class EventBody(BaseModel):
    type: str
    t_ms: int = 0
    kind: str = ""
    value: float = 0


class TelemetryBody(BaseModel):
    seq: int
    elapsed_ms: int
    score: int
    distance: float = 0
    hull: float = 100
    broken: list[str] = []
    durable: bool = False
    deploys: int = 0
    repairs: int = 0
    damage_taken: float = 0
    cargo_lost: float = 0
    temporal_charges: int = 0
    next_threshold: int = 10_000
    events: list[EventBody] = []


class SessionBody(BaseModel):
    # Email remains accepted for older clients; new flights send only username.
    email: str = ""
    username: str = ""
    consent_text_version: str = "unknown"

    @model_validator(mode="after")
    def _has_pilot_name(self):
        if not self.username and not self.email:
            raise ValueError("a username is required to fly")
        return self

    @field_validator("username")
    @classmethod
    def _username(cls, v: str) -> str:
        v = v.strip()
        if not 1 <= len(v) <= 25 or not v.isprintable():
            raise ValueError("choose a printable username of 1 to 25 characters")
        return v

    @field_validator("email")
    @classmethod
    def _looks_like_email(cls, v: str) -> str:
        v = v.strip()
        if not v:
            return v
        if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]{2,}", v):
            raise ValueError("a valid email is required to fly")
        return v


def _station(x_station: str | None) -> str:
    return (x_station or settings.station)[:16]


def _handle(session_id: str, station: str):
    return wf_id("flight", session_id, station)


_session_workflows: dict[tuple[str, str], str] = {}


async def _session_handle(client, session_id: str, station: str):
    key = (station, session_id)
    if key not in _session_workflows:
        candidate = _handle(session_id, station)
        try:
            await client.get_workflow_handle(candidate).describe()
        except RPCError as error:
            if error.status != RPCStatusCode.NOT_FOUND:
                raise HTTPException(502, error.message) from error
            candidate = f"holodeck-{station}-flight-{session_id}"
        if len(_session_workflows) >= 1024:
            _session_workflows.pop(next(iter(_session_workflows)))
        _session_workflows[key] = candidate
    return client.get_workflow_handle(_session_workflows[key])


@router.post("/sessions")
async def create_session(body: SessionBody, x_station: str | None = Header(default=None)) -> dict:
    station = _station(x_station)
    session_id = uuid.uuid4().hex[:10]
    client = await get_client()
    workflow_id = _handle(session_id, station)
    _session_workflows[(station, session_id)] = workflow_id
    handle = await client.start_workflow(
        FlightSessionWorkflow.run,
        SessionInput(session_id=session_id, station=station, email=body.email, consent_text_version=body.consent_text_version, username=body.username),
        id=workflow_id,
        task_queue=settings.task_queue,
        id_reuse_policy=WorkflowIDReusePolicy.REJECT_DUPLICATE,
    )
    return {
        "session_id": session_id,
        "workflow_id": workflow_id,
        "temporal_ui_url": workflow_ui_url(workflow_id, handle.first_execution_run_id),
        "name": username_display_name(body.username, session_id) if body.username else display_name(body.email, session_id),
    }


@router.post("/sessions/{session_id}/telemetry")
async def telemetry(session_id: str, body: TelemetryBody, x_station: str | None = Header(default=None)) -> dict:
    client = await get_client()
    h = await _session_handle(client, session_id, _station(x_station))
    try:
        data = body.model_dump()
        data["events"] = [GameEvent(**e) for e in data["events"]]
        state = await h.execute_update(FlightSessionWorkflow.telemetry, Telemetry(**data))
    except WorkflowUpdateFailedError as e:
        raise HTTPException(409, str(e.cause or e))
    except RPCError as e:
        raise HTTPException(404 if e.status == RPCStatusCode.NOT_FOUND else 502, e.message)
    return dataclasses.asdict(state)


@router.get("/sessions/{session_id}")
async def get_session(session_id: str, x_station: str | None = Header(default=None)) -> dict:
    client = await get_client()
    h = await _session_handle(client, session_id, _station(x_station))
    try:
        state = await h.query(FlightSessionWorkflow.state)
    except RPCError as e:
        raise HTTPException(404 if e.status == RPCStatusCode.NOT_FOUND else 502, e.message)
    return {**dataclasses.asdict(state), "workflow_id": h.id, "temporal_ui_url": workflow_ui_url(h.id)}


@router.get("/sessions/{session_id}/summary")
async def get_summary(session_id: str, x_station: str | None = Header(default=None)) -> dict:
    """Activity counts, retries and history size for the end-of-game payoff screen."""
    client = await get_client()
    h = await _session_handle(client, session_id, _station(x_station))
    try:
        summary = await h.query(FlightSessionWorkflow.summary)
    except RPCError as e:
        raise HTTPException(404 if e.status == RPCStatusCode.NOT_FOUND else 502, e.message)
    return dataclasses.asdict(summary)


@router.post("/sessions/{session_id}/finish")
async def finish(session_id: str, x_station: str | None = Header(default=None)) -> dict:
    client = await get_client()
    h = await _session_handle(client, session_id, _station(x_station))
    try:
        res = await h.execute_update(FlightSessionWorkflow.finish)
    except WorkflowUpdateFailedError as e:
        raise HTTPException(409, str(e.cause or e))
    except RPCError as e:
        raise HTTPException(404 if e.status == RPCStatusCode.NOT_FOUND else 502, e.message)
    return dataclasses.asdict(res)


@router.post("/leaderboard/new-day")
async def start_new_day() -> dict:
    """Staff override: archive today's podium and start a fresh board now.
    (Candidate for a button in the shared admin panel.)"""
    client = await get_client()
    try:
        view = await client.get_workflow_handle(LEADERBOARD_ID).execute_update(LeaderboardWorkflow.start_new_day)
    except RPCError as e:
        raise HTTPException(404 if e.status == RPCStatusCode.NOT_FOUND else 502, e.message)
    return dataclasses.asdict(view)


@router.get("/leaderboard")
async def leaderboard() -> dict:
    client = await get_client()
    try:
        view = await client.get_workflow_handle(LEADERBOARD_ID).query(LeaderboardWorkflow.top)
    except RPCError as e:
        if e.status == RPCStatusCode.NOT_FOUND:
            return {"entries": [], "total_games": 0, "day": "", "day_label": "", "champions": []}
        raise HTTPException(502, e.message)
    return dataclasses.asdict(view)
