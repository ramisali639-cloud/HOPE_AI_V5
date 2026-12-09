import { ArrowDownRight, ArrowUpRight, CircleDot } from 'lucide-react'
import { fmt } from '../lib/format'
import type { FeedItem, Signal, SymbolMeta, SymbolTick } from '../lib/types'
import { Panel, Sparkline } from './ui'

export function SymbolRail({
  metas,
  ticks,
  signals,
  selected,
  onSelect,
}: {
  metas: SymbolMeta[]
  ticks: Record<string, SymbolTick>
  signals: Record<string, Signal>
  selected: string
  onSelect: (symbol: string) => void
}) {
  return (
    <div className="space-y-3">
      <Panel title="Instruments" bodyClass="p-2 space-y-2">
        {metas.map((meta) => {
          const tick = ticks[meta.symbol]
          if (!tick) return null
          const up = tick.change >= 0
          const active = selected === meta.symbol
          const signal = signals[meta.symbol]
          return (
            <button
              key={meta.symbol}
              type="button"
              onClick={() => onSelect(meta.symbol)}
              aria-label={`Select ${meta.symbol}`}
              aria-pressed={active}
              className={`w-full rounded-lg border px-3 py-2.5 text-left transition-colors ${
                active
                  ? 'border-cyan/40 bg-cyan/[0.07]'
                  : 'border-line/60 bg-ink-900/40 hover:border-line hover:bg-ink-800/60'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: meta.accent }} />
                  <span className="text-[12px] font-semibold text-slate-200">{meta.symbol}</span>
                </span>
                <span
                  className={`chip border-0 px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                    signal?.direction === 'LONG'
                      ? 'bg-up/15 text-up'
                      : signal?.direction === 'SHORT'
                        ? 'bg-down/15 text-down'
                        : 'bg-ink-700 text-slate-500'
                  }`}
                >
                  {signal?.direction === 'LONG' ? 'Long' : signal?.direction === 'SHORT' ? 'Short' : 'Wait'}
                </span>
              </div>
              <div className="mt-1.5 flex items-end justify-between gap-2">
                <div>
                  <div className={`num text-[15px] font-semibold ${up ? 'text-up' : 'text-down'}`}>
                    {fmt.price(tick.price, meta.digits)}
                  </div>
                  <div className={`num text-[10px] ${up ? 'text-up/80' : 'text-down/80'}`}>
                    {fmt.pct(tick.changePct)}
                  </div>
                </div>
                <Sparkline values={tick.spark ?? []} color={up ? '#22c55e' : '#f43f5e'} width={62} height={24} />
              </div>
            </button>
          )
        })}
      </Panel>

      <Panel title="Session" bodyClass="p-3 space-y-2 text-[11px]">
        {(() => {
          const tick = ticks[selected]
          const meta = metas.find((m) => m.symbol === selected)
          if (!tick || !meta) return null
          return (
            <>
              {[
                ['Open', fmt.price(tick.sessionOpen, meta.digits)],
                ['High', fmt.price(tick.sessionHigh, meta.digits)],
                ['Low', fmt.price(tick.sessionLow, meta.digits)],
                ['Spread', fmt.price(tick.spread, meta.digits + 1)],
              ].map(([label, value]) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-slate-500">{label}</span>
                  <span className="num text-slate-300">{value}</span>
                </div>
              ))}
              <div className="flex items-center justify-between border-t border-line/60 pt-2">
                <span className="text-slate-500">Liquidity</span>
                <span className={`num ${tick.spreadMult > 1.6 ? 'text-amber-400' : 'text-slate-300'}`}>
                  {tick.spreadMult > 1.6 ? 'Thin' : tick.spreadMult > 1.2 ? 'Normal' : 'Deep'}
                </span>
              </div>
            </>
          )
        })()}
      </Panel>
    </div>
  )
}

export function SignalFeed({ feed }: { feed: FeedItem[] }) {
  return (
    <Panel
      title="Signal Feed"
      right={<CircleDot className="h-3 w-3 text-cyan/70" />}
      bodyClass="p-2 max-h-[320px] overflow-y-auto"
    >
      {feed.length === 0 ? (
        <div className="px-2 py-6 text-center text-[11px] text-slate-600">No signals emitted yet</div>
      ) : (
        <ul className="space-y-1">
          {feed.map((item) => {
            const long = item.direction === 'LONG'
            return (
              <li key={item.id} className="rounded-lg px-2 py-1.5 transition-colors hover:bg-ink-800/50">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5">
                    {long ? (
                      <ArrowUpRight className="h-3 w-3 text-up" />
                    ) : (
                      <ArrowDownRight className="h-3 w-3 text-down" />
                    )}
                    <span className="text-[11px] font-semibold text-slate-200">{item.symbol}</span>
                    <span className={`text-[10px] font-bold uppercase ${long ? 'text-up' : 'text-down'}`}>
                      {item.direction}
                    </span>
                  </span>
                  <span className="num text-[10px] text-slate-500">{item.confidence}%</span>
                </div>
                <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
                  <span className="num">@ {item.entry}</span>
                  <span>{fmt.ago(item.ts)}</span>
                </div>
              </li>
            )
          })}
        </ul>
      )}
    </Panel>
  )
}
