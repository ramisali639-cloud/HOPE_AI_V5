# HOPE_AI_V5
HOPE AI V5 – Advanced AI Trading Assistant with Multi-Agent Intelligence, Market Analysis, Risk Management, and Universal Exchange Connectivity.

---

# HOPE AI V5 — Scalping Terminal

A full-stack scalping terminal for **XAUUSD (gold)** and **BTCUSD (bitcoin)**: live
candles, a four-agent AI signal engine, a risk desk, a paper broker and a gated
MetaTrader 5 bridge.

> **Paper by default.** Nothing in this repository can place a real order until an
> operator turns on the server flag, connects an MT5 bridge **and** arms routing
> inside the terminal. See [Live trading gates](#live-trading-safety).

## Layout

```
backend/   FastAPI service — market engine, signal engine, risk engine, paper broker, MT5 bridge
frontend/  React + Vite + TypeScript terminal (Tailwind, lightweight-charts)
```

### Backend modules

| Path | Responsibility |
| --- | --- |
| `backend/app/market/engine.py` | Tick generation, candle aggregation (1m/5m/15m/1h), optional Binance BTC feed |
| `backend/app/signals/engine.py` | Four specialist agents → weighted consensus, ATR trade plan, risk veto |
| `backend/app/risk/engine.py` | Account maths, order validation, position sizing |
| `backend/app/trading/paper.py` | Paper broker: bid/ask fills, stop-loss / take-profit monitoring |
| `backend/app/trading/mt5.py` | MetaTrader 5 bridge client (read-only unless every live gate passes) |
| `backend/app/state.py` | The terminal: tick loop, websocket fan-out, order routing, persistence |

## What the terminal does

- **Live market data** for XAUUSD and BTCUSD with 1m/5m/15m/1h candles, bid/ask, spread and session stats.
- **Multi-agent signals.** Trend, Momentum, Volatility and Structure agents vote between -1 and +1; a weighted consensus produces direction, confidence and an ATR-based entry / stop / TP1 / TP2 plan. A risk agent can veto or flag the setup. Every signal is explainable line by line in the UI.
- **Risk management.** Per-trade risk budget, daily loss limit, max positions, max lots, drawdown tracking, open-risk and margin gauges, a sizing calculator, and a kill switch that flattens everything and blocks new orders.
- **Paper broker.** Every order is filled against the live bid/ask, stops and targets are monitored on every tick, and P&L / equity / trade history are persisted in SQLite.
- **MT5 connectivity.** A bridge client reads account state when `MT5_BRIDGE_URL` is configured. Live order routing is gated (see below).

## Running locally

Backend (FastAPI, Python 3.12):

```bash
cd backend
python3 -m venv .venv && . .venv/bin/activate
pip install -r requirements.txt
DATABASE_URL=sqlite+aiosqlite:///./hope.db uvicorn app.main:app --reload --port 8000
```

Frontend (Vite + React + TypeScript):

```bash
cd frontend
npm install
npm run dev        # http://localhost:3000, proxies /api and /ws to :8000
```

Open http://localhost:3000. The API docs are at http://localhost:8000/docs.

## Configuration

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `sqlite+aiosqlite:////data/hope.db` | Persistence for trades, equity points, signals, settings |
| `STARTING_EQUITY` | `100000` | Paper account opening balance |
| `ACCOUNT_LEVERAGE` | `100` | Used for margin maths |
| `MARKET_DATA_PROVIDER` | `simulated` | `simulated`, or `binance` for a real BTCUSDT spot feed |
| `TICK_INTERVAL_MS` | `250` | Market tick cadence |
| `LIVE_TRADING_ENABLED` | `false` | **Master gate** for live order routing |
| `MT5_BRIDGE_URL` | *(empty)* | HTTP bridge next to your MT5 terminal |
| `MT5_BRIDGE_TOKEN` | *(empty)* | Bearer token for the bridge |
| `CORS_ORIGINS` | `*` | Only relevant when the API is served on its own origin |

## Live trading is off until three independent gates agree

1. The operator sets `LIVE_TRADING_ENABLED=true` on the server.
2. A reachable MT5 bridge is configured (`MT5_BRIDGE_URL`) and reports a healthy account.
3. A trader arms live routing **inside the terminal**, typing `ENABLE LIVE TRADING` to confirm.

If any gate is closed, every order goes to the paper broker and the UI says exactly which gate is missing. The arming step is stored server-side and can be reversed at any time from the MT5 panel; the kill switch works regardless of mode.

**No real order can be placed from this repository without all three gates, and the default configuration closes all of them.**

> There is no authentication layer yet. Do not expose this terminal on a public network while live trading is armed.

## API surface

`GET /api/overview` · `GET /api/market/candles` · `GET /api/market/snapshot` · `GET /api/signals` · `GET /api/risk` · `PUT /api/risk/settings` · `POST /api/risk/kill-switch` · `POST /api/risk/size` · `POST /api/orders` · `GET /api/positions` · `POST /api/positions/{id}/close` · `POST /api/positions/close-all` · `GET /api/trades` · `GET /api/equity` · `GET /api/mt5/status` · `POST /api/mt5/arm` · `WS /ws/stream`

## Checks

```bash
cd frontend && npx tsc --noEmit && npm run build
curl -s localhost:8000/api/health
curl -s localhost:3000/api/overview | head -c 200
```

## Sandbox / preview notes

`frontend/vite.config.ts` contains one preview-only override: when `BASE44_PREVIEW_MODE=1` it adds
`.${BASE44_SANDBOX_HOST_DOMAIN}` to Vite's `allowedHosts` and points HMR at the public 443/wss endpoint,
because the preview is served through an HTTPS proxy on a non-localhost host. With the flag unset (any
value other than `1`) none of that applies and the dev server behaves as a normal local Vite server.
`API_PROXY_TARGET` (default `http://localhost:8000`) selects where `/api` and `/ws` are proxied.
