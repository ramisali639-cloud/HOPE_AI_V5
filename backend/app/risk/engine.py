"""Risk management: account maths, order validation and position sizing."""

from __future__ import annotations

from dataclasses import dataclass

from ..market.engine import SYMBOLS, SymbolSpec


@dataclass
class RiskLimits:
    risk_per_trade_pct: float = 0.35
    max_daily_loss_pct: float = 2.0
    max_positions: int = 3
    max_lots: float = 2.0

    def as_dict(self) -> dict:
        return {
            "riskPerTradePct": self.risk_per_trade_pct,
            "maxDailyLossPct": self.max_daily_loss_pct,
            "maxPositions": self.max_positions,
            "maxLots": self.max_lots,
        }


def position_pnl(side: str, entry: float, lots: float, mark: float, spec: SymbolSpec) -> float:
    diff = (mark - entry) if side == "long" else (entry - mark)
    return diff * spec.contract_size * lots


def position_risk(side: str, entry: float, sl: float | None, lots: float, spec: SymbolSpec) -> float:
    if sl is None:
        return 0.0
    return abs(entry - sl) * spec.contract_size * lots


def size_position(equity: float, risk_pct: float, stop_distance: float, spec: SymbolSpec, max_lots: float) -> float:
    if stop_distance <= 0 or equity <= 0:
        return 0.0
    risk_amount = equity * risk_pct / 100.0
    lots = risk_amount / (stop_distance * spec.contract_size)
    lots = min(lots, max_lots, spec.max_lots)
    step = spec.lot_step
    lots = max(step, round(lots / step) * step)
    return round(lots, 2)


def build_snapshot(
    *,
    balance: float,
    starting_equity: float,
    positions: list[dict],
    marks: dict[str, float],
    limits: RiskLimits,
    day_start_equity: float,
    peak_equity: float,
    leverage: int,
    kill_switch: bool,
) -> dict:
    """positions: [{symbol, side, lots, entryPrice, sl, tp}]"""
    open_pnl = 0.0
    exposure = 0.0
    open_risk = 0.0
    gross_lots = 0.0
    for pos in positions:
        spec = SYMBOLS[pos["symbol"]]
        mark = marks.get(pos["symbol"], pos["entryPrice"])
        open_pnl += position_pnl(pos["side"], pos["entryPrice"], pos["lots"], mark, spec)
        exposure += pos["lots"] * spec.contract_size * mark
        open_risk += position_risk(pos["side"], pos["entryPrice"], pos.get("sl"), pos["lots"], spec)
        gross_lots += pos["lots"]

    equity = balance + open_pnl
    margin_used = exposure / max(leverage, 1)
    free_margin = equity - margin_used
    margin_level = (equity / margin_used * 100.0) if margin_used > 0 else 0.0

    day_base = day_start_equity or starting_equity
    daily_pnl = equity - day_base
    daily_pnl_pct = (daily_pnl / day_base * 100.0) if day_base else 0.0
    loss_limit_usd = day_base * limits.max_daily_loss_pct / 100.0
    loss_used_pct = max(0.0, min(999.0, -daily_pnl / loss_limit_usd * 100.0)) if loss_limit_usd else 0.0

    peak = max(peak_equity or equity, equity)
    drawdown_pct = ((peak - equity) / peak * 100.0) if peak else 0.0
    open_risk_pct = (open_risk / equity * 100.0) if equity else 0.0

    breached = loss_used_pct >= 100.0
    if breached or kill_switch:
        status = "blocked"
    elif loss_used_pct >= 65 or drawdown_pct >= 5:
        status = "caution"
    else:
        status = "healthy"

    return {
        "balance": round(balance, 2),
        "equity": round(equity, 2),
        "startingEquity": round(starting_equity, 2),
        "openPnl": round(open_pnl, 2),
        "openPnlPct": round(open_pnl / balance * 100.0, 3) if balance else 0.0,
        "dailyPnl": round(daily_pnl, 2),
        "dailyPnlPct": round(daily_pnl_pct, 3),
        "dailyLossLimitUsd": round(loss_limit_usd, 2),
        "dailyLossUsedPct": round(loss_used_pct, 1),
        "drawdownPct": round(drawdown_pct, 2),
        "peakEquity": round(peak, 2),
        "exposure": round(exposure, 2),
        "marginUsed": round(margin_used, 2),
        "freeMargin": round(free_margin, 2),
        "marginLevel": round(margin_level, 1),
        "openRisk": round(open_risk, 2),
        "openRiskPct": round(open_risk_pct, 3),
        "grossLots": round(gross_lots, 2),
        "positionsCount": len(positions),
        "status": status,
        "killSwitch": kill_switch,
        "limits": limits.as_dict(),
    }


def validate_order(
    *,
    symbol: str,
    side: str,
    lots: float,
    entry: float,
    sl: float | None,
    tp: float | None,
    limits: RiskLimits,
    snapshot: dict,
    kill_switch: bool,
    existing: list[dict],
) -> list[str]:
    """Return a list of human readable rejection reasons (empty == allowed)."""
    errors: list[str] = []
    spec = SYMBOLS.get(symbol)
    if spec is None:
        return [f"Unknown symbol {symbol}"]
    if kill_switch:
        errors.append("Kill switch is active — trading is halted")
    if snapshot["dailyLossUsedPct"] >= 100:
        errors.append("Daily loss limit reached — no new trades today")
    if lots <= 0:
        errors.append("Lot size must be greater than zero")
    if lots > min(limits.max_lots, spec.max_lots) + 1e-9:
        errors.append(f"Lot size exceeds the {min(limits.max_lots, spec.max_lots):g} lot cap")
    if len(existing) >= limits.max_positions:
        errors.append(f"Maximum of {limits.max_positions} concurrent positions reached")
    if any(p["symbol"] == symbol for p in existing):
        errors.append(f"Already holding a {symbol} position — close it before opening another")
    if sl is None:
        errors.append("A stop loss is required on every position")
    else:
        if side == "long" and sl >= entry:
            errors.append("Stop loss must sit below the entry price for a long")
        if side == "short" and sl <= entry:
            errors.append("Stop loss must sit above the entry price for a short")
        risk_usd = abs(entry - sl) * spec.contract_size * lots
        budget = snapshot["equity"] * limits.risk_per_trade_pct / 100.0
        if budget > 0 and risk_usd > budget * 1.02:
            errors.append(
                f"Risk ${risk_usd:,.0f} exceeds the ${budget:,.0f} per-trade budget "
                f"({limits.risk_per_trade_pct:g}% of equity)"
            )
    if tp is not None:
        if side == "long" and tp <= entry:
            errors.append("Take profit must sit above the entry price for a long")
        if side == "short" and tp >= entry:
            errors.append("Take profit must sit below the entry price for a short")
    if snapshot["freeMargin"] <= 0:
        errors.append("Not enough free margin")
    return errors
