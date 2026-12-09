from __future__ import annotations

from fastapi import APIRouter, Query

from ..state import terminal

router = APIRouter(prefix="/api/signals", tags=["signals"])


@router.get("/live")
async def live_signals():
    return {"signals": terminal.signals.snapshot(), "feed": list(terminal.signal_feed)[:12]}


@router.get("")
async def history(symbol: str | None = Query(None), limit: int = Query(20, ge=1, le=100)):
    return {"signals": await terminal.signal_history(symbol, limit)}
