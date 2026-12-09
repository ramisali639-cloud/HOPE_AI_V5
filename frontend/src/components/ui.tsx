import type { ReactNode } from 'react'

export function Panel({
  title,
  subtitle,
  right,
  children,
  className = '',
  bodyClass = '',
}: {
  title?: string
  subtitle?: string
  right?: ReactNode
  children: ReactNode
  className?: string
  bodyClass?: string
}) {
  return (
    <section className={`panel ${className}`}>
      {(title || right) && (
        <div className="panel-head">
          <div className="min-w-0">
            {title && <h2 className="panel-title">{title}</h2>}
            {subtitle && <p className="mt-0.5 truncate text-[11px] text-slate-500">{subtitle}</p>}
          </div>
          {right && <div className="shrink-0">{right}</div>}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  )
}

export function Stat({
  label,
  value,
  sub,
  tone = 'default',
  mono = true,
}: {
  label: string
  value: ReactNode
  sub?: ReactNode
  tone?: 'default' | 'up' | 'down' | 'muted'
  mono?: boolean
}) {
  const toneClass =
    tone === 'up' ? 'text-up' : tone === 'down' ? 'text-down' : tone === 'muted' ? 'text-slate-500' : 'text-slate-100'
  return (
    <div>
      <div className="label">{label}</div>
      <div className={`mt-1 text-[15px] font-semibold leading-none ${mono ? 'num' : ''} ${toneClass}`}>{value}</div>
      {sub && <div className="mt-1 text-[11px] text-slate-500">{sub}</div>}
    </div>
  )
}

export function Sparkline({
  values,
  color,
  width = 84,
  height = 28,
}: {
  values: number[]
  color: string
  width?: number
  height?: number
}) {
  if (!values || values.length < 2) {
    return <svg width={width} height={height} aria-hidden />
  }
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width
    const y = height - 2 - ((v - min) / span) * (height - 4)
    return [x, y] as const
  })
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ')
  const area = `${line} L${width} ${height} L0 ${height} Z`
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden className="overflow-visible">
      <path d={area} fill={color} opacity={0.13} />
      <path d={line} fill="none" stroke={color} strokeWidth={1.5} strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

export function ConfidenceRing({ value, color, size = 78 }: { value: number; color: string; size?: number }) {
  const stroke = 5
  const radius = (size - stroke) / 2
  const circumference = 2 * Math.PI * radius
  const pct = Math.max(0, Math.min(100, value))
  const dash = (pct / 100) * circumference
  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#1b2635" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference - dash}`}
          style={{ transition: 'stroke-dasharray 0.5s ease' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-[17px] font-semibold leading-none text-slate-100">{Math.round(pct)}</span>
        <span className="mt-0.5 text-[8px] font-semibold uppercase tracking-[0.14em] text-slate-500">conf</span>
      </div>
    </div>
  )
}

export function Gauge({
  value,
  color,
  label,
  right,
}: {
  value: number
  color: string
  label: string
  right?: ReactNode
}) {
  const pct = Math.max(0, Math.min(100, value))
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <span className="label">{label}</span>
        <span className="num text-[11px] text-slate-400">{right}</span>
      </div>
      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-700">
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
    </div>
  )
}

export function VoteBar({ vote }: { vote: number }) {
  const clamped = Math.max(-1, Math.min(1, vote))
  const width = Math.abs(clamped) * 50
  const positive = clamped >= 0
  const color = positive ? '#22c55e' : '#f43f5e'
  return (
    <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-ink-700">
      <div className="absolute left-1/2 top-0 h-full w-px bg-line" />
      <div
        className="absolute top-0 h-full rounded-full transition-all duration-500"
        style={{
          width: `${width}%`,
          backgroundColor: color,
          left: positive ? '50%' : `${50 - width}%`,
          opacity: Math.abs(clamped) < 0.05 ? 0.25 : 1,
        }}
      />
    </div>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="px-4 py-8 text-center text-[12px] text-slate-500">{children}</div>
}
