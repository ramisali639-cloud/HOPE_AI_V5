"""Small, dependency-free technical indicator library.

All functions take plain lists of floats and return lists of the same length so
that index i of the output always lines up with candle i.
"""

from __future__ import annotations

import math


def ema(values: list[float], period: int) -> list[float]:
    if not values:
        return []
    k = 2.0 / (period + 1.0)
    out = [values[0]]
    for v in values[1:]:
        out.append(v * k + out[-1] * (1.0 - k))
    return out


def sma(values: list[float], period: int) -> list[float]:
    if not values:
        return []
    out: list[float] = []
    running = 0.0
    for i, v in enumerate(values):
        running += v
        if i >= period:
            running -= values[i - period]
        out.append(running / min(i + 1, period))
    return out


def stdev(values: list[float], period: int) -> list[float]:
    out: list[float] = []
    for i in range(len(values)):
        window = values[max(0, i - period + 1) : i + 1]
        mean = sum(window) / len(window)
        var = sum((v - mean) ** 2 for v in window) / len(window)
        out.append(math.sqrt(var))
    return out


def rsi(values: list[float], period: int = 14) -> list[float]:
    if len(values) < 2:
        return [50.0] * len(values)
    gains = [0.0]
    losses = [0.0]
    for prev, cur in zip(values, values[1:]):
        diff = cur - prev
        gains.append(max(diff, 0.0))
        losses.append(max(-diff, 0.0))
    avg_gain = sum(gains[1 : period + 1]) / period if len(gains) > period else sum(gains) / max(len(gains) - 1, 1)
    avg_loss = sum(losses[1 : period + 1]) / period if len(losses) > period else sum(losses) / max(len(losses) - 1, 1)
    out = [50.0] * min(period, len(values))
    for i in range(period, len(values)):
        avg_gain = (avg_gain * (period - 1) + gains[i]) / period
        avg_loss = (avg_loss * (period - 1) + losses[i]) / period
        if avg_loss <= 1e-12:
            out.append(100.0 if avg_gain > 0 else 50.0)
        else:
            rs = avg_gain / avg_loss
            out.append(100.0 - (100.0 / (1.0 + rs)))
    return out[: len(values)]


def macd(values: list[float], fast: int = 12, slow: int = 26, signal: int = 9) -> tuple[list[float], list[float], list[float]]:
    fast_line = ema(values, fast)
    slow_line = ema(values, slow)
    line = [f - s for f, s in zip(fast_line, slow_line)]
    sig = ema(line, signal)
    hist = [l - s for l, s in zip(line, sig)]
    return line, sig, hist


def true_range(highs: list[float], lows: list[float], closes: list[float]) -> list[float]:
    out: list[float] = []
    for i in range(len(closes)):
        if i == 0:
            out.append(highs[0] - lows[0])
            continue
        prev_close = closes[i - 1]
        out.append(max(highs[i] - lows[i], abs(highs[i] - prev_close), abs(lows[i] - prev_close)))
    return out


def atr(highs: list[float], lows: list[float], closes: list[float], period: int = 14) -> list[float]:
    tr = true_range(highs, lows, closes)
    if not tr:
        return []
    out = [tr[0]]
    for v in tr[1:]:
        out.append((out[-1] * (period - 1) + v) / period)
    return out


def bollinger(values: list[float], period: int = 20, mult: float = 2.0) -> tuple[list[float], list[float], list[float]]:
    mid = sma(values, period)
    sd = stdev(values, period)
    upper = [m + mult * s for m, s in zip(mid, sd)]
    lower = [m - mult * s for m, s in zip(mid, sd)]
    return upper, mid, lower


def slope(values: list[float], period: int = 10) -> float:
    """Least-squares slope of the last `period` values, normalised by price."""
    window = values[-period:]
    n = len(window)
    if n < 2:
        return 0.0
    mean_x = (n - 1) / 2.0
    mean_y = sum(window) / n
    num = sum((i - mean_x) * (v - mean_y) for i, v in enumerate(window))
    den = sum((i - mean_x) ** 2 for i in range(n))
    raw = num / den if den else 0.0
    return raw / mean_y if mean_y else 0.0


def percentile_rank(values: list[float], value: float) -> float:
    if not values:
        return 50.0
    below = sum(1 for v in values if v <= value)
    return 100.0 * below / len(values)


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))
