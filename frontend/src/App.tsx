import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'
import { ArmDialog, ToastHost } from './components/Feedback'
import { ChartPanel } from './components/ChartPanel'
import { EquityCard } from './components/EquityCard'
import { HistoryTable } from './components/HistoryTable'
import { Mt5Panel } from './components/Mt5Panel'
import { OrderTicket } from './components/OrderTicket'
import { PositionsTable } from './components/PositionsTable'
import { RiskPanel } from './components/RiskPanel'
import { SignalCard } from './components/SignalCard'
import { SignalFeed, SymbolRail } from './components/SymbolRail'
import { TopBar } from './components/TopBar'
import { useTerminal } from './hooks/useTerminal'
import { fmt } from './lib/format'

type Timeframe = '1m' | '5m' | '15m' | '1h'

export default function App() {
  const {
    state,
    overview,
    connection,
    trades,
    toast,
    fatal,
    notify,
    dismissToast,
    refresh,
    placeOrder,
    closePosition,
    closeAll,
    toggleKillSwitch,
    saveLimits,
    armLive,
  } = useTerminal()

  const [selected, setSelected] = useState('XAUUSD')
  const [timeframe, setTimeframe] = useState<Timeframe>('1m')
  const [armOpen, setArmOpen] = useState(false)

  const metas = state?.symbols ?? []
  const ticks = state?.market.symbols ?? {}
  const signals = state?.signals ?? {}

  const activeSymbol = useMemo(() => {
    if (ticks[selected]) return selected
    return metas[0]?.symbol ?? selected
  }, [ticks, selected, metas])

  const meta = metas.find((m) => m.symbol === activeSymbol)
  const tick = ticks[activeSymbol]
  const signal = signals[activeSymbol]

  // Keep the closed-trade list fresh when stops or targets close a position.
  useEffect(() => {
    const id = window.setInterval(() => {
      void refresh()
    }, 30_000)
    return () => window.clearInterval(id)
  }, [refresh])

  const handleKill = useCallback(() => {
    if (!state) return
    void toggleKillSwitch(!state.account.killSwitch)
  }, [state, toggleKillSwitch])

  const handleArmConfirm = useCallback(
    async (phrase: string) => {
      const res = await armLive(true, phrase)
      if (res.ok) setArmOpen(false)
    },
    [armLive],
  )

  if (fatal && !state) {
    return (
      <div className="grid min-h-screen place-items-center p-6">
        <div className="panel max-w-md p-6 text-center">
          <AlertTriangle className="mx-auto h-8 w-8 text-amber-400" />
          <h1 className="mt-3 text-sm font-semibold text-white">Trading engine unreachable</h1>
          <p className="mt-2 text-[12px] leading-relaxed text-slate-400">{fatal}</p>
          <button type="button" onClick={() => void refresh()} className="btn-ghost mt-4">
            <RefreshCw className="h-3.5 w-3.5" /> Retry
          </button>
        </div>
      </div>
    )
  }

  if (!state || !meta || !tick) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="flex items-center gap-2 text-[12px] text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin text-cyan" /> Booting HOPE AI V5…
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen pb-10">
      <TopBar
        account={state.account}
        gates={state.gates}
        connection={connection}
        source={state.market.source}
        onKill={handleKill}
      />

      <main className="mx-auto max-w-[1680px] space-y-4 px-4 py-4">
        {state.account.killSwitch && (
          <div className="flex items-center gap-2 rounded-xl border border-down/40 bg-down/10 px-4 py-2.5 text-[12px] text-down">
            <AlertTriangle className="h-4 w-4" />
            Kill switch is engaged — all positions are flattened and new orders are blocked.
          </div>
        )}

        {/* Symbol switcher for small screens */}
        <div className="flex gap-2 xl:hidden">
          {metas.map((m) => {
            const t = ticks[m.symbol]
            if (!t) return null
            const up = t.change >= 0
            return (
              <button
                key={m.symbol}
                type="button"
                onClick={() => setSelected(m.symbol)}
                aria-label={`Select ${m.symbol}`}
                aria-pressed={m.symbol === activeSymbol}
                className={`flex flex-1 items-center justify-between rounded-lg border px-3 py-2 ${
                  m.symbol === activeSymbol ? 'border-cyan/40 bg-cyan/[0.07]' : 'border-line/60 bg-ink-900/40'
                }`}
              >
                <span className="text-[11px] font-semibold text-slate-200">{m.symbol}</span>
                <span className={`num text-[12px] font-semibold ${up ? 'text-up' : 'text-down'}`}>
                  {fmt.price(t.price, m.digits)}
                </span>
              </button>
            )
          })}
        </div>

        <div className="grid gap-4 xl:grid-cols-[248px_minmax(0,1fr)_372px]">
          <aside className="hidden min-w-0 space-y-3 xl:block">
            <SymbolRail
              metas={metas}
              ticks={ticks}
              signals={signals}
              selected={activeSymbol}
              onSelect={setSelected}
            />
            <SignalFeed feed={state.feed} />
          </aside>

          <div className="min-w-0 space-y-4">
            <ChartPanel
              meta={meta}
              tick={tick}
              signal={signal}
              timeframe={timeframe}
              onTimeframe={setTimeframe}
            />

            <PositionsTable
              positions={state.positions}
              metas={metas}
              onClose={(id) => void closePosition(id)}
              onFlatten={() => void closeAll()}
            />

            <div className="grid min-w-0 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
              <EquityCard curve={state.equityCurve} />
              <HistoryTable trades={trades.length ? trades : (overview?.trades ?? [])} metas={metas} />
            </div>

            <div className="xl:hidden">
              <SignalFeed feed={state.feed} />
            </div>
          </div>

          <aside className="min-w-0 space-y-4">
            <SignalCard signal={signal} meta={meta} />
            <OrderTicket
              meta={meta}
              tick={tick}
              signal={signal}
              account={state.account}
              gates={state.gates}
              limits={state.limits}
              onPlace={placeOrder}
              notify={notify}
            />
            <RiskPanel
              account={state.account}
              positions={state.positions}
              limits={state.limits}
              onSaveLimits={(limits) => void saveLimits(limits)}
              onFlatten={() => void closeAll()}
              onKill={handleKill}
            />
            <Mt5Panel
              mt5={state.mt5}
              gates={state.gates}
              onArm={() => setArmOpen(true)}
              onDisarm={() => void armLive(false, '')}
            />
          </aside>
        </div>

        <footer className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[10px] text-slate-600">
          <span>
            HOPE AI V5 · paper broker by default · market data: {state.market.source} ·{' '}
            {state.positions.length} open position{state.positions.length === 1 ? '' : 's'}
          </span>
          <span>Live routing requires the server flag, a healthy MT5 bridge and explicit arming.</span>
        </footer>
      </main>

      <ToastHost toast={toast} onDismiss={dismissToast} />
      <ArmDialog
        open={armOpen}
        reason={state.gates.reason}
        onClose={() => setArmOpen(false)}
        onConfirm={handleArmConfirm}
      />
    </div>
  )
}
