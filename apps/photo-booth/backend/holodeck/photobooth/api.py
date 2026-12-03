"""HTTP API for the Holo-Booth UI.

Capture is local-first: photo + email are written to disk and the spool
before anything touches the network, so a Temporal Cloud or Wi-Fi outage
never loses a visitor's strip.
"""

from __future__ import annotations

import asyncio
import base64
import dataclasses
import io
import logging
import re
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException
from PIL import Image, ImageOps
from pydantic import BaseModel, Field

from ..config import settings
from ..temporal_client import get_client, wf_id, workflow_ui_url
from .analysis import analyze, resolve_analysis_provider
from .activities import CAPTION_H, PAD, PREVIEW_FRAME, SPROCKET
from .providers import OUTPUT_FRAME_H, OUTPUT_FRAME_W
from .providers import resolve_provider_name
from .spool import Spool
from .workflows import PhotoBoothInput, PhotoBoothWorkflow

log = logging.getLogger(__name__)
spool = Spool(settings.data_dir / "photobooth_spool.sqlite")
START_TIMEOUT = timedelta(seconds=4)


async def start_workflow(workflow_id: str, inp: PhotoBoothInput) -> str:
    """Start the session's workflow and return its run ID."""
    client = await asyncio.wait_for(get_client(), START_TIMEOUT.total_seconds())
    handle = await client.start_workflow(PhotoBoothWorkflow.run, inp, id=workflow_id, task_queue=settings.task_queue,
                                         rpc_timeout=START_TIMEOUT)
    return handle.first_execution_run_id


async def deliver_recipient(workflow_id: str, email: str) -> None:
    client = await asyncio.wait_for(get_client(), 4)
    await client.get_workflow_handle(workflow_id).signal(PhotoBoothWorkflow.set_recipient, email,
                                                        rpc_timeout=START_TIMEOUT)


@asynccontextmanager
async def lifespan(_app):
    task = asyncio.create_task(spool.drain_forever(start_workflow, deliver=deliver_recipient))
    try:
        yield
    finally:
        task.cancel()


router = APIRouter(prefix="/photobooth", tags=["photobooth"], lifespan=lifespan)


@router.get("/capabilities")
async def capabilities():
    """Public output dimensions for client compatibility and release checks."""
    return {
        "frame": {"width": OUTPUT_FRAME_W, "height": OUTPUT_FRAME_H},
        "strip": {"width": OUTPUT_FRAME_W + 2 * (PAD + SPROCKET),
                  "height": 4 * OUTPUT_FRAME_H + 5 * PAD + CAPTION_H},
        "animated_preview": {"width": (PREVIEW_FRAME[0] + 2 * (PAD + SPROCKET)) // 2,
                             "height": (4 * PREVIEW_FRAME[1] + 5 * PAD + CAPTION_H) // 2},
    }


_SID = re.compile(r"^[a-f0-9]{10}$")
_EMAIL = re.compile(r"[^\s@]+@[^\s@]+\.[^\s@]{2,}")


class AnalyzeRequest(BaseModel):
    image: str


class StartRequest(BaseModel):
    image: str  # data URL or raw base64 JPEG/PNG
    email: str = ""
    wait_for_email: bool = False
    consent_text_version: str = ""
    selected_people: int = Field(default=0, ge=0, le=64)


def _station(x_station: str | None) -> str:
    return x_station if x_station and re.fullmatch(r"[\w-]{1,16}", x_station) else settings.station


def _decode(data: str) -> Image.Image:
    raw = data.split(",", 1)[1] if data.startswith("data:") else data
    try:
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(base64.b64decode(raw)))).convert("RGB")
    except Exception as e:  # noqa: BLE001
        raise HTTPException(400, f"not an image: {e}") from e
    img.thumbnail((1024, 1024))
    return img


@router.post("/analyze")
async def analyze_now(req: AnalyzeRequest) -> dict:
    """Quick check at review time. Best effort: on timeout or error the UI just carries on
    (the workflow runs its own analysis and copes with unusable photos)."""
    buf = io.BytesIO()
    _decode(req.image).save(buf, "JPEG", quality=85)
    try:
        a = await asyncio.wait_for(asyncio.to_thread(analyze, buf.getvalue(), resolve_analysis_provider()), 42.0)
    except Exception as e:  # noqa: BLE001
        return {"checked": False, "error": type(e).__name__}
    return {"checked": True, **dataclasses.asdict(a)}


@router.post("/sessions")
async def start_session(req: StartRequest, x_station: str | None = Header(default=None)) -> dict:
    station = _station(x_station)
    email = req.email.strip().lower()
    if not (req.wait_for_email and not email) and not _EMAIL.fullmatch(email):
        raise HTTPException(400, "invalid email")
    img = _decode(req.image)

    # 1. Local first: photo to disk, request to the spool.
    session_id = uuid.uuid4().hex[:10]
    rel_dir = f"photobooth/{session_id}"
    (settings.media_dir / rel_dir).mkdir(parents=True, exist_ok=True)
    photo_rel = f"{rel_dir}/capture.jpg"
    img.save(settings.media_dir / photo_rel, "JPEG", quality=92)
    inp = PhotoBoothInput(
        session_id=session_id, station=station, photo_path=photo_rel, email=email, wait_for_email=req.wait_for_email,
        consent_text_version=req.consent_text_version, provider=resolve_provider_name(),
        analysis_provider=resolve_analysis_provider(),
        style=settings.photobooth_style if settings.photobooth_style in ("inspired", "photo") else "inspired",
        public_base_url=settings.public_base_url, captured_at=datetime.now(timezone.utc).isoformat(),
        selected_people=req.selected_people)
    workflow_id = wf_id("photobooth", session_id, station)
    inp = await asyncio.to_thread(spool.add, workflow_id, inp)

    # 2. Then try the network. Failure is fine: the spool drainer keeps trying.
    row = spool.get(session_id)
    run_id: str | None = None

    async def start_now(workflow_id: str, inp: PhotoBoothInput) -> None:
        nonlocal run_id  # the processing screen links to this run (see workflow_ui_url)
        run_id = await start_workflow(workflow_id, inp)

    started = bool(row) and await spool.try_start(row, start_now)
    if not started:
        log.warning("photo booth session %s spooled; Temporal unreachable", session_id)
    return {"session_id": session_id, "workflow_id": workflow_id, "spooled": not started, "provider": inp.provider,
            "temporal_ui_url": workflow_ui_url(workflow_id, run_id) if run_id else None}


class RecipientRequest(BaseModel):
    email: str


@router.post("/sessions/{session_id}/recipient")
async def set_recipient(session_id: str, req: RecipientRequest) -> dict:
    if not _SID.fullmatch(session_id):
        raise HTTPException(400, "bad session id")
    email = req.email.strip().lower()
    if not _EMAIL.fullmatch(email):
        raise HTTPException(400, "invalid email")
    row = spool.get(session_id)
    if not row:
        raise HTTPException(404, "unknown session")
    if not row.input.wait_for_email:
        raise HTTPException(409, "session already has a recipient")
    try:
        spool.set_recipient(session_id, email)
    except ValueError as exc:
        raise HTTPException(409, str(exc)) from exc
    try:
        await spool.deliver_recipients(deliver_recipient)
    except Exception:
        log.warning("photo booth recipient queued for session %s", session_id)
    return {"saved": True, "email": email}


@router.get("/sessions/{session_id}")
async def get_session(session_id: str) -> dict:
    if not _SID.match(session_id):
        raise HTTPException(400, "bad session id")
    row = spool.get(session_id)
    if not row:
        raise HTTPException(404, "unknown session")
    base = {"session_id": session_id, "workflow_id": row.workflow_id, "email": row.input.email,
            "temporal_ui_url": workflow_ui_url(row.workflow_id) if row.started_at else None}
    if not row.started_at:
        return {**base, "stage": "spooled", "steps": []}
    try:
        handle = (await asyncio.wait_for(get_client(), 3)).get_workflow_handle(row.workflow_id)
        status, desc = await asyncio.wait_for(asyncio.gather(handle.query(PhotoBoothWorkflow.status),
                                                             handle.describe()), 4)
    except Exception as e:  # noqa: BLE001 - network or worker trouble: the UI shows "we'll email it"
        return {**base, "stage": "unreachable", "steps": [], "error": type(e).__name__}

    out = {**base, **dataclasses.asdict(status), "workflow_status": desc.status.name if desc.status else None,
           "temporal_ui_url": workflow_ui_url(row.workflow_id, desc.run_id)}
    # Overlay live retry info from pending activities (attempt counts, last error).
    steps = {s["key"]: s for s in out["steps"]}
    for pa in desc.raw_description.pending_activities:
        key = re.sub(r"-(soft|fallback)$", "", pa.activity_id)
        step = steps.get(key)
        if not step or step["state"] == "done":
            continue
        step["attempts"] = pa.attempt
        if pa.attempt > 1:
            step["state"] = "retrying"
            step["detail"] = pa.last_failure.message or step["detail"]
    return out
