import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api } from '../lib/api'
import type { Overview, StreamPayload, TerminalState, Trade } from '../lib/types'

export type Toast = { id: number; kind: 'ok' | 'error' | 'info'; title: string; lines?: string[] }

type Connection = 'connecting' | 'live' | 'reconnecting' | 'offline'

function wsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/ws/stream`
}

export function useTerminal() {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [stream, setStream] = useState<StreamPayload | null>(null)
  const [connection, setConnection] = useState<Connection>('connecting')
  const [trades, setTrades] = useState<Trade[]>([])
  const [toast, setToast] = useState<Toast | null>(null)
  const [fatal, setFatal] = useState<string | null>(null)
  const toastId = useRef(0)
  const socketRef = useRef<WebSocket | null>(null)

  const notify = useCallback((kind: Toast['kind'], title: string, lines?: string[]) => {
    toastId.current += 1
    setToast({ id: toastId.current, kind, title, lines })
  }, [])

  const dismissToast = useCallback(() => setToast(null), [])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.kind === 'error' ? 7000 : 4000)
    return () => clearTimeout(timer)
  }, [toast])

  const refresh = useCallback(async () => {
    try {
      const data = await api.overview()
      setOverview(data)
      setTrades(data.trades)
      setFatal(null)
    } catch (err) {
      setFatal(err instanceof Error ? err.message : 'Unable to reach the trading engine')
    }
  }, [])

  const refreshTrades = useCallback(async () => {
    try {
      const data = await api.trades(40)
      setTrades(data.trades)
    } catch {
      /* non critical */
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  // Live websocket with exponential backoff.
  useEffect(() => {
    let cancelled = false
    let attempt = 0
    let timer: number | undefined

    const connect = () => {
      if (cancelled) return
      let socket: WebSocket
      try {
        socket = new WebSocket(wsUrl())
      } catch {
        setConnection('offline')
        return
      }
      socketRef.current = socket
      setConnection((prev) => (prev === 'live' ? prev : 'connecting'))

      socket.onopen = () => {
        attempt = 0
        setConnection('live')
      }
      socket.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data) as StreamPayload | { type: string }
          if ((payload as StreamPayload).type !== 'stream') return
          setStream(payload as StreamPayload)
          setConnection('live')
        } catch {
          /* ignore malformed frames */
        }
      }
      socket.onerror = () => socket.close()
      socket.onclose = () => {
        if (cancelled) return
        setConnection('reconnecting')
        attempt += 1
        timer = window.setTimeout(connect, Math.min(1000 * 2 ** attempt, 8000))
      }
    }

    connect()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
      socketRef.current?.close()
    }
  }, [])

  const state: TerminalState | null = useMemo(() => {
    if (stream) return stream
    if (overview) return overview
    return null
  }, [stream, overview])

  const placeOrder = useCallback(
    async (payload: Parameters<typeof api.placeOrder>[0]) => {
      try {
        const result = await api.placeOrder(payload)
        if (result.ok) {
          notify(
            'ok',
            result.routed === 'live' ? 'Order sent to MT5' : 'Paper position opened',
            [
              `${payload.side === 'long' ? 'Buy' : 'Sell'} ${payload.lots} ${payload.symbol}` +
                (payload.sl ? ` · SL ${payload.sl}` : ''),
            ],
          )
          void refresh()
        } else {
          notify('error', 'Order rejected', result.errors)
        }
        return result
      } catch (err) {
        notify('error', 'Order failed', [err instanceof Error ? err.message : 'Unknown error'])
        return { ok: false } as const
      }
    },
    [notify, refresh],
  )

  const closePosition = useCallback(
    async (id: number) => {
      try {
        await api.closePosition(id)
        notify('ok', 'Position closed')
        void refresh()
        void refreshTrades()
      } catch (err) {
        notify('error', 'Could not close position', [err instanceof Error ? err.message : 'Unknown error'])
      }
    },
    [notify, refresh, refreshTrades],
  )

  const closeAll = useCallback(async () => {
    try {
      const res = await api.closeAll()
      notify('ok', 'All positions closed', [`${res.closed} position(s) flattened`])
      void refresh()
      void refreshTrades()
    } catch (err) {
      notify('error', 'Could not flatten', [err instanceof Error ? err.message : 'Unknown error'])
    }
  }, [notify, refresh, refreshTrades])

  const toggleKillSwitch = useCallback(
    async (active: boolean) => {
      try {
        await api.setKillSwitch(active)
        notify(active ? 'error' : 'info', active ? 'Kill switch engaged' : 'Kill switch released', [
          active ? 'All positions were flattened and new orders are blocked.' : 'Trading is allowed again.',
        ])
        void refresh()
      } catch (err) {
        notify('error', 'Kill switch failed', [err instanceof Error ? err.message : 'Unknown error'])
      }
    },
    [notify, refresh],
  )

  const saveLimits = useCallback(
    async (limits: Parameters<typeof api.saveLimits>[0]) => {
      try {
        await api.saveLimits(limits)
        notify('ok', 'Risk limits updated')
        void refresh()
      } catch (err) {
        notify('error', 'Could not save limits', [err instanceof Error ? err.message : 'Unknown error'])
      }
    },
    [notify, refresh],
  )

  const armLive = useCallback(
    async (armed: boolean, confirm: string) => {
      try {
        const res = await api.armLive(armed, confirm)
        if (res.ok) {
          notify(armed ? 'ok' : 'info', armed ? 'Live routing armed' : 'Live routing disarmed', [
            armed ? 'Orders will now be forwarded to the MT5 bridge.' : 'Orders stay on the paper broker.',
          ])
          void refresh()
        } else {
          notify('error', 'Cannot arm live trading', res.errors)
        }
        return res
      } catch (err) {
        notify('error', 'Arming failed', [err instanceof Error ? err.message : 'Unknown error'])
        return { ok: false, errors: ['Request failed'] }
      }
    },
    [notify, refresh],
  )

  return {
    state,
    overview,
    connection,
    trades,
    toast,
    fatal,
    notify,
    dismissToast,
    refresh,
    refreshTrades,
    placeOrder,
    closePosition,
    closeAll,
    toggleKillSwitch,
    saveLimits,
    armLive,
  }
}
