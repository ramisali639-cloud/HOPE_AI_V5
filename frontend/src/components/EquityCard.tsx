import { fmt } from '../lib/format'
import type { EquityPoint } from '../lib/types'
import { Panel } from './ui'

export function EquityCard({ curve }: { curve: EquityPoint[] }) {
  const values = curve.map((p) => p.equity)
  const hasData = values.length > 1
  const min = hasData ? Math.min(...values) : 0
  const max = hasData ? Math.max(...values) : 0
  const span = max - min || 1
  const width = 520
  const height = 120

  const points = values.map((v, i) => {
    const x = (i / Math.max(values.length - 1, 1)) * width
    const y = height - 6 - ((v - min) / span) * (height - 12)
    return [x, y] as const
  })
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const area = hasData ? `${line} L${width} ${height} L0 ${height} Z` : ''
  const current = values[values.length - 1] ?? 0
  const first = values[0] ?? current
  const change = current - first
  const up = change >= 0
  const stroke = up ? '#22c55e' : '#f43f5e'

  return (
    <Panel
      title="Equity Curve"
      right={
        <span className={`num text-[11px] font-medium ${up ? 'text-up' : 'text-down'}`}>
          {fmt.signedMoney(change)}
        </span>
      }
      bodyClass="p-4"
    >
      <div className="flex items-baseline justify-between gap-3">
        <div>
          <div className="label">Live equity</div>
          <div className="num text-[20px] font-semibold text-white">{fmt.money(current)}</div>
        </div>
        <div className="text-right text-[10px] text-slate-500">
          <div>
            high <span className="num text-slate-400">{fmt.money(max)}</span>
          </div>
          <div>
            low <span className="num text-slate-400">{fmt.money(min)}</span>
          </div>
        </div>
      </div>
      <div className="mt-3">
        {hasData ? (
          <svg viewBox={`0 0 ${width} ${height}`} className="h-[120px] w-full" preserveAspectRatio="none">
            <defs>
              <linearGradient id="equityFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={stroke} stopOpacity="0.28" />
                <stop offset="100%" stopColor={stroke} stopOpacity="0" />
              </linearGradient>
            </defs>
            <path d={area} fill="url(#equityFill)" />
            <path d={line} fill="none" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round" />
          </svg>
        ) : (
          <div className="grid h-[120px] place-items-center text-[11px] text-slate-600">
            Collecting equity samples…
          </div>
        )}
      </div>
    </Panel>
  )
}
