'use client'
import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import { useWarning } from './Feedback'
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
