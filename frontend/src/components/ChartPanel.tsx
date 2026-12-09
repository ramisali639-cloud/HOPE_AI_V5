import { useEffect, useMemo, useRef, useState } from 'react'
import { ColorType, CrosshairMode, LineStyle, createChart } from 'lightweight-charts'
import type { IChartApi, IPriceLine, ISeriesApi, UTCTimestamp } from 'lightweight-charts'
import { Loader2 } from 'lucide-react'
import { api } from '../lib/api'
import { fmt } from '../lib/format'
import type { Signal, SymbolMeta, SymbolTick } from '../lib/types'

const TIMEFRAMES = ['1m', '5m', '15m', '1h'] as const
type Timeframe = (typeof TIMEFRAMES)[number]

function ema(values: number[], period: number): number[] {
  if (!values.length) return []
  const k = 2 / (period + 1)
  const out = [values[0]]
  for (let i = 1; i < values.length; i += 1) out.push(values[i] * k + out[i - 1] * (1 - k))
  return out
}

export function ChartPanel({
  meta,
  tick,
  signal,
  timeframe,
  onTimeframe,
}: {
  meta: SymbolMeta
  tick: SymbolTick
  signal: Signal | undefined
  timeframe: Timeframe
  onTimeframe: (tf: Timeframe) => void
}) {
  const holder = useRef<HTMLDivElement | null>(null)
  const chartRef = useRef<IChartApi | null>(null)
  const candleRef = useRef<ISeriesApi<'Candlestick'> | null>(null)
  const volRef = useRef<ISeriesApi<'Histogram'> | null>(null)
  const emaFastRef = useRef<ISeriesApi<'Line'> | null>(null)
  const emaSlowRef = useRef<ISeriesApi<'Line'> | null>(null)
  const linesRef = useRef<IPriceLine[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const up = tick.change >= 0
  const liveCandle = tick.last?.[timeframe] ?? null

  // Build the chart once, reload data whenever the instrument or timeframe changes.
  useEffect(() => {
    const el = holder.current
    if (!el) return
    let disposed = false

    const chart = createChart(el, {
      autoSize: true,
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: '#7c8ba1',
        fontFamily: '"JetBrains Mono", ui-monospace, monospace',
        fontSize: 11,
      },
      grid: {
        vertLines: { color: 'rgba(27,38,53,0.5)' },
        horzLines: { color: 'rgba(27,38,53,0.5)' },
      },
      rightPriceScale: { borderColor: '#1b2635', scaleMargins: { top: 0.08, bottom: 0.22 } },
      timeScale: {
        borderColor: '#1b2635',
        timeVisible: true,
        secondsVisible: false,
        rightOffset: 4,
        barSpacing: 8,
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: { color: '#334155', width: 1, style: LineStyle.Dotted, labelBackgroundColor: '#1b2635' },
        horzLine: { color: '#334155', width: 1, style: LineStyle.Dotted, labelBackgroundColor: '#1b2635' },
      },
      handleScale: { axisPressedMouseMove: { time: true, price: false } },
    })
    chartRef.current = chart

    const candleSeries = chart.addCandlestickSeries({
      upColor: '#22c55e',
      downColor: '#f43f5e',
      wickUpColor: '#22c55e',
      wickDownColor: '#f43f5e',
      borderVisible: false,
      priceFormat: { type: 'price', precision: meta.digits, minMove: meta.point },
    })
    candleRef.current = candleSeries

    const volSeries = chart.addHistogramSeries({
      priceFormat: { type: 'volume' },
      priceScaleId: 'vol',
      color: 'rgba(56,189,248,0.35)',
    })
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } })
    volRef.current = volSeries

    emaFastRef.current = chart.addLineSeries({
      color: 'rgba(56,189,248,0.85)',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    })
    emaSlowRef.current = chart.addLineSeries({
      color: 'rgba(245,194,75,0.8)',
      lineWidth: 1,
      priceLineVisible: false,
      lastValueVisible: false,
      crosshairMarkerVisible: false,
    })

    setLoading(true)
    setError('')
    api
      .candles(meta.symbol, timeframe, 320)
      .then(({ candles }) => {
        if (disposed || !candles.length) return
        candleSeries.setData(
          candles.map((c) => ({
            time: c.t as UTCTimestamp,
            open: c.o,
            high: c.h,
            low: c.l,
            close: c.c,
          })),
        )
        volSeries.setData(
          candles.map((c) => ({
            time: c.t as UTCTimestamp,
            value: c.v,
            color: c.c >= c.o ? 'rgba(34,197,94,0.28)' : 'rgba(244,63,94,0.28)',
          })),
        )
        const closes = candles.map((c) => c.c)
        const fast = ema(closes, 21)
        const slow = ema(closes, 50)
        emaFastRef.current?.setData(candles.map((c, i) => ({ time: c.t as UTCTimestamp, value: fast[i] })))
        emaSlowRef.current?.setData(candles.map((c, i) => ({ time: c.t as UTCTimestamp, value: slow[i] })))
        chart.timeScale().setVisibleLogicalRange({ from: candles.length - 95, to: candles.length + 3 })
        setLoading(false)
      })
      .catch((err: unknown) => {
        if (disposed) return
        setError(err instanceof Error ? err.message : 'Chart data unavailable')
        setLoading(false)
      })

    return () => {
      disposed = true
      linesRef.current = []
      chart.remove()
      chartRef.current = null
      candleRef.current = null
      volRef.current = null
      emaFastRef.current = null
      emaSlowRef.current = null
    }
  }, [meta.symbol, timeframe, meta.digits, meta.point])

  // Stream the forming candle into the chart.
  useEffect(() => {
    if (!liveCandle || !candleRef.current) return
    try {
      candleRef.current.update({
        time: liveCandle.t as UTCTimestamp,
        open: liveCandle.o,
        high: liveCandle.h,
        low: liveCandle.l,
        close: liveCandle.c,
      })
      volRef.current?.update({
        time: liveCandle.t as UTCTimestamp,
        value: liveCandle.v,
        color: liveCandle.c >= liveCandle.o ? 'rgba(34,197,94,0.28)' : 'rgba(244,63,94,0.28)',
      })
    } catch {
      /* out-of-order tick while the series reloads */
    }
  }, [liveCandle?.t, liveCandle?.o, liveCandle?.h, liveCandle?.l, liveCandle?.c, liveCandle?.v])

  // AI trade plan drawn straight onto the price axis.
  useEffect(() => {
    const series = candleRef.current
    if (!series) return
    linesRef.current.forEach((line) => {
      try {
        series.removePriceLine(line)
      } catch {
        /* series was recreated */
      }
    })
    linesRef.current = []
    if (!signal || signal.direction === 'NEUTRAL') return
    const add = (price: number, color: string, title: string, style: LineStyle) => {
      const line = series.createPriceLine({
        price,
        color,
        lineWidth: 1,
        lineStyle: style,
        axisLabelVisible: true,
        title,
      })
      linesRef.current.push(line)
    }
    add(signal.entry, '#94a3b8', 'AI ENTRY', LineStyle.Dotted)
    add(signal.sl, '#f43f5e', 'SL', LineStyle.Dashed)
    add(signal.tp1, '#22c55e', 'TP1', LineStyle.Dashed)
    add(signal.tp2, '#22c55e', 'TP2', LineStyle.Dashed)
  }, [signal?.ts, signal?.entry, signal?.sl, signal?.tp1, signal?.tp2, signal?.direction, timeframe, meta.symbol])

  const range = useMemo(() => {
    const high = Math.max(tick.sessionHigh, tick.price)
    const low = Math.min(tick.sessionLow, tick.price)
    const pos = high > low ? ((tick.price - low) / (high - low)) * 100 : 50
    return { high, low, pos }
  }, [tick.sessionHigh, tick.sessionLow, tick.price])

  return (
    <section className="panel overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line/70 px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: meta.accent }} />
            <span className="text-sm font-semibold text-white">{meta.name}</span>
            <span className="chip border-line bg-ink-800/70 text-slate-400">{meta.symbol}</span>
            <span className="hidden text-[11px] text-slate-500 sm:inline">{meta.blurb}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className={`num text-[26px] font-semibold leading-none ${up ? 'text-up' : 'text-down'}`}>
              {fmt.price(tick.price, meta.digits)}
            </span>
            <span className={`num text-[13px] font-medium ${up ? 'text-up' : 'text-down'}`}>
              {up ? '+' : ''}
              {fmt.price(tick.change, meta.digits)} ({fmt.pct(tick.changePct)})
            </span>
            <span className="text-[11px] text-slate-500">session</span>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <div className="inline-flex overflow-hidden rounded-lg border border-line bg-ink-900/70">
            {TIMEFRAMES.map((tf) => (
              <button
                key={tf}
                type="button"
                onClick={() => onTimeframe(tf)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold uppercase tracking-wide transition-colors ${
                  tf === timeframe ? 'bg-cyan/15 text-cyan' : 'text-slate-500 hover:text-slate-200'
                }`}
              >
                {tf}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[11px]">
            <span className="text-slate-500">
              BID <span className="num text-slate-300">{fmt.price(tick.bid, meta.digits)}</span>
            </span>
            <span className="text-slate-500">
              ASK <span className="num text-slate-300">{fmt.price(tick.ask, meta.digits)}</span>
            </span>
            <span className="text-slate-500">
              SPR <span className="num text-slate-300">{fmt.price(tick.spread, meta.digits + 1)}</span>
            </span>
          </div>
        </div>
      </div>

      <div className="relative h-[380px] w-full sm:h-[440px]">
        <div ref={holder} className="h-full w-full" />
        {loading && (
          <div className="absolute inset-0 grid place-items-center bg-ink-850/40">
            <div className="flex items-center gap-2 text-[12px] text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin" /> Loading {meta.symbol} candles…
            </div>
          </div>
        )}
        {error && !loading && (
          <div className="absolute inset-0 grid place-items-center text-[12px] text-down">{error}</div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t border-line/70 px-4 py-2.5 text-[11px]">
        <span className="flex items-center gap-1.5 text-slate-500">
          <span className="h-0.5 w-4 rounded bg-cyan" /> EMA 21
        </span>
        <span className="flex items-center gap-1.5 text-slate-500">
          <span className="h-0.5 w-4 rounded bg-gold" /> EMA 50
        </span>
        <div className="ml-auto flex min-w-[180px] flex-1 items-center gap-2">
          <span className="num text-slate-500">{fmt.price(range.low, meta.digits)}</span>
          <div className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-ink-700">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-cyan/50 to-cyan"
              style={{ width: `${range.pos}%` }}
            />
          </div>
          <span className="num text-slate-500">{fmt.price(range.high, meta.digits)}</span>
        </div>
      </div>
    </section>
  )
}
