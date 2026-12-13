'use client'
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useWarning } from './Feedback'
import history from './history.json'
import { stamp } from './model'
type Release = {
  tag_name: string
  name: string
  html_url: string
  published_at: string
  prerelease: boolean
  files: number
}
export function Releases() {
  const [macro, setMacro] = useState(false)
  return (
    <>
      <div className="account-tabs">
        <button aria-pressed={!macro} onClick={() => setMacro(false)}>Dashboard</button>
        <button aria-pressed={macro} onClick={() => setMacro(true)}>Natro Macro</button>
      </div>
      {macro ? <MacroReleases /> : <DashboardHistory />}
    </>
  )
}

function DashboardHistory() {
  const [query, setQuery] = useState('')
  const [oldest, setOldest] = useState(false)
  const rows = history.filter(([version, note]) =>
    ('v' + version + ' ' + note).toLowerCase().includes(query.trim().toLowerCase()))
  if (oldest) rows.reverse()
  return <section className="panel release-table">
    <div className="panel-head">
      <h2>Dashboard history</h2>
      <small>Installed v{history[0][0]}</small>
    </div>
    <div className="release-filters">
      <input className="release-search" type="search" aria-label="Search dashboard versions" placeholder="Search versions…" value={query}
        onChange={event => setQuery(event.target.value)} />
      <button className="subtle-btn" onClick={() => setOldest(!oldest)}>{oldest ? 'Oldest first' : 'Newest first'}</button>
    </div>
    <p>Source snapshots begin at v1.5.19. Earlier entries are from local records, with gaps where records are missing.</p>
    <dl className="build-history">
      {rows.map(([version, note]) => <div key={version}>
        <dt>{['1.5.19', '1.5.20', '1.5.21', '1.5.22', '1.5.23'].includes(version)
          ? <a href={'https://github.com/im-mp3/Natro-Macro-Dashboard/releases/tag/v' + version} target="_blank" rel="noreferrer">v{version}</a>
          : 'v' + version}</dt>
        <dd>{note}</dd>
      </div>)}
    </dl>
    {!rows.length && <p>No matching versions.</p>}
  </section>
}

function MacroReleases() {
  const [items, setItems] = useState<Release[]>([]),
    [epoch, setEpoch] = useState(0),
    [busy, setBusy] = useState(true),
    [cached, setCached] = useState(false),
    [err, setErr] = useState(false),
    [query, setQuery] = useState(''),
    [sort, setSort] = useState('newest')
  useEffect(() => {
    const ctl = new AbortController()
    setBusy(true)
    fetch('/api/releases?refresh=' + (epoch > 0), { signal: ctl.signal })
      .then((r) => {
        if (!r.ok) throw Error()
        return r.json()
      })
      .then((d) => {
        setItems(d.items)
        setCached(Boolean(d.cached))
        setErr(false)
      })
      .catch(() => {
        if (!ctl.signal.aborted) setErr(true)
      })
      .finally(() => {
        if (!ctl.signal.aborted) setBusy(false)
      })
    return () => ctl.abort()
  }, [epoch])
  useWarning(err,'GitHub releases are unavailable. Use Refresh to retry.')
  const filtered = items.filter((r) =>
    (r.name + ' ' + r.tag_name).toLowerCase().includes(query.toLowerCase()),
  )
  if (sort === 'oldest') filtered.reverse()
  return (
    <>
      <div className="view-toolbar">
        <span>
          {cached ? 'Saved GitHub releases' : 'NatroTeam / NatroMacro'}
        </span>
        <button
          className="subtle-btn"
          disabled={busy}
          onClick={() => setEpoch(epoch + 1)}
        >
          <RefreshCw size={14} />
          {busy ? 'Loading…' : 'Refresh'}
        </button>
      </div>
      {err && (
        <p role="alert">GitHub is unavailable. Use Refresh to try again.</p>
      )}
      <div className="channel-grid">
        {[false, true].map((pre) => {
          const r = items.find((r) => r.prerelease === pre)
          return (
            <section className="panel" key={String(pre)}>
              <h2>{pre ? 'Prerelease' : 'Stable'}</h2>
              {r ? (
                <>
                  <strong>{r.tag_name}</strong>
                  <small>{stamp(Date.parse(r.published_at) / 1000)}</small>
                  <a
                    className="subtle-btn"
                    target="_blank"
                    rel="noreferrer"
                    href={r.html_url}
                  >
                    Notes and download
                  </a>
                </>
              ) : (
                <small>
                  {busy ? 'Loading…' : 'No releases in this channel.'}
                </small>
              )}
            </section>
          )
        })}
      </div>
      <section className="panel release-table">
        <div className="panel-head">
          <h2>All releases</h2>
          <small>{items.length} releases</small>
        </div>
        <div className="release-filters">
          <input
            className="release-search"
            aria-label="Search releases"
            placeholder="Search version or title…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select
            className="release-sort"
            aria-label="Sort releases"
            value={sort}
            onChange={(e) => setSort(e.target.value)}
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
          </select>
        </div>
        <div className="table-scroll">
          <table>
            <thead>
              <tr>
                {['Version', 'Title', 'Channel', 'Published', 'Files'].map(
                  (k) => (
                    <th key={k}>{k}</th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.tag_name}>
                  <td>{r.tag_name}</td>
                  <td>
                    <a href={r.html_url} target="_blank" rel="noreferrer">
                      {r.name || r.tag_name}
                    </a>
                  </td>
                  <td>{r.prerelease ? 'Prerelease' : 'Stable'}</td>
                  <td>{stamp(Date.parse(r.published_at) / 1000)}</td>
                  <td>{r.files}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!filtered.length && !busy && (
          <p className="table-empty">No matching releases.</p>
        )}
      </section>
    </>
  )
}
