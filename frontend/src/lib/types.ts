export type Candle = { t: number; o: number; h: number; l: number; c: number; v: number }

export type SymbolMeta = {
  symbol: string
  name: string
  blurb: string
  digits: number
  point: number
  contractSize: number
  spread: number
  maxLots: number
  lotStep: number
  accent: string
  price: number
}

export type SymbolTick = {
  symbol: string
  price: number
  bid: number
  ask: number
  spread: number
  change: number
  changePct: number
  sessionOpen: number
  sessionHigh: number
  sessionLow: number
  spreadMult: number
  spark: number[]
  last: Record<string, Candle | null>
}

export type AgentVote = { key: string; name: string; vote: number; weight: number; note: string }

export type Signal = {
  symbol: string
  direction: 'LONG' | 'SHORT' | 'NEUTRAL'
  score: number
  confidence: number
  entry: number
  sl: number
  tp1: number
  tp2: number
  rr: number
  atr: number
  regime: string
  agents: AgentVote[]
  rationale: string[]
  warnings: string[]
  levels: Record<string, number>
  invalidation: string
  metrics: Record<string, number>
  ts: number
}

export type Account = {
  balance: number
  equity: number
  startingEquity: number
  openPnl: number
  openPnlPct: number
  dailyPnl: number
  dailyPnlPct: number
  dailyLossLimitUsd: number
  dailyLossUsedPct: number
  drawdownPct: number
  peakEquity: number
  exposure: number
  marginUsed: number
  freeMargin: number
  marginLevel: number
  openRisk: number
  openRiskPct: number
  grossLots: number
  positionsCount: number
  status: 'healthy' | 'caution' | 'blocked'
  killSwitch: boolean
  limits: Limits
}

export type Limits = {
  riskPerTradePct: number
  maxDailyLossPct: number
  maxPositions: number
  maxLots: number
}

export type Position = {
  id: number
  symbol: string
  side: 'long' | 'short'
  lots: number
  entryPrice: number
  sl: number | null
  tp: number | null
  mark: number
  pnl: number
  pnlPct: number
  riskUsd: number
  source: string
  mode: string
  openedAt: string
}

export type Trade = {
  id: number
  symbol: string
  side: 'long' | 'short'
  lots: number
  entryPrice: number
  exitPrice: number | null
  sl: number | null
  tp: number | null
  pnl: number
  status: string
  mode: string
  source: string
  closeReason: string | null
  openedAt: string
  closedAt: string
}

export type Gates = {
  serverLiveEnabled: boolean
  bridgeConfigured: boolean
  bridgeConnected: boolean
  armed: boolean
  liveActive: boolean
  mode: 'paper' | 'live'
  reason: string
  armedAt: string
}

export type Mt5Status = {
  configured: boolean
  connected: boolean
  server: string
  login: string
  currency: string
  leverage: number
  balance: number
  equity: number
  positions: number
  latencyMs: number | null
  error: string
  checkedAt: number
}

export type FeedItem = {
  id: string
  ts: number
  symbol: string
  direction: 'LONG' | 'SHORT'
  confidence: number
  entry: number
  sl: number
  tp1: number
  tp2: number
  regime: string
  rationale: string[]
  source: string
}

export type EquityPoint = { t: string; equity: number; balance: number }

export type MarketBlock = {
  ts: number
  serverTime: string
  uptimeSec: number
  source: string
  symbols: Record<string, SymbolTick>
}

export type AppInfo = {
  name: string
  version: string
  environment: string
  uptimeSec: number
  source: string
  ws: string
}

export type TerminalState = {
  symbols: SymbolMeta[]
  market: MarketBlock
  signals: Record<string, Signal>
  account: Account
  positions: Position[]
  gates: Gates
  mt5: Mt5Status
  feed: FeedItem[]
  equityCurve: EquityPoint[]
  limits: Limits
  killSwitch: boolean
}

export type Overview = TerminalState & { app: AppInfo; trades: Trade[] }

export type StreamPayload = TerminalState & { type: 'stream' }

export type OrderResult = {
  ok: boolean
  errors?: string[]
  code?: string
  routed?: string
  position?: Position
}
