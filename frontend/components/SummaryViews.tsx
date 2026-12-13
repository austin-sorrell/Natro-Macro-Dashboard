import { useEffect, useState } from 'react'
import { GameLabel } from './GameLabel'
import { AccountPicture } from './AccountPicture'
import { stamp } from './model'
import { Settings2 } from 'lucide-react'
import { compact, duration, Data, Scope, Value } from './model'
type Row = [string, string]
const sessionLabel = 'Total Honey This Session'
const honey = <img className="honey" src="/honey.png" alt="honey" />
const secs = (v: Value | undefined) =>
  v == null ? '—' : v < 60 ? Math.round(v) + 's' : duration(v)
function Lines({ rows }: { rows: Row[] }) {
  return (
    <dl className="stat-lines">
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt><GameLabel text={k}/></dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  )
}
export function Overview({
  data,
  scope,
  select,
  manage,
}: {
  data: Data
  scope: Scope
  select: (s: Scope) => void
  manage: () => void
}) {
  const o = data.overview,
    s = data.summary,
    empty = data.empty
  const val = (n: Value | undefined) => n ?? (empty ? 0 : null)
  function elapsed(reading: Value | undefined) {
    const seconds = val(reading)
    if (seconds == null) return '—'
    if (seconds > 0 && seconds < 60) return '<1m'
    return seconds < 3600 ? Math.floor(seconds / 60) + 'm' : duration(seconds)
  }
  const cards: { title: string; value: React.ReactNode; rows: Row[] }[] = [
    {
      title: 'Total Honey',
      value: (
        <>
          {compact(val(s.total ?? s.balance))} {honey}
        </>
      ),
      rows: [
        [sessionLabel, compact(s.session)],
        ['From Balloons', compact(val(o.balloon_honey))],
        [
          'Average Honey per Balloon',
          compact(
            o.balloons && o.balloon_honey != null ? o.balloon_honey / o.balloons : val(null),
          ),
        ],
        ['Balloons Converted', compact(val(o.balloons))],
      ],
    },
    {
      title: 'Time Macroed',
      value: elapsed(o.time ?? s.uptime),
      rows: [
        ['Gathering', elapsed(o.Gathering)],
        ['Converting', elapsed(o.Converting)],
        ['Planters', elapsed(o.planter_time)],
        ['Combat', elapsed(o.combat)],
        ['Travel / Other', elapsed(o.Other)],
      ],
    },
    {
      title: 'Sessions',
      value: compact(val(o.sessions)),
      rows: [
        [
          'Average Session Duration',
          secs(o.sessions && o.time != null ? o.time / o.sessions : val(null)),
        ],
        ['Sessions Ended', compact(val(o.ended))],
        ['Disconnects', compact(val(o.Disconnects))],
      ],
    },
    {
      title: 'Activity',
      value: data.accounts
        .filter((a) => scope === 'all' || a.id === scope)
        .reduce((n, a) => n + a.events, 0),
      rows: [['Planters Harvested', compact(val(o['Total Planters']))]],
    },
  ]
  return (
    <>
      {data.accounts.length > 0 && (
        <div className="account-tabs">
          {data.accounts.map((a) => (
            <button
              key={a.id}
              aria-pressed={scope === a.id}
              onClick={() => select(a.id)}
            >
              <AccountPicture slot={a.id} />{a.name}
            </button>
          ))}
        </div>
      )}
      <div className="overview-grid">
        {cards.map((c) => (
          <section key={c.title} className="panel overview-card">
            <header>
              <span>{c.title}</span>
              <strong>{c.value}</strong>
            </header>
            <Lines rows={c.rows} />
          </section>
        ))}
      </div>
      <section className="panel status-card">
        <div className="panel-head">
          <div>
            <h2>Account Statuses</h2>
            <small>
              {data.accounts.filter((a) => a.health === 'Online').length} of{' '}
              {data.accounts.length} accounts reporting
            </small>
          </div>
          <button className="subtle-btn" onClick={manage}>
            <Settings2 size={14} />
            Manage
          </button>
        </div>
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {data.accounts.map((a) => (
              <tr key={a.id}>
                <td>
                  <button onClick={() => select(a.id)}><AccountPicture slot={a.id} />{a.name}</button>
                </td>
                <td>
                  <i className={'status-dot ' + a.health.toLowerCase()} />{' '}
                  {a.health}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!data.accounts.length && (
          <p className="table-empty">No macro accounts yet.</p>
        )}
      </section>
    </>
  )
}
type LiveReading = {
  session?: Value; balance?: Value; total?: Value; live_balance?: Value; hph?: Value; live_hph?: Value
  uptime?: Value; clock?: [number, boolean]; as_of?: number
}
type LiveSnapshot = {now: number; accounts: LiveReading[]; frames: Data['honey_frames']}

function AnalyticsHeader({ data, scope }: { data: Data; scope: Scope }) {
  const [snapshot, setSnapshot] = useState<(LiveSnapshot & {at: number}) | null>(null)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const res = await fetch('/api/live-readings?account=' + scope, {cache:'no-store', signal:controller.signal})
        if (res.ok) {
          const result: LiveSnapshot = await res.json()
          if (!controller.signal.aborted) setSnapshot({...result, at: performance.now()})
        }
      } catch { /* Keep the last received readings during a connection interruption. */ }
      if (!controller.signal.aborted) timer = setTimeout(refresh, 2000)
    }
    refresh()
    const clock = setInterval(() => setTick(performance.now()), 1000)
    return () => { controller.abort(); clearTimeout(timer); clearInterval(clock) }
  }, [scope])
  const frames = snapshot?.frames ?? data.honey_frames
  const readings = snapshot?.accounts ?? []
  function sum(select: (a: LiveReading) => Value | undefined) {
    const values = readings.map(select).filter((n): n is number => n != null)
    return values.length ? values.reduce((a,b) => a+b, 0) : null
  }
  const active = readings.flatMap(a => {
    if (!a.clock || !snapshot || a.as_of == null) return a.uptime == null ? [] : [a.uptime]
    const age = snapshot.now - a.as_of + Math.max(0, tick - snapshot.at) / 1000
    return [a.clock[0] + (a.clock[1] && !data.demo ? Math.min(12, Math.max(0, Math.floor(age))) : 0)]
  })
  const seconds = active.length ? Math.max(...active) : data.summary.uptime ?? data.overview.time
  const elapsed = seconds == null ? '—' : [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, Math.floor(seconds) % 60]
    .map(n => String(n).padStart(2, '0')).join(':')
  return <>
      <section aria-label="Honey and pollen">
        {frames?.length ? frames.map(frame => (
          <figure key={frame.account} className="honey-pollen-row">
            <div className="honey-pollen-capture" role="img" aria-label={'In-game honey and pollen for '+frame.account}>
              {['honey', 'pollen'].map(bar => <span key={bar} data-bar={bar}>
                <i className="hud-crop"><img src={'/api/honey-frame/'+frame.account+'?v='+frame.version} alt="" /></i>
              </span>)}
            </div>
            {frames.length > 1 && <figcaption>{data.accounts.find(a => a.id === frame.account)?.name ?? frame.account}</figcaption>}
          </figure>
        )) : <small>Waiting for Natro’s honey and pollen image. Enable honey updates in the macro’s Discord settings.</small>}
      </section>
      <div className="metric-strip">
        {[
          ['Honey', compact(sum(a => a.live_balance ?? a.balance ?? a.total) ?? data.summary.balance ?? data.summary.total)],
          ['Honey / Hour', compact(sum(a => a.live_hph ?? a.hph) ?? data.summary.hph)],
          ['Active Time', elapsed],
          ['Sessions', compact(data.overview.sessions)],
        ].map(([k, v], i) => (
          <div className="metric" key={k}>
            <div className="metric-label">
              {i < 2 && honey}
              {k}
            </div>
            <h2>{v}</h2>
          </div>
        ))}
        <div className="session-total">
          <div className="metric-label">{honey}{sessionLabel}</div>
          <h2>{compact(sum(a => a.session) ?? data.summary.session)}</h2>
        </div>
      </div>
    </>
}
export function Analytics({ data, scope }: { data: Data; scope: Scope }) {
  const o = data.overview, s = data.summary
  return (<>
      <AnalyticsHeader key={scope} data={data} scope={scope} />
      <section className="panel summary-block">
        <h2>Planters</h2>
        <Lines rows={[['Harvested', compact(o['Total Planters'] ?? (Object.values(data.planters.by_type).reduce((a, b) => a + b, 0) || null))]]} />
        <div className="harvest-groups">
          {([['By Type', data.planters.by_type], ['By Field', data.planters.by_field]] as const).map(([label, counts]) => (
            <div key={label}>
              <h3>{label}</h3>
              {Object.keys(counts).length ? <Lines rows={Object.entries(counts).map(([name, n]) => [name, compact(n)])} /> : <small>No harvests reported yet.</small>}
            </div>
          ))}
        </div>
      </section>
      <div className="summary-pair">
        <section className="panel summary-block">
          <h2>{honey} Honeymaking</h2>
          <Lines
            rows={[
              ['Timed balloon refreshes', compact(o.balloons)],
              ['24h average HPH', compact(s.avg)],
              ['Peak HPH', compact(s.peak)],
              ['Gathering', secs(o.Gathering)],
              ['Converting', secs(o.Converting)],
              ['Travel / Other', secs(o.Other)],
            ]}
          />
        </section>
        <section className="panel summary-block nectar-card">
          <h2>Nectar</h2>
          <div className="nectar-rings">{Object.entries(data.nectars).map(([k, v]) => {
            const current = Math.min(100, Math.max(0, v ?? 0))
            const incoming = Math.min(100 - current, data.incoming_nectar?.[k] ?? 0)
            const dots = Math.ceil(incoming / 4)
            return <div className="nectar-reading" key={k}>
              <span className={'nectar-ring '+k.toLowerCase()} style={{'--percent': current + '%'} as React.CSSProperties}>
                <img src={'/effects/' + k.toLowerCase() + '.png'} alt="" />
                {dots > 0 && <svg viewBox="0 0 48 48" aria-hidden="true">
                  {Array.from({length:dots}, (_,i) => {
                    const angle = (current + (i + 0.5) * incoming / dots) * Math.PI / 50
                    return <circle key={i} cx={24 + 21 * Math.sin(angle)} cy={24 - 21 * Math.cos(angle)} r="1.8" />
                  })}
                </svg>}
              </span>
              <small>{k}</small><b>{v == null ? '—' : Math.round(v) + '%'}</b>
              {incoming > 0 && <small>+{Math.round(incoming)}% incoming</small>}
            </div>
          })}</div>
          {!!data.incoming_planters?.length && <ul className="nectar-sources" aria-label="Incoming planter nectar">
            {data.incoming_planters.map((p, i) => {
              const minutes = Math.ceil((p.harvest - data.now) / 60)
              const when = p.harvest <= 0 || p.harvest - p.reported > 360000 ? 'Time unknown'
                : minutes <= 0 ? 'Due for harvest' : 'Harvest in ' + secs(minutes * 60)
              return <li key={p.account+'-'+i}>{data.accounts.find(a => a.id === p.account)?.name ?? p.account} · {p.name} ({p.field}) · {p.nectar} · {when}</li>
            })}
          </ul>}
        </section>
      </div>
      <section className="panel summary-block">
        <h2>Quests, kills and disconnects</h2>
        <Lines
          rows={[
            'Total Boss Kills',
            'Total Vic Kills',
            'Total Bug Kills',
            'Quests Done',
            'Disconnects',
          ].map((k) => [k, compact(o[k])])}
        />
      </section>
      <div className="summary-pair">
        <section className="panel summary-block">
          <h2>Collections</h2>
          {data.collections.length ? <Lines rows={data.collections.map(c => [c.name, c.count + (c.count === 1 ? ' collection' : ' collections')])} /> : <small>No collection events reported.</small>}
        </section>
        <section className="panel summary-block">
          <h2>Cooldown notices</h2>
          {data.cooldowns.length ? data.cooldowns.map(c => <p key={c.account+c.summary}><GameLabel text={c.summary}/><small className="report-caption">{data.accounts.find(a=>a.id===c.account)?.name} · {stamp(c.ts)}</small></p>) : <small>No cooldown notices reported.</small>}
        </section>
      </div>
      <section className="panel summary-block">
        <h2>Recent quests and balloon refreshes</h2>
        {data.recent_activity.length ? data.recent_activity.map((e,i) => <div className="activity-entry" key={i}><GameLabel text={e.summary}/><small className="report-caption">{data.accounts.find(a=>a.id===e.account)?.name} · {stamp(e.ts)}</small></div>) : <small>No quest starts or timed balloon refreshes reported.</small>}
      </section>
      <section className="panel summary-block">
        <h2>Buffs at last hourly reading</h2>
        {data.effects.length ? data.effects.map(e => <div key={e.account}>
          <small className="report-caption">{data.accounts.find(a=>a.id===e.account)?.name} · {stamp(e.end)}</small>
          <Lines rows={Object.entries({blessing:'Balloon Blessing', mondo:'Mondo Chick', clock:'Wealth Clock', bloat:'Bubble Bloat', tideblessing:'Tide Blessing'}).map(([id,name])=>[name,e.buffs[id] == null ? '—' : e.buffs[id]+'×'])} />
        </div>) : <small>Waiting for an hourly report.</small>}
      </section>
    </>
  )
}
