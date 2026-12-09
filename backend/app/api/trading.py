from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from ..state import terminal

router = APIRouter(prefix="/api", tags=["trading"])


class OrderRequest(BaseModel):
    symbol: str = "XAUUSD"
    side: str = "long"
    lots: float = Field(gt=0)
    sl: float | None = None
    tp: float | None = None
    source: str = "manual"
    mode: str = "paper"


@router.post("/orders")
async def create_order(payload: OrderRequest):
    ok, result = await terminal.place_order(
        symbol=payload.symbol,
        side=payload.side,
        lots=payload.lots,
        sl=payload.sl,
        tp=payload.tp,
        source=payload.source,
        request_live=payload.mode == "live",
    )
    return {"ok": ok, **result}


@router.get("/positions")
async def positions():
    terminal.refresh_account()
    return {"positions": terminal.positions_payload(), "account": terminal.account}


@router.post("/positions/{trade_id}/close")
async def close_position(trade_id: int):
    ok, result = await terminal.close_order(trade_id)
    if not ok:
        raise HTTPException(status_code=404, detail=result["errors"][0])
    return {"ok": True, **result, "account": terminal.account}


@router.post("/positions/close-all")
async def close_all():
    count = await terminal.close_all("manual")
    return {"ok": True, "closed": count, "account": terminal.account}


@router.get("/trades")
async def trades(limit: int = Query(50, ge=1, le=200)):
    return {"trades": await terminal.history(limit)}


@router.get("/equity")
async def equity(limit: int = Query(200, ge=10, le=600)):
    return {"curve": await terminal.equity_curve(limit)}
