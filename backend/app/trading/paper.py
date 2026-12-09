"""Paper broker: fills orders at the live bid/ask and manages open positions."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy.ext.asyncio import AsyncSession

from ..market.engine import SYMBOLS, MarketEngine, SymbolState
from ..models import Trade
from ..risk.engine import position_pnl


def _now() -> datetime:
    return datetime.now(timezone.utc)


class PaperBroker:
    """A deterministic fill simulator — no money ever leaves the sandbox."""

    def entry_price(self, state: SymbolState, side: str) -> float:
        return state.ask if side == "long" else state.bid

    def exit_price(self, state: SymbolState, side: str) -> float:
        return state.bid if side == "long" else state.ask

    async def open_position(
        self,
        session: AsyncSession,
        market: MarketEngine,
        *,
        symbol: str,
        side: str,
        lots: float,
        sl: float | None,
        tp: float | None,
        source: str,
        mode: str = "paper",
    ) -> Trade:
        spec = SYMBOLS[symbol]
        state = market.state(symbol)
        entry = self.entry_price(state, side)
        trade = Trade(
            symbol=symbol,
            side=side,
            lots=round(lots, 2),
            entry_price=spec.round(entry),
            sl=spec.round(sl) if sl is not None else None,
            tp=spec.round(tp) if tp is not None else None,
            status="open",
            mode=mode,
            source=source,
            opened_at=_now(),
        )
        session.add(trade)
        await session.commit()
        await session.refresh(trade)
        return trade

    async def close_position(
        self,
        session: AsyncSession,
        market: MarketEngine,
        trade_id: int,
        *,
        price: float | None = None,
        reason: str = "manual",
    ) -> Trade:
        trade = await session.get(Trade, trade_id)
        if trade is None:
            raise LookupError(f"Trade {trade_id} not found")
        spec = SYMBOLS[trade.symbol]
        state = market.state(trade.symbol)
        exit_px = spec.round(price if price is not None else self.exit_price(state, trade.side))
        trade.exit_price = exit_px
        trade.pnl = round(position_pnl(trade.side, trade.entry_price, trade.lots, exit_px, spec), 2)
        trade.status = "closed"
        trade.close_reason = reason
        trade.closed_at = _now()
        await session.commit()
        return trade

    async def check_stops(self, session: AsyncSession, market: MarketEngine, trades: list[Trade]) -> list[Trade]:
        """Close any position whose stop loss or take profit has been touched."""
        closed: list[Trade] = []
        for trade in trades:
            state = market.state(trade.symbol)
            price = self.exit_price(state, trade.side)
            hit_price: float | None = None
            reason = ""
            if trade.sl is not None:
                if trade.side == "long" and price <= trade.sl:
                    hit_price, reason = trade.sl, "stop_loss"
                elif trade.side == "short" and price >= trade.sl:
                    hit_price, reason = trade.sl, "stop_loss"
            if hit_price is None and trade.tp is not None:
                if trade.side == "long" and price >= trade.tp:
                    hit_price, reason = trade.tp, "take_profit"
                elif trade.side == "short" and price <= trade.tp:
                    hit_price, reason = trade.tp, "take_profit"
            if hit_price is not None:
                closed.append(
                    await self.close_position(session, market, trade.id, price=hit_price, reason=reason)
                )
        return closed
