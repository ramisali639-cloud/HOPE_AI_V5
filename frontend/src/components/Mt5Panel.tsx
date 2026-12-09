import { Check, Lock, Plug, Server, Unplug, X } from 'lucide-react'
import { fmt } from '../lib/format'
import type { Gates, Mt5Status } from '../lib/types'
import { Panel } from './ui'

function GateRow({ ok, label }: { ok: boolean; label: string }) {
  return (
    <div className="flex items-center gap-2 text-[11px]">
      <span
        className={`grid h-4 w-4 place-items-center rounded-full border ${
          ok ? 'border-up/40 bg-up/10 text-up' : 'border-line bg-ink-800 text-slate-600'
        }`}
      >
        {ok ? <Check className="h-2.5 w-2.5" /> : <X className="h-2.5 w-2.5" />}
      </span>
      <span className={ok ? 'text-slate-300' : 'text-slate-500'}>{label}</span>
    </div>
  )
}

export function Mt5Panel({
  mt5,
  gates,
  onArm,
  onDisarm,
}: {
  mt5: Mt5Status
  gates: Gates
  onArm: () => void
  onDisarm: () => void
}) {
  const connected = mt5.connected

  return (
    <Panel
      title="MT5 Bridge"
      subtitle={connected ? mt5.server || 'MetaTrader 5' : 'Not connected'}
      right={
        <span
          className={`chip ${connected ? 'border-up/40 bg-up/10 text-up' : 'border-line bg-ink-800/70 text-slate-400'}`}
        >
          <span className={`h-1.5 w-1.5 rounded-full ${connected ? 'animate-pulseDot bg-up' : 'bg-slate-600'}`} />
          {connected ? 'ONLINE' : 'OFFLINE'}
        </span>
      }
      bodyClass="p-4 space-y-3"
    >
      {connected ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
          {[
            ['Login', mt5.login || '—'],
            ['Server', mt5.server || '—'],
            ['Balance', fmt.money(mt5.balance)],
            ['Equity', fmt.money(mt5.equity)],
            ['Leverage', mt5.leverage ? `1:${mt5.leverage}` : '—'],
            ['Latency', mt5.latencyMs !== null ? `${mt5.latencyMs} ms` : '—'],
          ].map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-2">
              <span className="text-slate-500">{label}</span>
              <span className="num truncate text-slate-300">{value}</span>
            </div>
          ))}
        </div>
      ) : (
        <div className="flex items-start gap-2 rounded-lg border border-line/70 bg-ink-900/50 px-3 py-2.5 text-[11px] leading-relaxed text-slate-400">
          {mt5.configured ? <Unplug className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-400" /> : <Plug className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />}
          <span>
            {mt5.configured
              ? `Bridge configured but unreachable. ${mt5.error}`
              : 'No bridge configured. Point MT5_BRIDGE_URL at your MetaTrader 5 bridge to read a real account. Orders stay on the paper broker until then.'}
          </span>
        </div>
      )}

      <div className="space-y-1.5 rounded-lg border border-line/70 bg-ink-900/50 px-3 py-2.5">
        <div className="label mb-1 flex items-center gap-1.5">
          <Server className="h-3 w-3" /> Live routing gates
        </div>
        <GateRow ok={gates.serverLiveEnabled} label="Server live flag enabled" />
        <GateRow ok={gates.bridgeConnected} label="MT5 bridge connected" />
        <GateRow ok={gates.armed} label="Armed in terminal" />
      </div>

      <p className="text-[11px] leading-relaxed text-slate-500">{gates.reason}</p>

      {gates.armed ? (
        <button
          type="button"
          onClick={onDisarm}
          className="btn w-full border border-down/40 bg-down/10 py-1.5 text-[11px] text-down hover:bg-down/20"
        >
          <Lock className="h-3.5 w-3.5" /> Disarm live routing
        </button>
      ) : (
        <button
          type="button"
          onClick={onArm}
          disabled={!gates.serverLiveEnabled || !gates.bridgeConnected}
          className="btn-ghost w-full py-1.5 text-[11px]"
          title={gates.reason}
        >
          <Lock className="h-3.5 w-3.5" /> Arm live routing
        </button>
      )}
    </Panel>
  )
}
