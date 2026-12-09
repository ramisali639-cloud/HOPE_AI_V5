import type { Candle, Gates, Limits, OrderResult, Overview, Trade } from './types'

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...init,
  })
  if (!res.ok) {
    let detail = ''
    try {
      const body = await res.json()
      if (typeof body?.detail === 'string') detail = body.detail
      else if (Array.isArray(body?.errors)) detail = body.errors.join(' · ')
    } catch {
      /* response was not JSON */
    }
    throw new Error(detail || `Request failed (${res.status})`)
  }
  return (await res.json()) as T
}

export const api = {
  overview: () => request<Overview>('/api/overview'),

  candles: (symbol: string, timeframe: string, limit = 300) =>
    request<{ candles: Candle[] }>(`/api/market/candles?symbol=${symbol}&timeframe=${timeframe}&limit=${limit}`),

  trades: (limit = 40) => request<{ trades: Trade[] }>(`/api/trades?limit=${limit}`),

  placeOrder: (payload: {
    symbol: string
    side: 'long' | 'short'
    lots: number
    sl: number | null
    tp: number | null
    mode: 'paper' | 'live'
  }) => request<OrderResult>('/api/orders', { method: 'POST', body: JSON.stringify(payload) }),

  closePosition: (id: number) =>
    request<{ ok: boolean }>(`/api/positions/${id}/close`, { method: 'POST' }),

  closeAll: () => request<{ ok: boolean; closed: number }>('/api/positions/close-all', { method: 'POST' }),

  setKillSwitch: (active: boolean) =>
    request<{ killSwitch: boolean }>('/api/risk/kill-switch', {
      method: 'POST',
      body: JSON.stringify({ active }),
    }),

  saveLimits: (limits: Partial<Limits>) =>
    request<{ limits: Limits }>('/api/risk/settings', {
      method: 'PUT',
      body: JSON.stringify(limits),
    }),

  armLive: (armed: boolean, confirm: string) =>
    request<{ ok: boolean; errors?: string[]; gates?: Gates }>('/api/mt5/arm', {
      method: 'POST',
      body: JSON.stringify({ armed, confirm }),
    }),

  size: (symbol: string, sl: number, riskPct?: number) =>
    request<{ lots: number; riskUsd: number; stopDistance: number; notional: number }>('/api/risk/size', {
      method: 'POST',
      body: JSON.stringify({ symbol, side: 'long', sl, riskPct }),
    }),
}
