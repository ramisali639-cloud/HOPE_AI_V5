"""The terminal: one long-lived object that owns every live subsystem."""

from __future__ import annotations

import asyncio
import contextlib
import time
from collections import deque
from datetime import timezone
from typing import Any

from .config import settings
from .db import session_scope
from .market.engine import SYMBOLS, BinanceBtcFeed, MarketEngine
from .models import EquityPoint, SignalRecord, Trade
from .risk import engine as risk
from .risk.engine import RiskLimits
from .signals.engine import SignalEngine
from .store import (
    balance as db_balance,
    closed_trades,
    ensure_defaults,
    equity_series,
    kv,
    open_trades,
    realized_pnl,
    set_kv,
    signals_for,
    today_key,
)
from .trading.mt5 import Mt5Bridge
from .trading.paper import PaperBroker

MAX_FEED = 40


def _iso(value) -> str:
    """Serialise a stored datetime, assuming UTC when the driver drops the tz."""
    if not value:
        return ""
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value.isoformat()


class Terminal:
    def __init__(self) -> None:
        self.market = MarketEngine(settings.market_data_provider)
        self.signals = SignalEngine()
        self.broker = PaperBroker()
        self.mt5 = Mt5Bridge()

        self.limits = RiskLimits()
        self.kill_switch = False
        self.live_armed = False
        self.live_armed_at = ""

        self.balance = settings.starting_equity
        self.realized = 0.0
        self.open_positions: list[Trade] = []
        self.peak_equity = settings.starting_equity
        self.day_start_equity = settings.starting_equity
        self.day_key = today_key()
        self.account: dict[str, Any] = {}

        self.signal_feed: deque[dict] = deque(maxlen=MAX_FEED)
        self.equity_mem: deque[dict] = deque(maxlen=600)
        self._last_emit: dict[str, tuple[str, float, float]] = {}
        self._subs: set[asyncio.Queue] = set()
        self._task: asyncio.Task | None = None
        self._btc_feed: BinanceBtcFeed | None = None
        self._persist_at = 0.0
        self._mt5_at = 0.0
        self._signal_at = 0.0
        self._dirty_meta = False

    # --------------------------------------------------------------- lifecycle
    async def load(self) -> None:
        async with session_scope() as session:
            await ensure_defaults(session)
            data = await kv(session)
            self.limits = RiskLimits(
                risk_per_trade_pct=float(data.get("risk_per_trade_pct") or 0.35),
                max_daily_loss_pct=float(data.get("max_daily_loss_pct") or 2.0),
                max_positions=int(data.get("max_positions") or 3),
                max_lots=float(data.get("max_lots") or 2.0),
            )
            self.kill_switch = data.get("kill_switch") == "1"
            self.live_armed = data.get("live_armed") == "1" and settings.live_trading_enabled
            self.live_armed_at = data.get("live_armed_at") or ""

            self.realized = await realized_pnl(session)
            self.balance = settings.starting_equity + self.realized
            self.open_positions = await open_trades(session)
            self.day_key = data.get("day_key") or today_key()
            self.day_start_equity = float(data.get("day_start_equity") or self.balance)
            self.peak_equity = float(data.get("peak_equity") or self.balance)
            for point in await equity_series(session, 400):
                self.equity_mem.append(
                    {"t": point.ts.isoformat(), "equity": point.equity, "balance": point.balance}
                )
            for record in reversed(await signals_for(session, None, MAX_FEED)):
                self.signal_feed.append(self._record_to_dict(record))
            if not self.equity_mem:
                session.add(EquityPoint(equity=self.balance, balance=self.balance))
                await session.commit()

        self.refresh_account()
        for symbol in self.market.states:
            self.signals.analyze(self.market.state(symbol))

    async def start(self) -> None:
        self._task = asyncio.create_task(self._loop())
        if settings.market_data_provider == "binance":
            self._btc_feed = BinanceBtcFeed(self.market)
            self._btc_feed.start()

    async def stop(self) -> None:
        for task in (self._task, self._btc_feed.task if self._btc_feed else None):
            if task:
                task.cancel()
                with contextlib.suppress(asyncio.CancelledError, Exception):
                    await task

    # ------------------------------------------------------------------- loop
    async def _loop(self) -> None:
        interval = max(settings.tick_interval_ms, 100) / 1000.0
        while True:
            started = time.perf_counter()
            try:
                self.market.tick(interval)
                await self._on_tick()
                payload = self.snapshot()
                self.publish(payload)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # pragma: no cover - keep the feed alive
                print(f"[terminal] tick error: {exc!r}")
            elapsed = time.perf_counter() - started
            await asyncio.sleep(max(0.0, interval - elapsed))

    async def _on_tick(self) -> None:
        now = time.time()
        if self.open_positions:
            async with session_scope() as session:
                closed = await self.broker.check_stops(session, self.market, self.open_positions)
                if closed:
                    ids = {t.id for t in closed}
                    self.open_positions = [t for t in self.open_positions if t.id not in ids]
                    self.realized = await realized_pnl(session)
                    self.balance = settings.starting_equity + self.realized

        self.refresh_account()

        if now - self._signal_at >= settings.signal_refresh_ms / 1000.0:
            self._signal_at = now
            for symbol in self.market.states:
                self.signals.analyze(self.market.state(symbol))
            await self._maybe_emit()

        if now - self._mt5_at >= 5.0:
            self._mt5_at = now
            await self.mt5.refresh()

        if now - self._persist_at >= 15.0:
            self._persist_at = now
            await self._persist_equity()

    async def _persist_equity(self) -> None:
        await self.ensure_day()
        point = {"t": time.time(), "equity": self.account["equity"], "balance": self.account["balance"]}
        self.equity_mem.append(
            {"t": time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime(point["t"])), "equity": point["equity"], "balance": point["balance"]}
        )
        async with session_scope() as session:
            session.add(EquityPoint(equity=point["equity"], balance=point["balance"]))
            await session.commit()
            if self._dirty_meta:
                await set_kv(session, "peak_equity", f"{self.peak_equity:.2f}")
                self._dirty_meta = False

    async def _maybe_emit(self) -> None:
        now = time.time()
        for symbol, signal in self.signals.latest.items():
            if signal.direction == "NEUTRAL" or signal.confidence < 55:
                continue
            previous = self._last_emit.get(symbol)
            if previous and previous[0] == signal.direction and now - previous[2] < 90:
                continue
            if previous and previous[0] == signal.direction and abs(previous[1] - signal.confidence) < 8:
                continue
            self._last_emit[symbol] = (signal.direction, signal.confidence, now)
            entry = {
                "id": f"{symbol}-{int(now * 1000)}",
                "ts": int(now * 1000),
                "symbol": symbol,
                "direction": signal.direction,
                "confidence": signal.confidence,
                "entry": signal.entry,
                "sl": signal.sl,
                "tp1": signal.tp1,
                "tp2": signal.tp2,
                "regime": signal.regime,
                "rationale": signal.rationale,
                "source": "live",
            }
            self.signal_feed.appendleft(entry)
            async with session_scope() as session:
                session.add(
                    SignalRecord(
                        symbol=symbol,
                        direction=signal.direction,
                        confidence=signal.confidence,
                        entry=signal.entry,
                        sl=signal.sl,
                        tp1=signal.tp1,
                        tp2=signal.tp2,
                        regime=signal.regime,
                        rationale=str(signal.rationale),
                    )
                )
                await session.commit()

    # ----------------------------------------------------------------- account
    def _pos_dict(self, trade: Trade) -> dict:
        spec = SYMBOLS[trade.symbol]
        mark = self.market.price(trade.symbol)
        pnl = risk.position_pnl(trade.side, trade.entry_price, trade.lots, mark, spec)
        risk_usd = risk.position_risk(trade.side, trade.entry_price, trade.sl, trade.lots, spec)
        return {
            "id": trade.id,
            "symbol": trade.symbol,
            "side": trade.side,
            "lots": trade.lots,
            "entryPrice": trade.entry_price,
            "sl": trade.sl,
            "tp": trade.tp,
            "mark": spec.round(mark),
            "pnl": round(pnl, 2),
            "pnlPct": round(pnl / max(self.account.get("equity", 1.0), 1e-9) * 100, 3),
            "riskUsd": round(risk_usd, 2),
            "source": trade.source,
            "mode": trade.mode,
            "openedAt": _iso(trade.opened_at),
        }

    def refresh_account(self) -> None:
        positions = [self._pos_dict(t) for t in self.open_positions]
        marks = {symbol: self.market.price(symbol) for symbol in self.market.states}
        self.account = risk.build_snapshot(
            balance=self.balance,
            starting_equity=settings.starting_equity,
            positions=positions,
            marks=marks,
            limits=self.limits,
            day_start_equity=self.day_start_equity,
            peak_equity=self.peak_equity,
            leverage=settings.account_leverage,
            kill_switch=self.kill_switch,
        )
        if self.account["equity"] > self.peak_equity + 0.01:
            self.peak_equity = self.account["equity"]
            self._dirty_meta = True

    def positions_payload(self) -> list[dict]:
        return [self._pos_dict(t) for t in self.open_positions]

    # ------------------------------------------------------------------- gates
    def gates(self) -> dict:
        bridge = self.mt5.cached()
        server_ok = settings.live_trading_enabled
        bridge_ok = bool(settings.mt5_bridge_url) and bool(bridge.get("connected"))
        armed = self.live_armed
        live = server_ok and bridge_ok and armed
        if not server_ok:
            reason = "Live trading is disabled on the server (LIVE_TRADING_ENABLED is off)."
        elif not bridge_ok:
            reason = "Live trading needs a connected MT5 bridge."
        elif not armed:
            reason = "MT5 bridge ready — arming in the terminal is still required."
        else:
            reason = "Live routing armed."
        return {
            "serverLiveEnabled": server_ok,
            "bridgeConfigured": bool(settings.mt5_bridge_url),
            "bridgeConnected": bool(bridge.get("connected")),
            "armed": armed,
            "liveActive": live,
            "mode": "live" if live else "paper",
            "reason": reason,
            "armedAt": self.live_armed_at,
        }

    # ----------------------------------------------------------------- payload
    def snapshot(self) -> dict:
        market = self.market.snapshot()
        return {
            "type": "stream",
            "market": market,
            "signals": self.signals.snapshot(),
            "account": self.account,
            "positions": self.positions_payload(),
            "feed": list(self.signal_feed)[:8],
            "mt5": self.mt5.cached(),
            "gates": self.gates(),
            "limits": self.limits.as_dict(),
            "killSwitch": self.kill_switch,
            "equityCurve": list(self.equity_mem)[-120:],
            "symbols": self.market.symbols_payload(),
        }

    # ------------------------------------------------------------- subscribers
    def subscribe(self) -> asyncio.Queue:
        queue: asyncio.Queue = asyncio.Queue(maxsize=4)
        self._subs.add(queue)
        return queue

    def unsubscribe(self, queue: asyncio.Queue) -> None:
        self._subs.discard(queue)

    def publish(self, payload: dict) -> None:
        for queue in list(self._subs):
            if queue.full():
                with contextlib.suppress(asyncio.QueueEmpty):
                    queue.get_nowait()
            with contextlib.suppress(asyncio.QueueFull):
                queue.put_nowait(payload)

    # ----------------------------------------------------------------- actions
    async def place_order(
        self,
        *,
        symbol: str,
        side: str,
        lots: float,
        sl: float | None,
        tp: float | None,
        source: str = "manual",
        request_live: bool = False,
    ) -> tuple[bool, dict]:
        symbol = symbol.upper()
        side = side.lower()
        if symbol not in SYMBOLS:
            return False, {"errors": [f"Unknown symbol {symbol}"], "code": "bad_request"}
        if side not in ("long", "short"):
            return False, {"errors": ["Side must be long or short"], "code": "bad_request"}

        gates = self.gates()
        if request_live and not gates["liveActive"]:
            return False, {"errors": [gates["reason"]], "code": "live_locked"}

        self.refresh_account()
        existing = [p for p in self.positions_payload()]
        errors = risk.validate_order(
            symbol=symbol,
            side=side,
            lots=lots,
            entry=self.market.state(symbol).ask if side == "long" else self.market.state(symbol).bid,
            sl=sl,
            tp=tp,
            limits=self.limits,
            snapshot=self.account,
            kill_switch=self.kill_switch,
            existing=existing,
        )
        if errors:
            return False, {"errors": errors, "code": "rejected"}

        if request_live:
            payload = {
                "symbol": symbol,
                "side": side,
                "volume": round(lots, 2),
                "sl": sl,
                "tp": tp,
                "comment": "HOPE AI V5",
            }
            try:
                result = await self.mt5.place_order(payload)
            except Exception as exc:  # pragma: no cover - depends on bridge
                return False, {"errors": [f"MT5 bridge rejected the order: {exc}"], "code": "bridge_error"}
            return True, {"routed": "live", "broker": result}

        async with session_scope() as session:
            trade = await self.broker.open_position(
                session,
                self.market,
                symbol=symbol,
                side=side,
                lots=lots,
                sl=sl,
                tp=tp,
                source=source,
                mode="paper",
            )
        self.open_positions.append(trade)
        self.refresh_account()
        return True, {"routed": "paper", "position": self._pos_dict(trade)}

    async def close_order(self, trade_id: int, reason: str = "manual") -> tuple[bool, dict]:
        trade = next((t for t in self.open_positions if t.id == trade_id), None)
        if trade is None:
            return False, {"errors": ["Position not found"], "code": "not_found"}
        async with session_scope() as session:
            closed = await self.broker.close_position(session, self.market, trade_id, reason=reason)
            self.realized = await realized_pnl(session)
            self.balance = settings.starting_equity + self.realized
        self.open_positions = [t for t in self.open_positions if t.id != trade_id]
        self.refresh_account()
        return True, {"closed": self._trade_dict(closed)}

    async def close_all(self, reason: str = "kill_switch") -> int:
        count = 0
        for trade in list(self.open_positions):
            ok, _ = await self.close_order(trade.id, reason=reason)
            count += 1 if ok else 0
        return count

    def _trade_dict(self, trade: Trade) -> dict:
        return {
            "id": trade.id,
            "symbol": trade.symbol,
            "side": trade.side,
            "lots": trade.lots,
            "entryPrice": trade.entry_price,
            "exitPrice": trade.exit_price,
            "sl": trade.sl,
            "tp": trade.tp,
            "pnl": trade.pnl,
            "status": trade.status,
            "mode": trade.mode,
            "source": trade.source,
            "closeReason": trade.close_reason,
            "openedAt": _iso(trade.opened_at),
            "closedAt": _iso(trade.closed_at),
        }

    async def history(self, limit: int = 50) -> list[dict]:
        async with session_scope() as session:
            return [self._trade_dict(t) for t in await closed_trades(session, limit)]

    async def update_limits(self, payload: dict) -> RiskLimits:
        limits = RiskLimits(
            risk_per_trade_pct=float(payload.get("riskPerTradePct", self.limits.risk_per_trade_pct)),
            max_daily_loss_pct=float(payload.get("maxDailyLossPct", self.limits.max_daily_loss_pct)),
            max_positions=int(payload.get("maxPositions", self.limits.max_positions)),
            max_lots=float(payload.get("maxLots", self.limits.max_lots)),
        )
        limits.risk_per_trade_pct = max(0.05, min(5.0, limits.risk_per_trade_pct))
        limits.max_daily_loss_pct = max(0.2, min(20.0, limits.max_daily_loss_pct))
        limits.max_positions = max(1, min(10, limits.max_positions))
        limits.max_lots = max(0.01, min(20.0, limits.max_lots))
        self.limits = limits
        async with session_scope() as session:
            await set_kv(session, "risk_per_trade_pct", f"{limits.risk_per_trade_pct}")
            await set_kv(session, "max_daily_loss_pct", f"{limits.max_daily_loss_pct}")
            await set_kv(session, "max_positions", str(limits.max_positions))
            await set_kv(session, "max_lots", f"{limits.max_lots}")
        self.refresh_account()
        return limits

    async def set_kill_switch(self, active: bool) -> dict:
        self.kill_switch = active
        async with session_scope() as session:
            await set_kv(session, "kill_switch", "1" if active else "0")
        if active:
            await self.close_all("kill_switch")
        self.refresh_account()
        return {"killSwitch": active, "positions": self.positions_payload()}

    async def set_live_armed(self, armed: bool) -> tuple[bool, dict]:
        if armed and not settings.live_trading_enabled:
            return False, {"errors": [self.gates()["reason"]], "code": "live_locked"}
        if armed and not (settings.mt5_bridge_url and self.mt5.cached().get("connected")):
            return False, {"errors": [self.gates()["reason"]], "code": "live_locked"}
        self.live_armed = armed
        self.live_armed_at = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()) if armed else ""
        async with session_scope() as session:
            await set_kv(session, "live_armed", "1" if armed else "0")
            await set_kv(session, "live_armed_at", self.live_armed_at)
        return True, {"gates": self.gates()}

    # ------------------------------------------------------------- read helpers
    async def candles(self, symbol: str, timeframe: str, limit: int) -> list[dict]:
        return self.market.candles(symbol, timeframe, limit)

    async def signal_history(self, symbol: str | None, limit: int) -> list[dict]:
        async with session_scope() as session:
            return [self._record_to_dict(r) for r in await signals_for(session, symbol, limit)]

    def _record_to_dict(self, record: SignalRecord) -> dict:
        return {
            "id": f"db-{record.id}",
            "ts": int((record.ts if record.ts.tzinfo else record.ts.replace(tzinfo=timezone.utc)).timestamp() * 1000),
            "symbol": record.symbol,
            "direction": record.direction,
            "confidence": record.confidence,
            "entry": record.entry,
            "sl": record.sl,
            "tp1": record.tp1,
            "tp2": record.tp2,
            "regime": record.regime,
            "rationale": [],
            "source": "history",
        }

    async def equity_curve(self, limit: int = 200) -> list[dict]:
        async with session_scope() as session:
            rows = await equity_series(session, limit)
        curve = [{"t": p.ts.isoformat(), "equity": p.equity, "balance": p.balance} for p in rows]
        if self.account:
            curve.append(
                {
                    "t": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                    "equity": self.account["equity"],
                    "balance": self.account["balance"],
                }
            )
        return curve

    async def ensure_day(self) -> None:
        key = today_key()
        if key == self.day_key:
            return
        self.day_key = key
        self.day_start_equity = self.account.get("equity", self.balance)
        async with session_scope() as session:
            await set_kv(session, "day_key", key)
            await set_kv(session, "day_start_equity", f"{self.day_start_equity:.2f}")


terminal = Terminal()
