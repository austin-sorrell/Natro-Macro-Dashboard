'use client'
import { useAccountName } from './AccountNames'
import { useId } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  Activity,
  ChartNoAxesCombined,
  Clock3,
  TrendingUp,
  Layers3,
  Timer,
  ArrowUpRight,
  ArrowDownRight,
  Hexagon,
} from 'lucide-react'
import type { Data, Period, Scope, Value } from './model'
import { accounts, compact, duration, dateText, clock, COLORS } from './model'

export function RangePicker({
  period,
  onChange,
}: {
  period: Period
  onChange: (p: Period) => void
}) {
  return (
    <div className="range-switch" aria-label="Time range">
      {(['12h', '24h', '7d', '30d'] as Period[]).map((p) => (
        <button
          type="button"
          key={p}
          aria-pressed={period === p}
          onClick={() => onChange(p)}
        >
          {p.toUpperCase()}
        </button>
      ))}
    </div>
  )
}
function Change({
  value,
  base,
  label,
}: {
  value: Value
  base: Value
  label: string
}) {
  if (value == null || !base)
    return (
      <span>
        {label === 'vs. 24h avg' ? 'Current reported rate' : 'Past 24 hours'}
      </span>
    )
  const delta = (value / base - 1) * 100,
    Icon = delta >= 0 ? ArrowUpRight : ArrowDownRight
  return (
    <>
      <span className={'delta ' + (delta < 0 ? 'negative' : '')}>
        <Icon size={12} />
        {Math.abs(delta).toFixed(1)}%
      </span>
      <span>{label}</span>
    </>
  )
}
export function Metrics({ data }: { data: Data }) {
  const s = data.summary
  const metrics = [
    {
      title: 'Honey / Hour',
      v: s.hph,
      Icon: Activity,
      note: <Change value={s.hph} base={s.avg} label="vs. 24h avg" />,
    },
    {
      title: '24h Avg HPH',
      v: s.avg,
      Icon: ChartNoAxesCombined,
      note: (
        <Change value={s.avg} base={s.previous_avg} label="vs. previous 24h" />
      ),
    },
    {
      title: 'Session Honey',
      v: s.session,
      Icon: Hexagon,
      note: (
        <>
          <Timer size={13} />
          <span>{duration(s.uptime)} uptime</span>
        </>
      ),
    },
    {
      title: s.total == null ? '30-Day Honey' : 'Lifetime Honey',
      v: s.total ?? s.month,
      Icon: Layers3,
      note: (
        <>
          <Clock3 size={12} />
          <span>
            {s.total == null ? (
              'Observed session gains'
            ) : (
              <>
                30d gain <b>{compact(s.month)}</b>
              </>
            )}
          </span>
        </>
      ),
    },
  ]
  return (
    <div className="metric-strip">
      {metrics.map(({ title, v, Icon, note }) => (
        <section className="metric" key={title}>
          <div className="metric-label">
            <Icon size={16} />
            {title}
          </div>
          <div className="metric-value">{compact(v)}</div>
          <div className="metric-note">{note}</div>
        </section>
      ))}
    </div>
  )
}
function TickLabel(v: number) {
  if (v === 0) return '0'
  return compact(v, 1).replace(/\.0([KMBTQ])$/, '$1')
}
export function Production({
  data,
  period,
  setPeriod,
  scope,
  compare = false,
}: {
  data: Data
  period: Period
  setPeriod: (p: Period) => void
  scope: Scope
  compare?: boolean
}) {
  const gradient = useId().replace(/:/g, '')
  const accountName = useAccountName()
  const keys = scope === 'all' ? data.accounts.map((a) => a.id) : [scope]
  const xs = data.series,
    long = period === '7d' || period === '30d'
  const step = { '12h': 7200, '24h': 14400, '7d': 86400, '30d': 432000 }[period]
  const ticks: number[] = []
  for (
    let ts = Math.ceil(xs[0].ts / step) * step;
    ts <= xs[xs.length - 1].ts;
    ts += step
  )
    ticks.push(ts)
  const latest = xs.filter((point) => point.hph != null).at(-1)
  const axes = [
    <CartesianGrid
      key="grid"
      stroke="#2b2b30"
      strokeDasharray="3 5"
      vertical={false}
    />,
    <XAxis
      key="x"
      dataKey="ts"
      type="number"
      domain={['dataMin', 'dataMax']}
      ticks={ticks}
      tickFormatter={(ts) => (long ? dateText(ts) : clock(ts))}
      tickLine={false}
      axisLine={false}
      tickMargin={12}
      minTickGap={30}
      padding={{ left: 1, right: 4 }}
    />,
    <YAxis
      key="y"
      tickFormatter={TickLabel}
      axisLine={false}
      tickLine={false}
      width={42}
      tickMargin={9}
      tickCount={5}
      domain={[0, 'auto']}
    />,
    <Tooltip
      key="tooltip"
      labelFormatter={(ts) =>
        dateText(Number(ts)) + ' · ' + clock(Number(ts)) + ' EST'
      }
      formatter={(v: number, n: string) => [compact(v), n]}
      cursor={{ stroke: '#68645a', strokeDasharray: '3 4' }}
      contentStyle={{
        background: '#1c1c21',
        border: '1px solid #3b3b42',
        borderRadius: 6,
        fontSize: 12,
      }}
      labelStyle={{ color: '#bbb9b5', marginBottom: 4 }}
    />,
  ]
  const hasData = xs.some((x) => x.hph !== null)
  return (
    <section className="panel production">
      <div className="panel-head">
        <div className="panel-heading">
          <span className="heading-icon">
            <Activity size={18} />
          </span>
          <div>
            <h2>{compare ? 'Account comparison' : 'Honey production'}</h2>
            <p>
              {compare
                ? 'Honey per hour by account'
                : 'Honey per hour over time'}
            </p>
          </div>
        </div>
        <RangePicker period={period} onChange={setPeriod} />
      </div>
      <div className="plot">
        {hasData ? (
          <ResponsiveContainer width="100%" height="100%">
            {compare ? (
              <LineChart
                data={xs}
                margin={{ top: 10, right: 12, bottom: 6, left: 1 }}
              >
                {axes}
                {keys.map((k) => (
                  <Line
                    key={k}
                    dataKey={k}
                    name={accountName(k)}
                    dot={false}
                    stroke={COLORS[accounts.indexOf(k)]}
                    strokeWidth={2}
                    isAnimationActive={false}
                  />
                ))}
              </LineChart>
            ) : (
              <AreaChart
                data={xs}
                margin={{ top: 10, right: 12, bottom: 6, left: 1 }}
              >
                <defs>
                  <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#90afd0" stopOpacity=".20" />
                    <stop
                      offset="100%"
                      stopColor="#90afd0"
                      stopOpacity=".012"
                    />
                  </linearGradient>
                </defs>
                {axes}
                {data.summary.period_avg != null && (
                  <ReferenceLine
                    y={data.summary.period_avg}
                    stroke="#686d75"
                    strokeDasharray="4 5"
                  />
                )}
                <Area
                  dataKey="hph"
                  name="Honey / hour"
                  type="linear"
                  fill={'url(#' + gradient + ')'}
                  stroke="#90afd0"
                  strokeWidth={2.3}
                  dot={false}
                  activeDot={{ r: 4, stroke: '#90afd0', fill: '#151517' }}
                  isAnimationActive={false}
                />
                {latest?.hph != null && (
                  <ReferenceDot
                    x={latest.ts}
                    y={latest.hph}
                    r={3}
                    fill="#90afd0"
                    stroke="#131315"
                    strokeWidth={1.5}
                  />
                )}
              </AreaChart>
            )}
          </ResponsiveContainer>
        ) : (
          <div className="small-empty">
            <Activity />
            <p>No production readings in this range.</p>
          </div>
        )}
      </div>
      <div className="chart-foot">
        <div className="legend">
          {compare ? (
            keys.map((k) => (
              <span key={k}>
                <i style={{ background: COLORS[accounts.indexOf(k)] }} />
                {accountName(k)}
              </span>
            ))
          ) : (
            <>
              <span>
                <i />
                Honey / hour
              </span>
              {data.summary.period_avg != null && (
                <span>
                  <i className="avg-rule" />
                  Period average
                </span>
              )}
            </>
          )}
        </div>
        <div className="chart-stat">
          <TrendingUp size={13} />
          Peak <b>{compact(data.summary.peak)}</b>
        </div>
      </div>
    </section>
  )
}
