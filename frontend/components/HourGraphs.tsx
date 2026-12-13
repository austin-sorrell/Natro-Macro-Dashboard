'use client'
import { GameLabel } from './GameLabel'
import { useEffect, useState } from 'react'
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceArea,
} from 'recharts'
import { useWarning } from './Feedback'
import { Account, compact, clock, stamp } from './model'
type Samples = Record<string, number>
type Hour = {
  end: number
  uptime: number
  honey?: number
  honey_sec: Samples
  nectars?: Samples
  projected?: Samples
  pollen: Samples
  buffs: Record<string, Samples>
  planters: { name: string; field: string; harvest: number; nectar: string }[]
  activity: Samples
}
type Result = {
  report: Hour | null
  trend?: { end: number; honey: number | null }[]
  prev?: number
  next?: number
}
const labels: Record<string, string> = {
  jbshare: 'Jelly Bean Sharing',
  blessing: 'Balloon Blessing',
  balloonaura: 'Balloon Aura',
  mondo: 'Mondo Chick',
  clock: 'Wealth Clock',
  bloat: 'Bubble Bloat',
  tideblessing: 'Tide',
  popstar: 'Pop Star',
  babylove: 'Baby Love',
  pollenmark: 'Pollen Mark',
  honeymark: 'Honey Mark',
  bombcombo: 'Bomb Combo',
  festivemark: 'Festive Mark',
}
function Effect({ name }: { name: string }) {
  const file = name.endsWith('boost') ? 'boost' : name
  return <img className="effect" alt="" src={'/effects/' + file + '.png'} />
}
const label = (n: string) => labels[n] || n.charAt(0).toUpperCase() + n.slice(1)
function points(values: Samples | undefined, start: number, step: number) {
  return Object.entries(values || {})
    .map(([t, v]) => ({ t: start + Number(t) * step, v: Number(v) }))
    .sort((a, b) => a.t - b.t)
}
function Plot({
  title,
  values,
  small = false,
  icon,
  states,
}: {
  title: string
  values: { t: number; v: number | null }[]
  small?: boolean
  icon?: string
  states?: { t: number; v: number }[]
}) {
  return (
    <section className={'plot-block ' + (small ? 'short-plot' : '')}>
      <h3>
        {icon && <Effect name={icon} />} {title}
      </h3>
      {values.length ? (
        <div className="hour-plot">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={values}
              margin={{ left: 0, right: 14, top: 8, bottom: 0 }}
            >
              <CartesianGrid stroke="var(--edge)" strokeDasharray="3 4" />
              <XAxis
                dataKey="t"
                type="number"
                domain={['dataMin', 'dataMax']}
                tickFormatter={clock}
                minTickGap={48}
                hide={small}
              />
              <YAxis
                width={48}
                tickFormatter={(v) => compact(v, 1)}
                hide={small}
              />
              <Tooltip
                labelFormatter={(t) => stamp(Number(t))}
                contentStyle={{
                  background: 'var(--panel)',
                  color: 'var(--ink)',
                }}
              />
              {states?.map((st, i) => (
                <ReferenceArea
                  key={st.t}
                  x1={Math.max(st.t, values[0].t)}
                  x2={Math.min(
                    states[i + 1]?.t ?? values[values.length - 1].t,
                    values[values.length - 1].t,
                  )}
                  fill={['#90949b', '#90c894', '#e7bc69'][st.v] || '#90949b'}
                  fillOpacity={0.14}
                />
              ))}
              <Area
                name={title}
                dataKey="v"
                type="linear"
                stroke={small ? '#8aa599' : '#8aaec7'}
                fill="#88a8bd"
                fillOpacity={0.1}
                isAnimationActive={false}
                dot={values.length === 1}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      ) : (
        <p className="table-empty">No readings reported</p>
      )}
      {states && (
        <small className="graph-key">Gathering · Converting · Other</small>
      )}
    </section>
  )
}
export function HourGraphs({
  account,
  tick,
}: {
  account: Account
  tick: number
}) {
  const [end, setEnd] = useState<number | null>(null),
    [data, setData] = useState<Result | null>(null),
    [error, setError] = useState(false)
  useEffect(() => {
    const c = new AbortController()
    fetch('/api/hours?account=' + account + (end ? '&end=' + end : ''), {
      signal: c.signal,
    })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((d) => {
        setData(d)
        setError(false)
      })
      .catch(() => {
        if (!c.signal.aborted) setError(true)
      })
    return () => c.abort()
  }, [account, end, tick])
  useWarning(error,'Hourly report unavailable. Retrying…')
  if (error) return <p role="alert">Hourly report unavailable. Retrying…</p>
  if (!data) return <p>Loading hourly report…</p>
  const r = data.report
  if (!r)
    return (
      <section className="panel empty">
        <h2>No detailed hourly report yet</h2>
        <p>Connect the StatMonitor adapter to capture graph readings.</p>
      </section>
    )
  const start = r.end - 3600
  const last = (key: string) => points(r.buffs[key], start, 6).at(-1)?.v
  const nectar = [
      'comforting',
      'motivating',
      'refreshing',
      'satisfying',
      'invigorating',
    ],
    buffs = ['blessing', 'mondo', 'clock', 'bloat', 'tideblessing']
  return (
    <>
      <div className="view-toolbar">
        <b>
          {stamp(start)} – {clock(r.end)}
        </b>
        <div className="account-actions">
          <button disabled={!data.prev} onClick={() => setEnd(data.prev!)}>
            Previous hour
          </button>
          <button disabled={!data.next} onClick={() => setEnd(data.next!)}>
            Next hour
          </button>
          <button disabled={!end} onClick={() => setEnd(null)}>
            Latest
          </button>
        </div>
      </div>
      <Plot
        title="Hourly honey"
        values={(data.trend || []).map((p) => ({ t: p.end, v: p.honey }))}
      />
      <div className="report-grid">
        <section>
          <h3>Honey</h3>
          <strong>
            <img className="honey" src="/honey.png" alt="" />
            {compact(r.honey)}
          </strong>
          <small>Hour ending {clock(r.end)} EST</small>
        </section>
        <section>
          <h3>Nectars</h3>
          <div className="effect-list">
            {nectar.map((k) => (
              <div key={k} title={label(k)}>
                <Effect name={k} />
                <small>{(r.nectars?.[k] ?? last(k)) == null ? '—' : (r.nectars?.[k] ?? last(k)) + '%'}{r.projected?.[k] ? ' +' + r.projected[k] + '%' : ''}</small>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h3>Planters</h3>
          {r.planters.map((p, i) => (
            <div className="planter-line" key={i}>
              <b><GameLabel text={p.name}/></b>
              <span><GameLabel text={p.field}/></span>
              <small>
                {p.harvest - r.end > 360000 ? 'Harvest time unavailable' : p.harvest > r.end ? 'Harvest ' + stamp(p.harvest) : 'Ready'}
              </small>
            </div>
          ))}
          {!r.planters.length && <small>None reported</small>}
        </section>
        <section>
          <h3>Buffs</h3>
          <div className="effect-list">
            {buffs.map((k) => (
              <div key={k} title={label(k)}>
                <Effect name={k} />
                <small>
                  {label(k)} · {last(k) ?? '—'}
                </small>
              </div>
            ))}
          </div>
        </section>
      </div>
      <Plot
        title="Honey / sec"
        states={points(r.activity, start, 1)}
        values={points(r.honey_sec, start, 60).filter(
          (p) => p.t > start && p.t <= r.end,
        )}
      />
      <Plot
        title="Pollen · backpack capacity (%)"
        values={points(r.pollen, start, 1)}
      />
      <section className="panel summary-block">
        <h2>Buffs</h2>
        {Object.entries(r.buffs)
          .filter(([n]) => !nectar.includes(n) && n !== 'popstar')
          .map(([name, v]) => (
            <Plot
              key={name}
              small
              title={label(name)}
              icon={name}
              values={points(v, start, 6)}
            />
          ))}
      </section>
      <section className="panel summary-block">
        <h2>Abilities</h2>
        <Plot
          small
          title="Pop Star"
          icon="popstar"
          values={points(r.buffs.popstar, start, 6)}
        />
        <p className="table-empty">
          StatMonitor records Pop Star. Other ability activations are
          unavailable in this Natro report format.
        </p>
      </section>
    </>
  )
}
