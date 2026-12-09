"""Small helpers around the persisted key/value settings and trade tables."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .config import settings
from .models import EquityPoint, Setting, SignalRecord, Trade

DEFAULT_KV: dict[str, str] = {
    "risk_per_trade_pct": "0.35",
    "max_daily_loss_pct": "2.0",
    "max_positions": "3",
    "max_lots": "2.0",
    "kill_switch": "0",
    "live_armed": "0",
    "live_armed_at": "",
    "day_key": "",
    "day_start_equity": "",
    "peak_equity": "",
}


def today_key() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d")


async def kv(session: AsyncSession) -> dict[str, str]:
    rows = (await session.execute(select(Setting))).scalars().all()
    data = {r.key: r.value for r in rows}
    return {**DEFAULT_KV, **data}


async def set_kv(session: AsyncSession, key: str, value: str) -> None:
    row = await session.get(Setting, key)
    if row is None:
        session.add(Setting(key=key, value=value))
    else:
        row.value = value
    await session.commit()


async def ensure_defaults(session: AsyncSession) -> None:
    rows = (await session.execute(select(Setting))).scalars().all()
    existing = {r.key for r in rows}
    added = False
    for key, value in DEFAULT_KV.items():
        if key not in existing:
            session.add(Setting(key=key, value=value))
            added = True
    if added:
        await session.commit()


async def realized_pnl(session: AsyncSession) -> float:
    rows = (
        await session.execute(select(Trade.pnl).where(Trade.status == "closed"))
    ).scalars().all()
    return float(sum(rows or []))


async def balance(session: AsyncSession) -> float:
    return settings.starting_equity + await realized_pnl(session)


async def open_trades(session: AsyncSession) -> list[Trade]:
    rows = (
        await session.execute(select(Trade).where(Trade.status == "open").order_by(Trade.opened_at))
    ).scalars().all()
    return list(rows)


async def closed_trades(session: AsyncSession, limit: int = 50) -> list[Trade]:
    rows = (
        await session.execute(
            select(Trade).where(Trade.status == "closed").order_by(Trade.closed_at.desc()).limit(limit)
        )
    ).scalars().all()
    return list(rows)


async def equity_series(session: AsyncSession, limit: int = 240) -> list[EquityPoint]:
    rows = (
        await session.execute(select(EquityPoint).order_by(EquityPoint.ts.desc()).limit(limit))
    ).scalars().all()
    return list(reversed(rows))


async def signals_for(session: AsyncSession, symbol: str | None, limit: int = 20) -> list[SignalRecord]:
    stmt = select(SignalRecord).order_by(SignalRecord.ts.desc()).limit(limit)
    if symbol:
        stmt = (
            select(SignalRecord)
            .where(SignalRecord.symbol == symbol.upper())
            .order_by(SignalRecord.ts.desc())
            .limit(limit)
        )
    rows = (await session.execute(stmt)).scalars().all()
    return list(rows)
