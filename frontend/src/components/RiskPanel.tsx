import { useEffect, useState } from 'react'
import { Ban, Save, ShieldCheck, ShieldAlert, Siren } from 'lucide-react'
import { fmt } from '../lib/format'
import type { Account, Limits, Position } from '../lib/types'
import { Gauge, Panel } from './ui'

const STATUS = {
  healthy: { chip: 'border-up/40 bg-up/10 text-up', label: 'Within limits', icon: ShieldCheck },
  caution: { chip: 'border-amber-500/40 bg-amber-500/10 text-amber-400', label: 'Caution', icon: ShieldAlert },
  blocked: { chip: 'border-down/40 bg-down/10 text-down', label: 'Blocked', icon: Ban },
} as const

export function RiskPanel({
  account,
  positions,
  limits,
  onSaveLimits,
  onFlatten,
  onKill,
}: {
  account: Account
  positions: Position[]
  limits: Limits
  onSaveLimits: (limits: Partial<Limits>) => void
  onFlatten: () => void
  onKill: () => void
}) {
  const status = STATUS[account.status] ?? STATUS.healthy
  const StatusIcon = status.icon
  const [draft, setDraft] = useState({
    riskPerTradePct: String(limits.riskPerTradePct),
    maxDailyLossPct: String(limits.maxDailyLossPct),
    maxPositions: String(limits.maxPositions),
    maxLots: String(limits.maxLots),
  })

  useEffect(() => {
    setDraft({
      riskPerTradePct: String(limits.riskPerTradePct),
      maxDailyLossPct: String(limits.maxDailyLossPct),
      maxPositions: String(limits.maxPositions),
      maxLots: String(limits.maxLots),
    })
  }, [limits.riskPerTradePct, limits.maxDailyLossPct, limits.maxPositions, limits.maxLots])

  const save = () => {
    onSaveLimits({
      riskPerTradePct: Number.parseFloat(draft.riskPerTradePct),
      maxDailyLossPct: Number.parseFloat(draft.maxDailyLossPct),
      maxPositions: Number.parseInt(draft.maxPositions, 10),
      maxLots: Number.parseFloat(draft.maxLots),
    })
  }

  return (
    <Panel
      title="Risk Desk"
      right={
        <span className={`chip ${status.chip}`}>
          <StatusIcon className="h-3 w-3" /> {status.label}
        </span>
      }
      bodyClass="p-4 space-y-4"
    >
      <div className="space-y-3">
        <Gauge
          label="Daily loss used"
          value={account.dailyLossUsedPct}
          color={account.dailyLossUsedPct > 80 ? '#f43f5e' : account.dailyLossUsedPct > 50 ? '#f59e0b' : '#22c55e'}
          right={`${account.dailyLossUsedPct.toFixed(0)}% of ${fmt.money(account.dailyLossLimitUsd, 0)}`}
        />
        <Gauge
          label="Drawdown from peak"
          value={Math.min(100, account.drawdownPct * 10)}
          color={account.drawdownPct > 5 ? '#f43f5e' : '#38bdf8'}
          right={`${account.drawdownPct.toFixed(2)}%`}
        />
        <Gauge
          label="Open risk"
          value={Math.min(100, account.openRiskPct * 20)}
          color={account.openRiskPct > 1.5 ? '#f59e0b' : '#22c55e'}
          right={`${fmt.money(account.openRisk)} · ${account.openRiskPct.toFixed(2)}%`}
        />
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-t border-line/70 pt-3 text-[11px]">
        {[
          ['Balance', fmt.money(account.balance)],
          ['Equity', fmt.money(account.equity)],
          ['Exposure', fmt.money(account.exposure, 0)],
          ['Margin used', fmt.money(account.marginUsed, 0)],
          ['Free margin', fmt.money(account.freeMargin, 0)],
          ['Margin level', account.marginLevel ? `${account.marginLevel.toFixed(0)}%` : '—'],
        ].map(([label, value]) => (
          <div key={label} className="flex items-center justify-between gap-2">
            <span className="text-slate-500">{label}</span>
            <span className="num text-slate-300">{value}</span>
          </div>
        ))}
      </div>

      <div className="rounded-lg border border-line/70 bg-ink-900/50 p-3">
        <div className="label mb-2">Limits</div>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ['riskPerTradePct', 'Risk / trade %'],
              ['maxDailyLossPct', 'Daily loss %'],
              ['maxPositions', 'Max positions'],
              ['maxLots', 'Max lots'],
            ] as const
          ).map(([key, label]) => (
            <div key={key}>
              <span className="text-[10px] text-slate-500">{label}</span>
              <input
                className="input mt-1 px-2 py-1.5 text-[12px]"
                inputMode="decimal"
                value={draft[key]}
                onChange={(e) => setDraft((d) => ({ ...d, [key]: e.target.value }))}
                aria-label={label}
              />
            </div>
          ))}
        </div>
        <button type="button" onClick={save} className="btn-ghost mt-2 w-full py-1.5 text-[11px]">
          <Save className="h-3.5 w-3.5" /> Save limits
        </button>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onFlatten}
          disabled={positions.length === 0}
          className="btn border border-line bg-ink-800/60 py-1.5 text-[11px] text-slate-300 hover:text-white"
        >
          Flatten all
        </button>
        <button
          type="button"
          onClick={onKill}
          className={`btn py-1.5 text-[11px] ${
            account.killSwitch
              ? 'border border-up/40 bg-up/10 text-up'
              : 'border border-down/40 bg-down/10 text-down'
          }`}
        >
          <Siren className="h-3.5 w-3.5" /> {account.killSwitch ? 'Release' : 'Kill switch'}
        </button>
      </div>
    </Panel>
  )
}
