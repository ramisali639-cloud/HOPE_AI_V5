"""Runtime configuration for the HOPE AI V5 backend.

Every value can be supplied through the environment. Nothing that can move real
money is enabled by default: live trading needs an explicit environment flag
(and a reachable MT5 bridge) before the server will even consider it.
"""

from __future__ import annotations

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    app_name: str = "HOPE AI V5"
    version: str = "5.0.0"
    environment: str = "development"

    # Storage
    database_url: str = "sqlite+aiosqlite:////data/hope.db"

    # Paper account defaults (used to seed the account row on first boot)
    starting_equity: float = 100_000.0
    account_currency: str = "USD"
    account_leverage: int = 100

    # Market data
    market_data_provider: str = "simulated"  # simulated | binance
    tick_interval_ms: int = 250
    signal_refresh_ms: int = 1000

    # --- Live trading gates (all must pass, see trading/router.py) ---
    live_trading_enabled: bool = False
    mt5_bridge_url: str = ""
    mt5_bridge_token: str = ""

    # CORS (only relevant when the API is exposed on its own origin)
    cors_origins: str = "*"

    @property
    def cors_origin_list(self) -> list[str]:
        raw = (self.cors_origins or "").strip()
        if not raw or raw == "*":
            return ["*"]
        return [o.strip() for o in raw.split(",") if o.strip()]

    @property
    def live_gate_state(self) -> str:
        """Human readable reason why live trading is unavailable."""
        if not self.live_trading_enabled:
            return "Live trading is disabled by the server (LIVE_TRADING_ENABLED is not set)."
        if not self.mt5_bridge_url:
            return "Live trading needs a configured MT5 bridge URL."
        return ""


settings = Settings()
