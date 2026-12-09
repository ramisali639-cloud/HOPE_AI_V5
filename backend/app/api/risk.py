from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel, Field

from ..market.engine import SYMBOLS
from ..risk.engine import size_position
from ..state import terminal

router = APIRouter(prefix="/api/risk", tags=["risk"])


class LimitsPayload(BaseModel):
    riskPerTradePct: float | None = None
    maxDailyLossPct: float | None = None
    maxPositions: int | None = None
    maxLots: float | None = None


class KillSwitchPayload(BaseModel):
    active: bool


class SizeRequest(BaseModel):
    symbol: str = "XAUUSD"
    side: str = "long"
    sl: float
    riskPct: float | None = Field(default=None, ge=0.01, le=10)


@router.get("")
async def risk_snapshot():
    terminal.refresh_account()
    return {
        "account": terminal.account,
        "limits": terminal.limits.as_dict(),
        "killSwitch": terminal.kill_switch,
        "positions": terminal.positions_payload(),
    }


@router.put("/settings")
async def update_limits(payload: LimitsPayload):
    limits = await terminal.update_limits(payload.model_dump(exclude_none=True))
    return {"limits": limits.as_dict(), "account": terminal.account}


@router.post("/kill-switch")
async def kill_switch(payload: KillSwitchPayload):
    result = await terminal.set_kill_switch(payload.active)
    return {**result, "account": terminal.account}


@router.post("/size")
async def size(payload: SizeRequest):
    symbol = payload.symbol.upper()
    spec = SYMBOLS.get(symbol)
    if spec is None:
        return {"error": f"Unknown symbol {symbol}"}
    terminal.refresh_account()
    price = terminal.market.price(symbol)
    stop_distance = abs(price - payload.sl)
    risk_pct = payload.riskPct if payload.riskPct is not None else terminal.limits.risk_per_trade_pct
    lots = size_position(
        terminal.account["equity"],
        risk_pct,
        stop_distance,
        spec,
        min(terminal.limits.max_lots, spec.max_lots),
    )
    return {
        "symbol": symbol,
        "lots": lots,
        "riskPct": risk_pct,
        "riskUsd": round(stop_distance * spec.contract_size * lots, 2),
        "stopDistance": round(stop_distance, spec.digits),
        "notional": round(lots * spec.contract_size * price, 2),
        "maxLots": min(terminal.limits.max_lots, spec.max_lots),
    }
