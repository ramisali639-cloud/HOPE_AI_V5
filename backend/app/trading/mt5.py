"""MetaTrader 5 bridge client.

The terminal never talks to a broker directly: it speaks to a small HTTP bridge
that you run next to your MT5 terminal (the usual community bridges expose
`/account`, `/positions` and `/order`). With no bridge configured the panel shows
"not connected" and every order stays on the paper broker.

Nothing here places a live order unless the server gate
(`LIVE_TRADING_ENABLED`), a configured bridge URL *and* an explicit in-app arming
step all agree — see `routers/trading.py`.
"""

from __future__ import annotations

import time
from typing import Any

import httpx

from ..config import settings


class Mt5Bridge:
    def __init__(self) -> None:
        self._status: dict[str, Any] = {
            "configured": bool(settings.mt5_bridge_url),
            "connected": False,
            "server": "",
            "login": "",
            "currency": "USD",
            "leverage": 0,
            "balance": 0.0,
            "equity": 0.0,
            "positions": 0,
            "latencyMs": None,
            "error": "" if settings.mt5_bridge_url else "No MT5 bridge URL configured",
            "checkedAt": 0,
        }

    # ---------------------------------------------------------------- helpers
    def _headers(self) -> dict[str, str]:
        if settings.mt5_bridge_token:
            return {"Authorization": f"Bearer {settings.mt5_bridge_token}"}
        return {}

    def _url(self, path: str) -> str:
        return settings.mt5_bridge_url.rstrip("/") + path

    # ----------------------------------------------------------------- status
    async def refresh(self) -> dict[str, Any]:
        status = dict(self._status)
        status["configured"] = bool(settings.mt5_bridge_url)
        if not settings.mt5_bridge_url:
            status.update(
                connected=False,
                error="No MT5 bridge URL configured",
                checkedAt=int(time.time() * 1000),
            )
            self._status = status
            return status

        started = time.perf_counter()
        try:
            async with httpx.AsyncClient(timeout=3.5) as client:
                resp = await client.get(self._url("/account"), headers=self._headers())
                resp.raise_for_status()
                data = resp.json()
            latency = round((time.perf_counter() - started) * 1000)
            status.update(
                connected=True,
                error="",
                latencyMs=latency,
                server=str(data.get("server", data.get("company", "")) or ""),
                login=str(data.get("login", "") or ""),
                currency=str(data.get("currency", "USD") or "USD"),
                leverage=int(data.get("leverage", 0) or 0),
                balance=float(data.get("balance", 0) or 0),
                equity=float(data.get("equity", 0) or 0),
                positions=int(data.get("positions", data.get("open_positions", 0)) or 0),
                checkedAt=int(time.time() * 1000),
            )
        except Exception as exc:  # pragma: no cover - depends on external bridge
            status.update(
                connected=False,
                error=f"{type(exc).__name__}: {str(exc)[:160]}",
                checkedAt=int(time.time() * 1000),
            )
        self._status = status
        return status

    def cached(self) -> dict[str, Any]:
        return dict(self._status)

    # ------------------------------------------------------------------ orders
    async def place_order(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Forward a live order to the bridge. Callers must pass the gates first."""
        if not settings.mt5_bridge_url:
            raise RuntimeError("No MT5 bridge configured")
        async with httpx.AsyncClient(timeout=8.0) as client:
            resp = await client.post(self._url("/order"), json=payload, headers=self._headers())
            resp.raise_for_status()
            return resp.json()
