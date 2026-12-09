"""HOPE AI V5 — FastAPI entry point."""

from __future__ import annotations

import asyncio
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from .api import market, mt5, overview, risk, signals, trading
from .config import settings
from .db import init_db
from .state import terminal


@asynccontextmanager
async def lifespan(_: FastAPI):
    await init_db()
    await terminal.load()
    await terminal.start()
    try:
        yield
    finally:
        await terminal.stop()


app = FastAPI(
    title=f"{settings.app_name} API",
    version=settings.version,
    description="Scalping terminal backend: market data, signal engine, risk engine, paper broker, MT5 bridge.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(overview.router)
app.include_router(market.router)
app.include_router(signals.router)
app.include_router(risk.router)
app.include_router(trading.router)
app.include_router(mt5.router)


@app.get("/api/health")
async def health():
    return {
        "status": "ok",
        "app": settings.app_name,
        "version": settings.version,
        "uptimeSec": int(time.time() - terminal.market.started_at),
        "symbols": list(terminal.market.states),
        "source": terminal.market.source_label(),
        "liveTradingEnabled": settings.live_trading_enabled,
    }


@app.get("/")
async def root():
    return {
        "name": f"{settings.app_name} API",
        "version": settings.version,
        "docs": "/docs",
        "stream": "/ws/stream",
    }


@app.websocket("/ws/stream")
async def stream(ws: WebSocket):
    await ws.accept()
    queue = terminal.subscribe()
    try:
        await ws.send_json(terminal.snapshot())
        while True:
            try:
                payload = await asyncio.wait_for(queue.get(), timeout=4.0)
            except asyncio.TimeoutError:
                payload = {"type": "heartbeat", "ts": int(time.time() * 1000)}
            await ws.send_json(payload)
    except (WebSocketDisconnect, RuntimeError, asyncio.CancelledError):
        pass
    except Exception:
        pass
    finally:
        terminal.unsubscribe(queue)


if __name__ == "__main__":  # pragma: no cover
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
