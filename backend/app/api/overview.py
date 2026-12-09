from __future__ import annotations

import time

from fastapi import APIRouter

from ..config import settings
from ..state import terminal

router = APIRouter(prefix="/api", tags=["overview"])


@router.get("/overview")
async def overview():
    terminal.refresh_account()
    return {
        "app": {
            "name": settings.app_name,
            "version": settings.version,
            "environment": settings.environment,
            "uptimeSec": int(time.time() - terminal.market.started_at),
            "source": terminal.market.source_label(),
            "ws": "/ws/stream",
        },
        "symbols": terminal.market.symbols_payload(),
        "market": terminal.market.snapshot(),
        "signals": terminal.signals.snapshot(),
        "account": terminal.account,
        "positions": terminal.positions_payload(),
        "limits": terminal.limits.as_dict(),
        "gates": terminal.gates(),
        "mt5": terminal.mt5.cached(),
        "feed": list(terminal.signal_feed)[:10],
        "equityCurve": await terminal.equity_curve(160),
        "trades": await terminal.history(30),
    }
