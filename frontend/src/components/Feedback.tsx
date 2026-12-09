import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react'
import type { Toast } from '../hooks/useTerminal'

const STYLE = {
  ok: { border: 'border-up/40', icon: CheckCircle2, color: 'text-up' },
  error: { border: 'border-down/40', icon: AlertTriangle, color: 'text-down' },
  info: { border: 'border-cyan/40', icon: Info, color: 'text-cyan' },
} as const

export function ToastHost({ toast, onDismiss }: { toast: Toast | null; onDismiss: () => void }) {
  if (!toast) return null
  const style = STYLE[toast.kind]
  const Icon = style.icon
  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 w-[min(360px,calc(100vw-2.5rem))]">
      <div
        key={toast.id}
        className={`pointer-events-auto animate-riseIn rounded-xl border ${style.border} bg-ink-850/95 p-3 shadow-panel backdrop-blur`}
      >
        <div className="flex items-start gap-2">
          <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${style.color}`} />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-slate-100">{toast.title}</p>
            {toast.lines?.filter(Boolean).map((line, i) => (
              <p key={i} className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                {line}
              </p>
            ))}
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="rounded p-0.5 text-slate-500 transition-colors hover:text-slate-200"
            aria-label="Dismiss notification"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  )
}

export function ArmDialog({
  open,
  reason,
  onClose,
  onConfirm,
}: {
  open: boolean
  reason: string
  onClose: () => void
  onConfirm: (phrase: string) => Promise<void>
}) {
  const [phrase, setPhrase] = useState('')
  const [busy, setBusy] = useState(false)
  const target = 'ENABLE LIVE TRADING'

  useEffect(() => {
    if (!open) {
      setPhrase('')
      setBusy(false)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  const confirm = async () => {
    setBusy(true)
    await onConfirm(phrase)
    setBusy(false)
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink-950/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md animate-riseIn rounded-xl border border-down/30 bg-ink-850 p-5 shadow-panel">
        <div className="flex items-start gap-3">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-down/40 bg-down/10">
            <AlertTriangle className="h-4 w-4 text-down" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">Arm live MT5 routing</h2>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              Every order you submit from this terminal will be forwarded to your MetaTrader 5 account with real
              capital. Only continue if you understand the risk.
            </p>
          </div>
        </div>

        <ul className="mt-4 space-y-1 rounded-lg border border-line/70 bg-ink-900/60 p-3 text-[11px] text-slate-400">
          <li>• Live trading must be enabled on the server by the operator.</li>
          <li>• The MT5 bridge must be connected and healthy.</li>
          <li>• The kill switch stays available at all times.</li>
        </ul>

        <div className="mt-4">
          <label className="label" htmlFor="arm-phrase">
            Type <span className="text-slate-200">{target}</span> to confirm
          </label>
          <input
            id="arm-phrase"
            className="input mt-1"
            value={phrase}
            onChange={(e) => setPhrase(e.target.value)}
            placeholder={target}
            autoComplete="off"
          />
        </div>

        {reason && <p className="mt-2 text-[11px] text-amber-400">{reason}</p>}

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn-ghost text-[12px]">
            Cancel
          </button>
          <button
            type="button"
            onClick={confirm}
            disabled={phrase.trim().toUpperCase() !== target || busy}
            className="btn bg-down text-[12px] font-semibold text-white hover:bg-down/90"
          >
            {busy ? 'Arming…' : 'Arm live routing'}
          </button>
        </div>
      </div>
    </div>
  )
}
