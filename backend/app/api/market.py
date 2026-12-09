from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query

from ..market.engine import SYMBOLS, TIMEFRAMES
from ..state import terminal

router = APIRouter(prefix="/api/market", tags=["market"])


@router.get("/snapshot")
async def snapshot():
    return terminal.market.snapshot()


@router.get("/symbols")
async def symbols():
    return {"symbols": terminal.market.symbols_payload(), "timeframes": list(TIMEFRAMES)}


@router.get("/candles")
async def candles(
    symbol: str = Query("XAUUSD"),
    timeframe: str = Query("1m"),
    limit: int = Query(300, ge=20, le=480),
):
    symbol = symbol.upper()
    if symbol not in SYMBOLS:
        raise HTTPException(status_code=404, detail=f"Unknown symbol {symbol}")
    if timeframe not in TIMEFRAMES:
        raise HTTPException(status_code=400, detail=f"Unsupported timeframe {timeframe}")
    data = await terminal.candles(symbol, timeframe, limit)
    return {"symbol": symbol, "timeframe": timeframe, "candles": data}
