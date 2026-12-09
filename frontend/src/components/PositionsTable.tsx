import { X } from 'lucide-react'
import { fmt } from '../lib/format'
import type { Position, SymbolMeta } from '../lib/types'
import { Empty, Panel } from './ui'

function digitsFor(metas: SymbolMeta[], symbol: string): number {
  return metas.find((m) => m.symbol === symbol)?.digits ?? 2
}

export function PositionsTable({
  positions,
  metas,
  onClose,
  onFlatten,
}: {
  positions: Position[]
  metas: SymbolMeta[]
  onClose: (id: number) => void
  onFlatten: () => void
}) {
  const total = positions.reduce((sum, p) => sum + p.pnl, 0)

  return (
    <Panel
      title="Open Positions"
      right={
        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-500">{positions.length} open</span>
          {positions.length > 0 && (
            <button
              type="button"
              onClick={onFlatten}
              className="rounded-md border border-line bg-ink-800/60 px-2 py-1 text-[10px] text-slate-400 transition-colors hover:text-white"
            >
              Flatten all
            </button>
          )}
        </div>
      }
      bodyClass=""
    >
      {positions.length === 0 ? (
        <Empty>No open positions. The AI plan can seed an order ticket.</Empty>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-[11px]">
            <thead>
              <tr className="border-b border-line/70 text-[9px] uppercase tracking-[0.1em] text-slate-500">
                <th className="px-4 py-2 font-semibold">Symbol</th>
                <th className="px-3 py-2 font-semibold">Side</th>
                <th className="px-3 py-2 text-right font-semibold">Lots</th>
                <th className="px-3 py-2 text-right font-semibold">Entry</th>
                <th className="px-3 py-2 text-right font-semibold">Mark</th>
                <th className="px-3 py-2 text-right font-semibold">SL / TP</th>
                <th className="px-3 py-2 text-right font-semibold">P&L</th>
                <th className="px-3 py-2 text-right font-semibold">Source</th>
                <th className="px-4 py-2" />
              </tr>
            </thead>
            <tbody>
              {positions.map((p) => {
                const d = digitsFor(metas, p.symbol)
                const up = p.pnl >= 0
                return (
                  <tr key={p.id} className="row-hover border-b border-line/40 last:border-0">
                    <td className="px-4 py-2 font-medium text-slate-200">{p.symbol}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`chip border-0 px-1.5 py-0.5 text-[10px] uppercase ${
                          p.side === 'long' ? 'bg-up/15 text-up' : 'bg-down/15 text-down'
                        }`}
                      >
                        {p.side}
                      </span>
                    </td>
                    <td className="num px-3 py-2 text-right text-slate-300">{p.lots.toFixed(2)}</td>
                    <td className="num px-3 py-2 text-right text-slate-300">{fmt.price(p.entryPrice, d)}</td>
                    <td className="num px-3 py-2 text-right text-slate-200">{fmt.price(p.mark, d)}</td>
                    <td className="num px-3 py-2 text-right text-slate-500">
                      {p.sl ? fmt.price(p.sl, d) : '—'} / {p.tp ? fmt.price(p.tp, d) : '—'}
                    </td>
                    <td className={`num px-3 py-2 text-right font-semibold ${up ? 'text-up' : 'text-down'}`}>
                      {fmt.signedMoney(p.pnl)}
                      <span className="ml-1 text-[9px] font-normal opacity-70">{fmt.pct(p.pnlPct, 2)}</span>
                    </td>
                    <td className="px-3 py-2 text-right text-[10px] uppercase text-slate-500">{p.source}</td>
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => onClose(p.id)}
                        className="rounded-md border border-line bg-ink-800/60 p-1 text-slate-400 transition-colors hover:border-down/40 hover:text-down"
                        aria-label={`Close ${p.symbol} position`}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
            <tfoot>
              <tr className="border-t border-line/70">
                <td colSpan={6} className="px-4 py-2 text-[10px] uppercase tracking-[0.1em] text-slate-500">
                  Total unrealised
                </td>
                <td className={`num px-3 py-2 text-right font-semibold ${total >= 0 ? 'text-up' : 'text-down'}`}>
                  {fmt.signedMoney(total)}
                </td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </Panel>
  )
}

export { digitsFor }
