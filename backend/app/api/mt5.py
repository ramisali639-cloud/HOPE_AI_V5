from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel

from ..state import terminal

router = APIRouter(prefix="/api/mt5", tags=["mt5"])

ARM_PHRASE = "ENABLE LIVE TRADING"


class ArmRequest(BaseModel):
    armed: bool
    confirm: str = ""


@router.get("/status")
async def status():
    info = await terminal.mt5.refresh()
    return {"mt5": info, "gates": terminal.gates()}


@router.post("/arm")
async def arm(payload: ArmRequest):
    if payload.armed and payload.confirm.strip().upper() != ARM_PHRASE:
        return {"ok": False, "errors": [f'Type "{ARM_PHRASE}" to arm live routing.'], "gates": terminal.gates()}
    ok, result = await terminal.set_live_armed(payload.armed)
    return {"ok": ok, **result}
