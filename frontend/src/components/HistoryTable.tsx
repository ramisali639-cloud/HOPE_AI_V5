import { fmt } from '../lib/format'
import type { Trade, SymbolMeta } from '../lib/types'
import { Empty, Panel } from './ui'
import { digitsFor } from './PositionsTable'

const REASON: Record<string, string> = {
  manual: 'Manual',
  stop_loss: 'Stop loss',
  take_profit: 'Take profit',
  kill_switch: 'Kill switch',
}

export function HistoryTable({ trades, metas }: { trades: Trade[]; metas: SymbolMeta[] }) {
  const wins = trades.filter((t) => t.pnl > 0).length
  const total = trades.reduce((sum, t) => sum + t.pnl, 0)
  const winRate = trades.length ? (wins / trades.length) * 100 : 0

  return (
    <Panel
      title="Closed Trades"
      right={
        <div className="flex items-center gap-3 text-[10px] text-slate-500">
          <span>
            win rate <span className="num text-slate-300">{winRate.toFixed(0)}%</span>
          </span>
          <span className={`num font-medium ${total >= 0 ? 'text-up' : 'text-down'}`}>{fmt.signedMoney(total)}</span>
        </div>
      }
      bodyClass=""
    >
      {trades.length === 0 ? (
        <Empty>No closed trades yet — this session is clean.</Empty>
      ) : (
        <div className="max-h-[280px] overflow-auto">
          <table className="w-full min-w-[640px] text-left text-[11px]">
            <thead className="sticky top-0 bg-ink-850/95 backdrop-blur">
              <tr className="border-b border-line/70 text-[9px] uppercase tracking-[0.1em] text-slate-500">
                <th className="px-4 py-2 font-semibold">Closed</th>
                <th className="px-3 py-2 font-semibold">Symbol</th>
                <th className="px-3 py-2 font-semibold">Side</th>
                <th className="px-3 py-2 text-right font-semibold">Lots</th>
                <th className="px-3 py-2 text-right font-semibold">Entry → Exit</th>
                <th className="px-3 py-2 text-right font-semibold">Reason</th>
                <th className="px-4 py-2 text-right font-semibold">P&L</th>
              </tr>
            </thead>
            <tbody>
              {trades.map((t) => {
                const d = digitsFor(metas, t.symbol)
                return (
                  <tr key={t.id} className="row-hover border-b border-line/40 last:border-0">
                    <td className="num px-4 py-2 text-slate-500">{fmt.dateTime(t.closedAt || '')}</td>
                    <td className="px-3 py-2 font-medium text-slate-300">{t.symbol}</td>
                    <td className={`px-3 py-2 uppercase ${t.side === 'long' ? 'text-up' : 'text-down'}`}>{t.side}</td>
                    <td className="num px-3 py-2 text-right text-slate-400">{t.lots.toFixed(2)}</td>
                    <td className="num px-3 py-2 text-right text-slate-400">
                      {fmt.price(t.entryPrice, d)} → {t.exitPrice !== null ? fmt.price(t.exitPrice, d) : '—'}
                    </td>
                    <td className="px-3 py-2 text-right text-[10px] uppercase text-slate-500">
                      {REASON[t.closeReason ?? ''] ?? t.closeReason ?? '—'}
                    </td>
                    <td className={`num px-4 py-2 text-right font-semibold ${t.pnl >= 0 ? 'text-up' : 'text-down'}`}>
                      {fmt.signedMoney(t.pnl)}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  )
}
