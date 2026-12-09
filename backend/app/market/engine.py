"""Live market data engine.

The engine produces a continuous tick stream for the two instruments the terminal
trades (XAUUSD, BTCUSD), aggregates those ticks into 1m/5m/15m/1h candles and keeps
a rolling history so a chart can be drawn the moment the app opens.

Data source
-----------
`MARKET_DATA_PROVIDER=simulated` (default) runs a self-contained stochastic feed so
the terminal is fully functional without any third-party key or network access.
The feed is a mean-reverting random walk with slowly rotating trend regimes, which
gives realistic scalping structure (trends, pullbacks, volatility clusters).

Set `MARKET_DATA_PROVIDER=binance` to stream the real BTCUSDT spot price for BTCUSD
(public websocket, no key). Gold has no free public feed, so XAUUSD always uses the
simulated engine. The active source is reported to the UI so a simulated price is
never mistaken for a live one.
"""

from __future__ import annotations

import asyncio
import math
import random
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone

TIMEFRAMES: dict[str, int] = {"1m": 60, "5m": 300, "15m": 900, "1h": 3600}
HISTORY_LEN = {"1m": 480, "5m": 400, "15m": 300, "1h": 240}


@dataclass(frozen=True)
class SymbolSpec:
    symbol: str
    name: str
    digits: int
    point: float
    contract_size: float
    spread: float
    tick_vol: float
    base_price: float
    max_lots: float
    lot_step: float
    accent: str
    blurb: str

    @property
    def min_move(self) -> float:
        return 10 ** (-self.digits)

    def round(self, price: float) -> float:
        return round(price, self.digits)


SYMBOLS: dict[str, SymbolSpec] = {
    "XAUUSD": SymbolSpec(
        symbol="XAUUSD",
        name="Gold / USD",
        digits=2,
        point=0.01,
        contract_size=100.0,
        spread=0.15,
        tick_vol=1.6e-5,
        base_price=2648.40,
        max_lots=5.0,
        lot_step=0.01,
        accent="#F5C24B",
        blurb="Spot gold · 100 oz per lot",
    ),
    "BTCUSD": SymbolSpec(
        symbol="BTCUSD",
        name="Bitcoin / USD",
        digits=1,
        point=0.1,
        contract_size=1.0,
        spread=7.5,
        tick_vol=3.4e-5,
        base_price=96420.0,
        max_lots=2.0,
        lot_step=0.01,
        accent="#F7931A",
        blurb="Bitcoin spot · 1 BTC per lot",
    ),
}


class CandleSeries:
    """Rolling OHLCV series for a single timeframe."""

    __slots__ = ("seconds", "maxlen", "candles")

    def __init__(self, seconds: int, maxlen: int) -> None:
        self.seconds = seconds
        self.maxlen = maxlen
        self.candles: list[dict] = []

    def seed(self, candles: list[dict]) -> None:
        self.candles = candles[-self.maxlen :]

    def push(self, ts: float, price: float, volume: float) -> None:
        bucket = int(ts // self.seconds) * self.seconds
        candles = self.candles
        if not candles or bucket > candles[-1]["t"]:
            candles.append({"t": bucket, "o": price, "h": price, "l": price, "c": price, "v": volume})
            if len(candles) > self.maxlen:
                del candles[0]
            return
        if bucket < candles[-1]["t"]:
            return
        cur = candles[-1]
        if price > cur["h"]:
            cur["h"] = price
        if price < cur["l"]:
            cur["l"] = price
        cur["c"] = price
        cur["v"] += volume

    @property
    def last(self) -> dict | None:
        return self.candles[-1] if self.candles else None


@dataclass
class SymbolState:
    spec: SymbolSpec
    price: float = 0.0
    drift: float = 0.0
    drift_target: float = 0.0
    drift_ticks: int = 0
    spread_mult: float = 1.0
    session_open: float = 0.0
    session_high: float = 0.0
    session_low: float = 0.0
    tick_count: int = 0
    series: dict[str, CandleSeries] = field(default_factory=dict)

    def __post_init__(self) -> None:
        if not self.series:
            self.series = {tf: CandleSeries(secs, HISTORY_LEN[tf]) for tf, secs in TIMEFRAMES.items()}

    @property
    def bid(self) -> float:
        return self.spec.round(self.price - self.spec.spread * self.spread_mult / 2)

    @property
    def ask(self) -> float:
        return self.spec.round(self.price + self.spec.spread * self.spread_mult / 2)

    @property
    def spread(self) -> float:
        return round(self.ask - self.bid, self.spec.digits + 1)


def _synthetic_history(spec: SymbolSpec, end_price: float, n: int, seconds: int, rng: random.Random) -> list[dict]:
    """Build `n` candles ending at `end_price` with a plausible random walk."""
    now = int(time.time())
    last_bucket = int(now // seconds) * seconds
    # per-candle sigma scaled from the tick vol to the candle length
    ticks_per_candle = max(seconds / 0.25, 1)
    sigma = spec.tick_vol * math.sqrt(ticks_per_candle) * 0.85

    closes: list[float] = []
    price = end_price
    # walk backwards, then reverse
    for _ in range(n):
        price = price / math.exp(rng.gauss(0, sigma))
        closes.append(price)
    closes.reverse()
    # normalise so the final close is exactly the live price
    factor = end_price / closes[-1]
    closes = [c * factor for c in closes]

    candles: list[dict] = []
    prev = closes[0]
    for i, close in enumerate(closes):
        open_ = prev
        span = abs(close - open_) + abs(rng.gauss(0, sigma)) * end_price * 0.9
        high = max(open_, close) + span * rng.uniform(0.15, 0.7)
        low = min(open_, close) - span * rng.uniform(0.15, 0.7)
        candles.append(
            {
                "t": last_bucket - (n - 1 - i) * seconds,
                "o": spec.round(open_),
                "h": spec.round(high),
                "l": spec.round(low),
                "c": spec.round(close),
                "v": round(rng.uniform(120, 900) * (1 + abs(close - open_) / max(end_price * sigma, 1e-9) * 0.15), 1),
            }
        )
        prev = close
    return candles


class MarketEngine:
    """Owns price state for every symbol and advances it on each tick."""

    def __init__(self, provider: str = "simulated") -> None:
        self.provider = (provider or "simulated").lower()
        self.rng = random.Random()
        self.states: dict[str, SymbolState] = {}
        self.real_btc_price: float | None = None
        self.real_btc_at: float = 0.0
        self.started_at = time.time()
        self._bootstrap()

    # ------------------------------------------------------------------ setup
    def _bootstrap(self) -> None:
        for spec in SYMBOLS.values():
            state = SymbolState(spec=spec)
            price = spec.round(spec.base_price * (1 + self.rng.uniform(-0.004, 0.004)))
            state.price = price
            state.drift_target = self.rng.gauss(0, spec.tick_vol * 0.18)
            state.drift = state.drift_target
            for tf, secs in TIMEFRAMES.items():
                history = _synthetic_history(spec, price, HISTORY_LEN[tf], secs, self.rng)
                state.series[tf].seed(history)
            state.session_open = state.series["1m"].candles[0]["o"]
            state.session_high = max(c["h"] for c in state.series["1m"].candles)
            state.session_low = min(c["l"] for c in state.series["1m"].candles)
            self.states[spec.symbol] = state

    # ------------------------------------------------------------------- feed
    def ingest_real_btc(self, price: float) -> None:
        """Called by the Binance adapter when a real BTC print arrives."""
        if price > 0:
            self.real_btc_price = price
            self.real_btc_at = time.time()

    def _advance(self, state: SymbolState, dt: float) -> None:
        spec = state.spec
        now = time.time()

        if spec.symbol == "BTCUSD" and self.provider == "binance" and self.real_btc_price:
            if now - self.real_btc_at < 5:
                # blend toward the real print so the chart stays smooth
                state.price = spec.round(state.price + (self.real_btc_price - state.price) * 0.35)
                self._record(state, now, state.price)
                return

        # slowly rotating trend regime
        state.drift_ticks -= 1
        if state.drift_ticks <= 0:
            state.drift_target = self.rng.gauss(0, spec.tick_vol * 0.16)
            state.drift_ticks = self.rng.randint(90, 340)
        state.drift += (state.drift_target - state.drift) * 0.03

        # volatility clustering: the spread widens briefly with activity
        state.spread_mult += (1.0 - state.spread_mult) * 0.02
        if self.rng.random() < 0.0012:
            state.spread_mult = min(state.spread_mult + self.rng.uniform(0.25, 0.9), 2.4)

        shock = self.rng.gauss(0.0, 1.0) * spec.tick_vol
        jump = 0.0
        if self.rng.random() < 0.0015:
            jump = self.rng.gauss(0.0, 1.0) * spec.tick_vol * 9
        ret = state.drift + shock + jump
        state.price = spec.round(max(state.price * math.exp(ret), spec.min_move))
        self._record(state, now, state.price)

    def _record(self, state: SymbolState, ts: float, price: float) -> None:
        state.tick_count += 1
        volume = round(self.rng.uniform(0.4, 6.0), 1)
        for series in state.series.values():
            series.push(ts, price, volume)
        if price > state.session_high:
            state.session_high = price
        if price < state.session_low:
            state.session_low = price

    def tick(self, dt: float = 0.25) -> None:
        for state in self.states.values():
            self._advance(state, dt)

    # ------------------------------------------------------------- accessors
    def state(self, symbol: str) -> SymbolState:
        return self.states[symbol.upper()]

    def price(self, symbol: str) -> float:
        return self.states[symbol.upper()].price

    def candles(self, symbol: str, timeframe: str, limit: int = 300) -> list[dict]:
        state = self.states[symbol.upper()]
        series = state.series.get(timeframe) or state.series["1m"]
        return series.candles[-limit:]

    def symbols_payload(self) -> list[dict]:
        out = []
        for state in self.states.values():
            spec = state.spec
            out.append(
                {
                    "symbol": spec.symbol,
                    "name": spec.name,
                    "blurb": spec.blurb,
                    "digits": spec.digits,
                    "point": spec.point,
                    "contractSize": spec.contract_size,
                    "spread": spec.spread,
                    "maxLots": spec.max_lots,
                    "lotStep": spec.lot_step,
                    "accent": spec.accent,
                    "price": state.price,
                }
            )
        return out

    def source_label(self) -> str:
        if self.provider == "binance" and self.real_btc_price:
            return "simulated · BTC live"
        if self.provider == "binance":
            return "simulated · BTC feed connecting"
        return "simulated"

    def snapshot(self) -> dict:
        now = time.time()
        symbols: dict[str, dict] = {}
        for state in self.states.values():
            spec = state.spec
            change = state.price - state.session_open
            symbols[spec.symbol] = {
                "symbol": spec.symbol,
                "price": state.price,
                "bid": state.bid,
                "ask": state.ask,
                "spread": state.spread,
                "change": round(change, spec.digits),
                "changePct": round(change / state.session_open * 100, 3) if state.session_open else 0.0,
                "sessionOpen": round(state.session_open, spec.digits),
                "sessionHigh": round(state.session_high, spec.digits),
                "sessionLow": round(state.session_low, spec.digits),
                "spreadMult": round(state.spread_mult, 2),
                "spark": [c["c"] for c in state.series["1m"].candles[-60:]],
                "last": {tf: (series.last if (series := state.series[tf]).candles else None) for tf in TIMEFRAMES},
            }
        return {
            "ts": int(now * 1000),
            "serverTime": datetime.now(timezone.utc).isoformat(),
            "uptimeSec": int(now - self.started_at),
            "source": self.source_label(),
            "symbols": symbols,
        }


class BinanceBtcFeed:
    """Optional real BTC spot feed (public websocket, no credentials)."""

    URL = "wss://stream.binance.com:9443/ws/btcusdt@trade"

    def __init__(self, engine: MarketEngine) -> None:
        self.engine = engine
        self.task: asyncio.Task | None = None
        self.last_error: str = ""

    def start(self) -> None:
        if self.engine.provider != "binance":
            return
        self.task = asyncio.create_task(self._run())

    async def _run(self) -> None:
        import json

        import websockets

        while True:
            try:
                async with websockets.connect(self.URL, ping_interval=20) as ws:
                    self.last_error = ""
                    async for raw in ws:
                        try:
                            msg = json.loads(raw)
                            price = float(msg.get("p") or msg.get("c") or 0)
                        except (ValueError, TypeError, AttributeError):
                            continue
                        self.engine.ingest_real_btc(price)
            except asyncio.CancelledError:
                raise
            except Exception as exc:  # pragma: no cover - network dependent
                self.last_error = str(exc)[:200]
                await asyncio.sleep(5)
