import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Lock, Sparkles, Wand2 } from 'lucide-react'
import { api } from '../lib/api'
import { fmt } from '../lib/format'
import type { Account, Gates, Limits, OrderResult, Signal, SymbolMeta, SymbolTick } from '../lib/types'

export function OrderTicket({
  meta,
  tick,
  signal,
  account,
  gates,
  limits,
  onPlace,
  notify,
}: {
  meta: SymbolMeta
  tick: SymbolTick
  signal: Signal | undefined
  account: Account
  gates: Gates
  limits: Limits
  onPlace: (payload: {
    symbol: string
    side: 'long' | 'short'
    lots: number
    sl: number | null
    tp: number | null
    mode: 'paper' | 'live'
  }) => Promise<OrderResult>
  notify: (kind: 'ok' | 'error' | 'info', title: string, lines?: string[]) => void
}) {
  const [side, setSide] = useState<'long' | 'short'>('long')
  const [lots, setLots] = useState('0.10')
  const [sl, setSl] = useState('')
  const [tp, setTp] = useState('')
  const [live, setLive] = useState(false)
  const [busy, setBusy] = useState(false)

  // Clear the ticket when the instrument changes.
  useEffect(() => {
    setSl('')
    setTp('')
    setLots('0.10')
    setLive(false)
  }, [meta.symbol])

  // Seed the ticket from the AI plan exactly once per instrument — as soon as a
  // directional plan exists. The live signal ticks every second, so it must never
  // re-seed: that would wipe whatever the trader is typing.
  const seeded = useRef('')
  useEffect(() => {
    if (seeded.current === meta.symbol) return
    if (!signal || signal.direction === 'NEUTRAL') return
    seeded.current = meta.symbol
    setSide(signal.direction === 'LONG' ? 'long' : 'short')
    setSl(String(signal.sl))
    setTp(String(signal.tp1))
  }, [meta.symbol, signal])

  const entry = side === 'long' ? tick.ask : tick.bid
  const lotsNum = Number.parseFloat(lots) || 0
  const slNum = Number.parseFloat(sl)
  const tpNum = Number.parseFloat(tp)
  const hasSl = Number.isFinite(slNum) && slNum > 0
  const stopDistance = hasSl ? Math.abs(entry - slNum) : 0
  const riskUsd = stopDistance * meta.contractSize * lotsNum
  const riskPct = account.equity > 0 ? (riskUsd / account.equity) * 100 : 0
  const overBudget = riskPct > limits.riskPerTradePct + 0.001
  const wrongSide = hasSl && (side === 'long' ? slNum >= entry : slNum <= entry)
  const canSubmit = lotsNum > 0 && hasSl && !wrongSide && !busy && !account.killSwitch

  const applyAiPlan = () => {
    if (!signal || signal.direction === 'NEUTRAL') {
      notify('info', 'No active setup', ['The agents are neutral on this instrument right now.'])
      return
    }
    setSide(signal.direction === 'LONG' ? 'long' : 'short')
    setSl(String(signal.sl))
    setTp(String(signal.tp1))
  }

  const sizeWithAi = async () => {
    if (!hasSl) {
      notify('info', 'Set a stop loss first', ['Position sizing needs a stop distance.'])
      return
    }
    try {
      const res = await api.size(meta.symbol, slNum)
      setLots(res.lots.toFixed(2))
      notify('ok', 'Size calculated', [`${res.lots.toFixed(2)} lots risks ${fmt.money(res.riskUsd)}`])
    } catch (err) {
      notify('error', 'Sizing failed', [err instanceof Error ? err.message : 'Unknown error'])
    }
  }

  const submit = async () => {
    if (!canSubmit) return
    setBusy(true)
    const result = await onPlace({
      symbol: meta.symbol,
      side,
      lots: lotsNum,
      sl: hasSl ? Number(slNum.toFixed(meta.digits)) : null,
      tp: Number.isFinite(tpNum) && tpNum > 0 ? Number(tpNum.toFixed(meta.digits)) : null,
      mode: live ? 'live' : 'paper',
    })
    setBusy(false)
    if (result.ok) {
      setSl('')
      setTp('')
    }
  }

  const presets = useMemo(() => [0.01, 0.05, 0.1, 0.5], [])

  return (
    <section className="panel">
      <div className="panel-head">
        <h2 className="panel-title">Order Ticket</h2>
        <span className="chip border-line bg-ink-800/70 text-[10px] text-slate-400">
          {live ? 'MT5 ROUTING' : 'PAPER'}
        </span>
      </div>

      <div className="space-y-3 p-4">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setSide('long')}
            className={`btn border text-sm font-semibold ${
              side === 'long'
                ? 'border-up/50 bg-up/15 text-up'
                : 'border-line bg-ink-800/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            <ArrowUpFromLine className="h-4 w-4" /> Buy
          </button>
          <button
            type="button"
            onClick={() => setSide('short')}
            className={`btn border text-sm font-semibold ${
              side === 'short'
                ? 'border-down/50 bg-down/15 text-down'
                : 'border-line bg-ink-800/60 text-slate-400 hover:text-slate-200'
            }`}
          >
            <ArrowDownToLine className="h-4 w-4" /> Sell
          </button>
        </div>

        <div className="flex items-center justify-between rounded-lg border border-line/70 bg-ink-900/60 px-3 py-2">
          <span className="label">Market</span>
          <span className="num text-[12px] text-slate-200">
            {side === 'long' ? 'ASK ' : 'BID '}
            {fmt.price(entry, meta.digits)}
          </span>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="label">Volume (lots)</span>
            <span className="text-[10px] text-slate-500">max {Math.min(limits.maxLots, meta.maxLots)}</span>
          </div>
          <div className="mt-1 flex gap-1.5">
            <input
              className="input"
              inputMode="decimal"
              value={lots}
              onChange={(e) => setLots(e.target.value)}
              aria-label="Lot size"
            />
            {presets.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setLots(p.toFixed(2))}
                className="rounded-lg border border-line bg-ink-800/60 px-2 text-[11px] text-slate-400 transition-colors hover:text-white"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="label">Stop loss</span>
            <input
              className="input mt-1"
              inputMode="decimal"
              placeholder={side === 'long' ? 'below entry' : 'above entry'}
              value={sl}
              onChange={(e) => setSl(e.target.value)}
              aria-label="Stop loss"
            />
          </div>
          <div>
            <span className="label">Take profit</span>
            <input
              className="input mt-1"
              inputMode="decimal"
              placeholder="optional"
              value={tp}
              onChange={(e) => setTp(e.target.value)}
              aria-label="Take profit"
            />
          </div>
        </div>

        <div className="flex gap-2">
          <button type="button" onClick={applyAiPlan} className="btn-ghost flex-1 text-[11px]">
            <Wand2 className="h-3.5 w-3.5" /> Use AI plan
          </button>
          <button type="button" onClick={sizeWithAi} className="btn-ghost flex-1 text-[11px]">
            <Sparkles className="h-3.5 w-3.5" /> AI size
          </button>
        </div>

        <div className="space-y-1.5 rounded-lg border border-line/70 bg-ink-900/60 px-3 py-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Risk</span>
            <span className={`num font-medium ${overBudget ? 'text-amber-400' : 'text-slate-200'}`}>
              {fmt.money(riskUsd)} · {riskPct.toFixed(2)}%
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Stop distance</span>
            <span className="num text-slate-300">
              {stopDistance ? `${fmt.price(stopDistance, meta.digits)} (${(stopDistance / meta.point).toFixed(0)} pts)` : '—'}
            </span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Notional</span>
            <span className="num text-slate-300">{fmt.money(lotsNum * meta.contractSize * entry, 0)}</span>
          </div>
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-500">Budget ({limits.riskPerTradePct}%)</span>
            <span className="num text-slate-300">{fmt.money((account.equity * limits.riskPerTradePct) / 100)}</span>
          </div>
        </div>

        {wrongSide && (
          <p className="text-[11px] text-down">
            Stop loss must sit {side === 'long' ? 'below' : 'above'} the entry price.
          </p>
        )}
        {overBudget && !wrongSide && (
          <p className="text-[11px] text-amber-400">
            Risk exceeds your {limits.riskPerTradePct}% per-trade budget — the engine will reject this.
          </p>
        )}

        <label
          className={`flex items-center justify-between rounded-lg border px-3 py-2 text-[11px] ${
            gates.liveActive
              ? 'cursor-pointer border-line bg-ink-900/60 text-slate-300'
              : 'border-line/60 bg-ink-900/40 text-slate-500'
          }`}
          title={gates.reason}
        >
          <span className="flex items-center gap-1.5">
            <Lock className="h-3 w-3" /> Route to MT5
          </span>
          <input
            type="checkbox"
            className="h-3.5 w-3.5 accent-cyan"
            disabled={!gates.liveActive}
            checked={live && gates.liveActive}
            onChange={(e) => setLive(e.target.checked)}
          />
        </label>

        <button
          type="button"
          onClick={submit}
          disabled={!canSubmit}
          className={`btn w-full text-sm font-semibold text-white ${
            side === 'long' ? 'bg-up hover:bg-up/90' : 'bg-down hover:bg-down/90'
          }`}
        >
          {busy
            ? 'Sending…'
            : `${side === 'long' ? 'Buy' : 'Sell'} ${lotsNum || 0} ${meta.symbol}${live ? ' · LIVE' : ''}`}
        </button>
        <p className="text-center text-[10px] leading-relaxed text-slate-600">
          Every order needs a stop loss. Paper fills use the live bid/ask — no real money moves.
        </p>
      </div>
    </section>
  )
}
