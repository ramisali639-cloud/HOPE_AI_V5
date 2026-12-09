import { useEffect, useState } from 'react'
import { Activity, Power, Radio, Wifi, WifiOff } from 'lucide-react'
import { fmt } from '../lib/format'
import type { Account, Gates } from '../lib/types'

export function TopBar({
  account,
  gates,
  connection,
  source,
  onKill,
}: {
  account: Account
  gates: Gates
  connection: 'connecting' | 'live' | 'reconnecting' | 'offline'
  source: string
  onKill: () => void
}) {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 1000)
    return () => window.clearInterval(id)
  }, [])

  const live = connection === 'live'
  const dailyUp = account.dailyPnl >= 0

  return (
    <header className="sticky top-0 z-30 border-b border-line/70 bg-ink-950/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1680px] items-center gap-4 px-4">
        <div className="flex items-center gap-3">
          <div className="relative grid h-10 w-10 place-items-center rounded-xl border border-cyan/30 bg-gradient-to-br from-cyan/20 via-ink-800 to-gold/15 shadow-glow">
            <Activity className="h-5 w-5 text-cyan" strokeWidth={2.4} />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold tracking-tight text-white">HOPE AI</span>
              <span className="rounded bg-cyan/15 px-1.5 py-0.5 text-[10px] font-bold text-cyan">V5</span>
            </div>
            <div className="text-[10px] font-medium uppercase tracking-[0.18em] text-slate-500">
              Scalping Terminal
            </div>
          </div>
        </div>

        <div className="ml-2 hidden items-center gap-2 lg:flex">
          <span
            className={`chip ${
              live ? 'border-up/30 bg-up/10 text-up' : 'border-amber-500/30 bg-amber-500/10 text-amber-400'
            }`}
          >
            {live ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {live ? 'STREAM LIVE' : connection === 'connecting' ? 'CONNECTING' : 'RECONNECTING'}
          </span>
          <span className="chip border-line bg-ink-800/60 text-slate-400">
            <Radio className="h-3 w-3" />
            {source}
          </span>
          <span className="chip border-line bg-ink-800/60 font-mono text-slate-400">
            {fmt.clock(now)} UTC
          </span>
        </div>

        <div className="ml-auto flex items-center gap-5">
          <div className="hidden text-right sm:block">
            <div className="label">Equity</div>
            <div className="num text-[15px] font-semibold text-white">{fmt.money(account.equity)}</div>
          </div>
          <div className="hidden text-right sm:block">
            <div className="label">Open P&L</div>
            <div
              className={`num text-[15px] font-semibold ${account.openPnl > 0 ? 'text-up' : account.openPnl < 0 ? 'text-down' : 'text-slate-300'}`}
            >
              {fmt.signedMoney(account.openPnl)}
            </div>
          </div>
          <div className="text-right">
            <div className="label">Today</div>
            <div className={`num text-[15px] font-semibold ${dailyUp ? 'text-up' : 'text-down'}`}>
              {fmt.signedMoney(account.dailyPnl)}
              <span className="ml-1 text-[10px] font-normal opacity-70">{fmt.pct(account.dailyPnlPct)}</span>
            </div>
          </div>

          <span
            className={`chip hidden md:inline-flex ${
              gates.liveActive
                ? 'border-up/40 bg-up/10 text-up'
                : 'border-line bg-ink-800/70 text-slate-400'
            }`}
          >
            {gates.liveActive ? 'LIVE' : 'PAPER'}
          </span>

          <button
            type="button"
            onClick={onKill}
            className={`btn ${
              account.killSwitch
                ? 'bg-down text-white hover:bg-down/90'
                : 'border border-down/40 bg-down/10 text-down hover:bg-down/20'
            }`}
            title="Flatten everything and block new orders"
          >
            <Power className="h-4 w-4" />
            <span className="hidden sm:inline">{account.killSwitch ? 'HALTED' : 'Kill'}</span>
          </button>
        </div>
      </div>
    </header>
  )
}
