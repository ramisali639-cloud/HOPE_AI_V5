import { AlertTriangle, BrainCircuit, ShieldAlert, Target } from 'lucide-react'
import { fmt } from '../lib/format'
import type { Signal, SymbolMeta } from '../lib/types'
import { ConfidenceRing, Empty, Panel, VoteBar } from './ui'

const DIR = {
  LONG: { color: '#22c55e', text: 'text-up', chip: 'border-up/40 bg-up/10 text-up', label: 'LONG' },
  SHORT: { color: '#f43f5e', text: 'text-down', chip: 'border-down/40 bg-down/10 text-down', label: 'SHORT' },
  NEUTRAL: { color: '#94a3b8', text: 'text-slate-400', chip: 'border-line bg-ink-800 text-slate-400', label: 'NEUTRAL' },
} as const

export function SignalCard({ signal, meta }: { signal: Signal | undefined; meta: SymbolMeta }) {
  if (!signal || !signal.agents?.length) {
    return (
      <Panel title="AI Signal Engine" subtitle={meta.symbol}>
        <Empty>Agents are warming up on the {meta.symbol} tape…</Empty>
      </Panel>
    )
  }

  const dir = DIR[signal.direction]
  const active = signal.direction !== 'NEUTRAL'

  return (
    <Panel
      title="AI Signal Engine"
      subtitle={`${meta.symbol} · ${signal.regime} regime`}
      right={
        <span className="chip border-line bg-ink-800/70 text-[10px] text-slate-400">
          <BrainCircuit className="h-3 w-3" /> 4 agents
        </span>
      }
      bodyClass="p-4 space-y-4"
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <span className={`chip text-[11px] font-bold tracking-wider ${dir.chip}`}>{dir.label}</span>
          <div className="mt-2 flex items-baseline gap-2">
            <span className={`num text-[22px] font-semibold leading-none ${dir.text}`}>
              {fmt.price(signal.entry, meta.digits)}
            </span>
            <span className="text-[11px] text-slate-500">entry</span>
          </div>
          <div className="mt-1 text-[11px] text-slate-500">
            score <span className="num text-slate-300">{signal.score > 0 ? '+' : ''}{signal.score.toFixed(2)}</span>
            {active && (
              <>
                {' · '}R:R <span className="num text-slate-300">{signal.rr.toFixed(2)}</span>
              </>
            )}
          </div>
        </div>
        <ConfidenceRing value={signal.confidence} color={dir.color} />
      </div>

      {active ? (
        <div className="grid grid-cols-4 gap-2">
          {[
            { label: 'Entry', value: signal.entry, cls: 'text-slate-100' },
            { label: 'Stop', value: signal.sl, cls: 'text-down' },
            { label: 'TP1', value: signal.tp1, cls: 'text-up' },
            { label: 'TP2', value: signal.tp2, cls: 'text-up' },
          ].map((item) => (
            <div key={item.label} className="rounded-lg border border-line/70 bg-ink-900/60 px-2 py-1.5">
              <div className="text-[9px] font-semibold uppercase tracking-[0.1em] text-slate-500">{item.label}</div>
              <div className={`num mt-0.5 text-[12px] font-semibold ${item.cls}`}>
                {fmt.price(item.value, meta.digits)}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-lg border border-line/70 bg-ink-900/60 px-3 py-2.5 text-[11px] text-slate-400">
          <Target className="h-3.5 w-3.5 shrink-0 text-slate-500" />
          No edge: the agents disagree. HOPE AI is waiting for a cleaner setup.
        </div>
      )}

      <div className="space-y-2.5">
        <div className="label">Agent consensus</div>
        {signal.agents.map((agent) => (
          <div key={agent.key}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] text-slate-300">{agent.name}</span>
              <span
                className={`num text-[11px] font-medium ${
                  agent.vote > 0.05 ? 'text-up' : agent.vote < -0.05 ? 'text-down' : 'text-slate-500'
                }`}
              >
                {agent.vote > 0 ? '+' : ''}
                {agent.vote.toFixed(2)}
              </span>
            </div>
            <div className="mt-1">
              <VoteBar vote={agent.vote} />
            </div>
          </div>
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="label">Why</div>
        <ul className="space-y-1">
          {signal.rationale.map((line, i) => (
            <li key={i} className="flex gap-1.5 text-[11px] leading-relaxed text-slate-400">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-cyan/70" />
              {line}
            </li>
          ))}
        </ul>
      </div>

      {signal.warnings.length > 0 && (
        <div className="space-y-1 rounded-lg border border-amber-500/25 bg-amber-500/[0.07] px-3 py-2">
          {signal.warnings.map((w, i) => (
            <div key={i} className="flex gap-1.5 text-[11px] leading-relaxed text-amber-300/90">
              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
              {w}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-start gap-1.5 border-t border-line/70 pt-3 text-[11px] text-slate-500">
        <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0" />
        {signal.invalidation || 'No invalidation level for a neutral signal.'}
      </div>
    </Panel>
  )
}
