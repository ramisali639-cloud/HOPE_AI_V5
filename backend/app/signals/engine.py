"""HOPE AI V5 signal engine.

Four specialist agents each look at the same 1-minute tape from a different angle
and vote between -1 (strong short) and +1 (strong long). A risk agent then audits
the setup and can veto it. The votes are combined into a weighted consensus that
produces a direction, a confidence score and an ATR-based trade plan.

Everything here is deterministic arithmetic over the candle series the market
engine publishes — no external model call, so the terminal works offline and every
signal can be explained line by line in the UI.
"""

from __future__ import annotations

import math
import time
from dataclasses import dataclass, field

from ..market import indicators as ta
from ..market.engine import SymbolState

WEIGHTS = {"trend": 1.35, "momentum": 1.0, "volatility": 0.75, "structure": 1.05}
DECISION_THRESHOLD = 0.17


@dataclass
class AgentVote:
    key: str
    name: str
    vote: float
    weight: float
    note: str

    def as_dict(self) -> dict:
        return {
            "key": self.key,
            "name": self.name,
            "vote": round(self.vote, 3),
            "weight": self.weight,
            "note": self.note,
        }


@dataclass
class Signal:
    symbol: str
    direction: str
    score: float
    confidence: int
    entry: float
    sl: float
    tp1: float
    tp2: float
    rr: float
    atr: float
    regime: str
    agents: list[AgentVote] = field(default_factory=list)
    rationale: list[str] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    levels: dict = field(default_factory=dict)
    invalidation: str = ""
    metrics: dict = field(default_factory=dict)
    ts: int = 0

    def as_dict(self) -> dict:
        return {
            "symbol": self.symbol,
            "direction": self.direction,
            "score": round(self.score, 3),
            "confidence": self.confidence,
            "entry": self.entry,
            "sl": self.sl,
            "tp1": self.tp1,
            "tp2": self.tp2,
            "rr": self.rr,
            "atr": self.atr,
            "regime": self.regime,
            "agents": [a.as_dict() for a in self.agents],
            "rationale": self.rationale,
            "warnings": self.warnings,
            "levels": self.levels,
            "invalidation": self.invalidation,
            "metrics": self.metrics,
            "ts": self.ts,
        }


def _clamp(v: float, lo: float = -1.0, hi: float = 1.0) -> float:
    return max(lo, min(hi, v))


def _swings(highs: list[float], lows: list[float], lookback: int = 4) -> tuple[list[float], list[float]]:
    sh: list[float] = []
    sl: list[float] = []
    for i in range(lookback, len(highs) - lookback):
        window_h = highs[i - lookback : i + lookback + 1]
        if highs[i] == max(window_h):
            sh.append(highs[i])
        window_l = lows[i - lookback : i + lookback + 1]
        if lows[i] == min(window_l):
            sl.append(lows[i])
    return sh, sl


class SignalEngine:
    def __init__(self) -> None:
        self.latest: dict[str, Signal] = {}

    # ------------------------------------------------------------------ core
    def analyze(self, state: SymbolState) -> Signal:
        spec = state.spec
        candles = state.series["1m"].candles[-320:]
        if len(candles) < 60:
            return self._flat(state, "warming up")

        closes = [c["c"] for c in candles]
        highs = [c["h"] for c in candles]
        lows = [c["l"] for c in candles]
        vols = [c["v"] for c in candles]
        price = closes[-1]

        ema9 = ta.ema(closes, 9)
        ema21 = ta.ema(closes, 21)
        ema50 = ta.ema(closes, 50)
        ema200 = ta.ema(closes, 200)
        rsi = ta.rsi(closes, 14)
        macd_line, macd_sig, macd_hist = ta.macd(closes)
        atr = ta.atr(highs, lows, closes, 14)
        bb_up, bb_mid, bb_lo = ta.bollinger(closes, 20, 2.0)
        widths = [(u - l) / m if m else 0.0 for u, l, m in zip(bb_up, bb_lo, bb_mid)]

        atr_now = atr[-1] or (price * 1e-4)
        atr_pct = atr_now / price
        rsi_now = rsi[-1]
        hist_now = macd_hist[-1]
        spread = state.ask - state.bid

        # 5m context for confirmation
        c5 = state.series["5m"].candles[-120:]
        trend5 = 0.0
        if len(c5) > 30:
            cl5 = [c["c"] for c in c5]
            e21_5 = ta.ema(cl5, 21)[-1]
            e50_5 = ta.ema(cl5, 50)[-1] if len(cl5) >= 50 else ta.ema(cl5, 21)[-1]
            atr5 = ta.atr([c["h"] for c in c5], [c["l"] for c in c5], cl5, 14)[-1] or atr_now
            trend5 = _clamp((e21_5 - e50_5) / (atr5 * 1.5))

        # ------------------------------------------------------------ agents
        ema_gap = (ema21[-1] - ema50[-1]) / max(atr_now, 1e-9)
        above_200 = 1.0 if price > ema200[-1] else -1.0
        trend_vote = _clamp(0.72 * _clamp(ema_gap / 2.2) + 0.28 * above_200)
        trend_note = (
            f"EMA21 {'above' if ema_gap > 0 else 'below'} EMA50 by {abs(ema_gap):.2f} ATR; "
            f"price {'above' if above_200 > 0 else 'below'} the 200 EMA"
        )

        rsi_norm = _clamp((rsi_now - 50.0) / 42.0)
        hist_norm = _clamp(hist_now / max(atr_now * 0.22, 1e-9))
        momentum_vote = _clamp(0.45 * rsi_norm + 0.55 * hist_norm)
        momentum_note = f"RSI {rsi_now:.1f} · MACD histogram {'positive' if hist_now > 0 else 'negative'}"

        recent_widths = widths[-120:] or widths
        width_rank = ta.percentile_rank(recent_widths, widths[-1])
        if width_rank > 68:
            regime = "expansion"
            vol_vote = _clamp(math.copysign(0.6, ema_gap if ema_gap else 1.0))
            vol_note = "Bollinger width expanding — momentum continuation favoured"
        elif width_rank < 32:
            regime = "compression"
            vol_vote = 0.0
            vol_note = "Volatility squeeze — waiting for the breakout to pick a side"
        else:
            regime = "normal"
            vol_vote = _clamp(math.copysign(0.22, ema_gap if ema_gap else 1.0))
            vol_note = "Volatility near its recent average"

        swing_highs, swing_lows = _swings(highs[:-1], lows[:-1], 4)
        range_high = max(highs[-40:-1])
        range_low = min(lows[-40:-1])
        mid = (range_high + range_low) / 2
        half = max((range_high - range_low) / 2, 1e-9)
        if price > range_high:
            structure_vote = 0.85
            structure_note = "Price breaking the 40-bar high — continuation setup"
        elif price < range_low:
            structure_vote = -0.85
            structure_note = "Price breaking the 40-bar low — continuation setup"
        else:
            structure_vote = _clamp((price - mid) / half) * 0.45
            structure_note = "Price inside the recent range — leaning to the nearer edge"
        if len(swing_highs) >= 2 and len(swing_lows) >= 2:
            if swing_highs[-1] > swing_highs[-2] and swing_lows[-1] > swing_lows[-2]:
                structure_vote = _clamp(structure_vote + 0.25)
                structure_note += "; higher highs and higher lows"
            elif swing_highs[-1] < swing_highs[-2] and swing_lows[-1] < swing_lows[-2]:
                structure_vote = _clamp(structure_vote - 0.25)
                structure_note += "; lower highs and lower lows"

        agents = [
            AgentVote("trend", "Trend Agent", trend_vote, WEIGHTS["trend"], trend_note),
            AgentVote("momentum", "Momentum Agent", momentum_vote, WEIGHTS["momentum"], momentum_note),
            AgentVote("volatility", "Volatility Agent", vol_vote, WEIGHTS["volatility"], vol_note),
            AgentVote("structure", "Structure Agent", structure_vote, WEIGHTS["structure"], structure_note),
        ]

        total_w = sum(a.weight for a in agents)
        score = sum(a.vote * a.weight for a in agents) / total_w

        # ------------------------------------------------------- risk agent
        warnings: list[str] = []
        spread_ratio = spread / max(atr_now, 1e-9)
        if spread_ratio > 0.32:
            warnings.append(f"Spread is {spread_ratio * 100:.0f}% of ATR — execution cost is high")
        if ta.percentile_rank([a for a in atr[-120:]], atr_now) < 6:
            warnings.append("Volatility is unusually thin — stops may get skipped")
        if abs(score) > 0.3 and (rsi_now > 82 or rsi_now < 18):
            warnings.append(f"RSI {rsi_now:.0f} is stretched — expect a pullback before continuation")
        if trend5 and math.copysign(1, trend5) != math.copysign(1, score) and abs(score) > 0.2:
            warnings.append("1m setup fights the 5m trend — size down or wait")

        if score > DECISION_THRESHOLD:
            direction = "LONG"
        elif score < -DECISION_THRESHOLD:
            direction = "SHORT"
        else:
            direction = "NEUTRAL"

        confidence = 48.0 + abs(score) * 58.0
        if regime == "compression":
            confidence -= 7
        if warnings:
            confidence -= 4 * len(warnings)
        if direction != "NEUTRAL" and trend5 and math.copysign(1, trend5) == math.copysign(1, score):
            confidence += 5
        confidence = int(max(5, min(96, confidence)))

        # ----------------------------------------------------------- trade plan
        stop_mult = 1.65
        min_stop = max(spec.point * 60, atr_now * 0.9)
        stop_distance = max(atr_now * stop_mult, min_stop)
        entry = state.ask if direction == "LONG" else state.bid
        if direction == "LONG":
            sl = entry - stop_distance
            tp1 = entry + stop_distance * 1.35
            tp2 = entry + stop_distance * 2.4
        elif direction == "SHORT":
            sl = entry + stop_distance
            tp1 = entry - stop_distance * 1.35
            tp2 = entry - stop_distance * 2.4
        else:
            sl = tp1 = tp2 = entry
        rr = round(abs(tp1 - entry) / stop_distance, 2) if direction != "NEUTRAL" else 0.0

        levels = {
            "rangeHigh": spec.round(range_high),
            "rangeLow": spec.round(range_low),
            "ema50": spec.round(ema50[-1]),
            "sessionHigh": spec.round(state.session_high),
            "sessionLow": spec.round(state.session_low),
        }

        rationale = [a.note for a in agents if abs(a.vote) >= 0.15][:4]
        if direction == "NEUTRAL":
            rationale = ["Agents disagree — the edge is not there yet", agents[0].note, agents[2].note]
        elif not rationale:
            rationale = [agents[0].note]

        invalidation = (
            f"Invalid below {levels['ema50']}" if direction == "LONG" else
            f"Invalid above {levels['ema50']}" if direction == "SHORT" else
            "Wait for a decisive close outside the range"
        )

        signal = Signal(
            symbol=spec.symbol,
            direction=direction,
            score=score,
            confidence=confidence,
            entry=spec.round(entry),
            sl=spec.round(sl),
            tp1=spec.round(tp1),
            tp2=spec.round(tp2),
            rr=rr,
            atr=spec.round(atr_now),
            regime=regime,
            agents=agents,
            rationale=rationale,
            warnings=warnings,
            levels=levels,
            invalidation=invalidation,
            metrics={
                "rsi": round(rsi_now, 1),
                "ema21": spec.round(ema21[-1]),
                "ema50": spec.round(ema50[-1]),
                "ema200": spec.round(ema200[-1]),
                "macdHist": round(hist_now, 3),
                "atrPct": round(atr_pct * 100, 3),
                "spread": round(spread, spec.digits + 1),
                "trend5m": round(trend5, 2),
                "volumeRatio": round(vols[-1] / max(sum(vols[-20:]) / 20, 1e-9), 2),
            },
            ts=int(time.time() * 1000),
        )
        self.latest[spec.symbol] = signal
        return signal

    def _flat(self, state: SymbolState, reason: str) -> Signal:
        spec = state.spec
        price = state.price
        return Signal(
            symbol=spec.symbol,
            direction="NEUTRAL",
            score=0.0,
            confidence=0,
            entry=price,
            sl=price,
            tp1=price,
            tp2=price,
            rr=0.0,
            atr=0.0,
            regime="warming up",
            agents=[],
            rationale=[reason],
            warnings=[],
            levels={},
            invalidation="",
            metrics={},
            ts=int(time.time() * 1000),
        )

    def snapshot(self) -> dict:
        return {sym: sig.as_dict() for sym, sig in self.latest.items()}
