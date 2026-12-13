'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Cpu,
  Activity,
  ArrowRight,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronDown,
  ChevronRight,
  Package,
  Monitor,
  Moon,
  Sun,
  UserRound,
  FileText,
  Images,
  LayoutDashboard,
  Camera,
  Link2,
  LoaderCircle,
  House,
  Video,
  Menu,
  PanelLeft,
  Radio,
  Search,
  UsersRound,
  X,
} from 'lucide-react'
import { ImageViewer } from '../components/ImageViewer'
import { RangePicker } from '../components/Charts'
import {
  EventLog,
  Events,
  Gallery,
  MacroAccounts,
} from '../components/Details'
import {
  accountName as defaultName,
  navGroups,
  slug,
} from '../components/model'
import type {
  AccountState,
  Data,
  Period,
  Report,
  Scope,
  View,
} from '../components/model'

import { AccountNames, useAccountName } from '../components/AccountNames'
import { Releases } from '../components/Releases'
import { Overview, Analytics } from '../components/SummaryViews'
import { AccountPicture } from '../components/AccountPicture'
import dashboardPackage from '../package.json'
import { Live } from '../components/Live'
import { Beesmas } from '../components/Beesmas'
import dynamic from 'next/dynamic'
import { Modal, Notifications, notify, useWarning } from '../components/Feedback'
const Hardware = dynamic(() => import('../components/Hardware'), { ssr: false })
const phoneTabs = [
  { view: 'Overview', label: 'Overview', Icon: House },
  { view: 'My Analytics', label: 'Analytics', Icon: ChartNoAxesColumnIncreasing },
  { view: 'Live', label: 'Live', Icon: Video },
  { view: 'Graphs', label: 'Graphs', Icon: Images },
] as const
const icons = {
  Hardware: Cpu,
  Releases: Package,
  Overview: LayoutDashboard,
  'Macro Accounts': UsersRound,
  'My Analytics': ChartNoAxesColumnIncreasing,
  'Fleet Activity': Activity,
  Graphs: Images,
  Live: Camera,
  'Event Logs': FileText,
  'Linked Accounts': Link2,
  Resources: Link2,
}
function Brand() {
  return (
    <div className="brand">
      <img src="/natro.png" width={32} height={32} alt="Natro Macro" />
      <strong>Dashboard</strong>
    </div>
  )
}
function Selector({
  scope,
  states,
  change,
  individual,
}: {
  individual: boolean
  scope: Scope
  states: AccountState[]
  change: (a: Scope) => void
}) {
  const accountName = useAccountName()
  const [open, setOpen] = useState(false),
    [q, setQ] = useState('')
  const ref = useRef<HTMLDivElement>(null),
    trigger = useRef<HTMLButtonElement>(null)
  function close() {
    setOpen(false)
    setQ('')
  }
  function choose(a: Scope) {
    change(a)
    close()
    trigger.current?.focus()
  }
  useEffect(() => {
    if (!open) return
    function outside(e: PointerEvent) {
      if (!ref.current?.contains(e.target as Node)) {
        setOpen(false)
        setQ('')
      }
    }
    function keys(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setOpen(false)
        setQ('')
        trigger.current?.focus()
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keys)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keys)
    }
  }, [open])
  const matches = ([...(individual ? [] : ['all']), ...states.map((a) => a.id)] as Scope[]).filter((a) =>
    accountName(a)
      .toLowerCase()
      .replaceAll(' ', '')
      .includes(q.toLowerCase().replaceAll(' ', '')),
  )
  return (
    <div className="selector" ref={ref}>
      <button
        ref={trigger}
        className="select-trigger"
        aria-label="Select account"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          setQ('')
        }}
      >
        <AccountPicture slot={scope} /><span>{accountName(scope)}</span>
        <ChevronDown size={14} />
      </button>
      {open && (
        <div className="popover" aria-label="Account selector">
          <div className="search-field">
            <Search size={15} />
            <input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Filter accounts"
              placeholder="Filter accounts…"
              onKeyDown={(e) => {
                if (e.key === 'Enter' && matches.length === 1)
                  choose(matches[0])
              }}
            />
            <button
              onClick={() => {
                setQ('')
                ref.current?.querySelector('input')?.focus()
              }}
            >
              Clear
            </button>
          </div>
          <div className="options">
            {matches.map((a) => (
              <button
                key={a}
                aria-pressed={a === scope}
                onClick={() => choose(a)}
              >
                <span>
                  <AccountPicture slot={a} />{accountName(a)}
                  {a === 'all' ? ' (' + states.length + ')' : ''}
                </span>
                {a === scope && <Check size={14} />}
              </button>
            ))}
            {!matches.length && <p>No matching accounts</p>}
          </div>
        </div>
      )}
    </div>
  )
}
function Empty({ go }: { go: () => void }) {
  return (
    <section className="panel empty">
      <span className="empty-icon">
        <Radio size={26} />
      </span>
      <h2>Nothing here yet</h2>
      <p>Start Natro Macro and lifetime totals will appear here.</p>
      <button className="subtle-btn" onClick={go}>
        <Link2 size={14} />
        View webhook URLs
      </button>
    </section>
  )
}
function Login({ success }: { success: () => void }) {
  const [password, setPassword] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <main className="login">
      <form
        className="panel"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          try {
            const r = await fetch('/api/login', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ password }),
            })
            if (!r.ok) {
              const body = await r.json()
              setMessage(body.detail)
              return
            }
            success()
          } catch {
            setMessage('Unable to reach the telemetry server.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <Brand />
        <h1>Unlock dashboard</h1>
        <p>Enter the password for this workspace.</p>
        <label>
          Dashboard password
          <input
            type="password"
            autoFocus
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {message && <p role="alert">{message}</p>}
        <button className="action-btn" disabled={busy}>
          {busy ? 'Unlocking…' : 'Unlock dashboard'}
          <ArrowRight size={15} />
        </button>
      </form>
    </main>
  )
}

export default function Dashboard() {
  const [signout, setSignout] = useState(false)
  const [view, setView] = useState<View>('Overview'),
    [scope, setScope] = useState<Scope>('all'),
    [period, setPeriod] = useState<Period>('24h')
  const [data, setData] = useState<Data | null>(null),
    [dataKey, setDataKey] = useState(''),
    [error, setError] = useState(false),
    [locked, setLocked] = useState(false)
  useWarning(error,'Telemetry server unavailable. Retrying…')
  const [greeting, setGreeting] = useState('Welcome')
  useEffect(() => {
    function update() {
      const h = new Date().getHours()
      setGreeting(h < 5 || h >= 18 ? 'Good evening' : h < 12 ? 'Good morning' : 'Good afternoon')
    }
    update()
    const timer = setInterval(update, 60000)
    return () => clearInterval(timer)
  }, [])
  const [tick, setTick] = useState(0),
    [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [report, setReport] = useState<Report | null>(null)
  const [theme, setTheme] = useState('dark'),
    [themeOpen, setThemeOpen] = useState(false)
  const [profile, setProfile] = useState<{
    configured: boolean
    user: { name: string; username: string; avatar?: string; id?: string } | null
  } | null>(null)
  useEffect(() => {
    setTheme(localStorage.getItem('natro-theme') || 'dark')
    document.documentElement.style.setProperty(
      '--sidebar-width',
      (Number(localStorage.getItem('natro-rail')) || 230) + 'px',
    )
  }, [])
  useEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)')
    const update = () => {
      document.documentElement.dataset.theme =
        theme === 'system' ? (media.matches ? 'dark' : 'light') : theme
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [theme])
  useEffect(() => {
    if (!locked)
      fetch('/api/discord/profile')
        .then((r) => (r.ok ? r.json() : null))
        .then(setProfile)
        .catch(() => setProfile(null))
  }, [locked, tick])
  function resize(px: number) {
    const v = Math.min(390, Math.max(180, px))
    document.documentElement.style.setProperty('--sidebar-width', v + 'px')
    localStorage.setItem('natro-rail', String(v))
  }
  const accountName = (id: Scope) =>
    data?.accounts.find((a) => a.id === id)?.name ?? defaultName(id)
  const go = useCallback((v: View) => {
    setView(v)
    window.location.hash = slug(v)
    setMobile(false)
    window.scrollTo(0, 0)
  }, [])
  useEffect(() => {
    function fromHash() {
      const target = navGroups
        .flatMap((g) => g.items)
        .find((v) => slug(v) === window.location.hash.slice(1))
      setView(target || 'Overview')
      setMobile(false)
    }
    fromHash()
    window.addEventListener('hashchange', fromHash)
    return () => window.removeEventListener('hashchange', fromHash)
  }, [])
  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 10000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    if (locked) return
    const controller = new AbortController(),
      key = scope + '/' + period
    fetch('/api/analytics?account=' + scope + '&range=' + period, {
      cache: 'no-store',
      signal: controller.signal,
    })
      .then(async (r) => {
        if (r.status === 401) {
          setLocked(true)
          setData(null)
          return
        }
        if (!r.ok) throw Error()
        const fresh = await r.json()
        if (!controller.signal.aborted) {
          if (
            scope !== 'all' &&
            !fresh.accounts.some((a: AccountState) => a.id === scope)
          )
            setScope('all')
          setData(fresh)
          setDataKey(key)
          setError(false)
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true)
      })
    return () => controller.abort()
  }, [scope, period, tick, locked])
  useEffect(() => {
    if (!mobile) return
    const close = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobile(false)
    }
    document.addEventListener('keydown', close)
    return () => document.removeEventListener('keydown', close)
  }, [mobile])
  function select(a: Scope) {
    setScope(a)
    setMobile(false)
  }
  useEffect(() => {
    if (
      (view === 'Overview' || view === 'Graphs' || view === 'Live') &&
      scope === 'all' &&
      data?.accounts.length
    )
      setScope((data.accounts.find(a=>a.primary) || data.accounts[0]).id)
  }, [data, scope, view])
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator && window.isSecureContext) {
      navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline cache unavailable', error))
    }
  }, [])
  useEffect(() => {
    const bridge = (window as Window & {
      webkit?: { messageHandlers?: { accounts?: { postMessage: (message: unknown) => void } } }
    }).webkit?.messageHandlers?.accounts
    if (!bridge) return
    const supportsAll = ['My Analytics', 'Fleet Activity', 'Event Logs'].includes(view)
    const slots: { id: Scope; name: string }[] = []
    if (!locked && data?.accounts.length && (supportsAll || ['Overview', 'Live', 'Graphs'].includes(view))) {
      if (supportsAll) slots.push({id: 'all', name: 'All'})
      for (const {id, name} of data.accounts) slots.push({id, name})
    }
    const choose = (event: Event) => {
      const id = (event as CustomEvent).detail
      if (slots.some(slot => slot.id === id)) setScope(id)
    }
    window.addEventListener('dashboardAccount', choose)
    bridge.postMessage({ slots, scope })
    return () => window.removeEventListener('dashboardAccount', choose)
  }, [data, locked, scope, view])
  const moreSelected = !phoneTabs.some(tab => tab.view === view)
  const TitleIcon = icons[view]
  const category = navGroups.find((g) => g.items.includes(view))?.name
  const fresh = dataKey === scope + '/' + period ? data : null
  if (locked)
    return (
      <Login
        success={() => {
          setLocked(false)
          setTick((t) => t + 1)
        }}
      />
    )
  return (
    <AccountNames.Provider value={data?.accounts || []}>
      <div
        className={
          'shell ' +
          (collapsed ? 'collapsed ' : '') +
          (mobile ? 'mobile-open' : '')
        }
      >
        {mobile && (
          <button
            className="mobile-shade"
            onClick={() => setMobile(false)}
            aria-label="Close navigation"
          />
        )}
        <nav className="phone-tabs" aria-label="Quick navigation">
          {phoneTabs.map(({view: tab, label, Icon}) => (
            <a key={tab} href={'#' + slug(tab)} aria-current={view === tab ? 'page' : undefined}
              className={tab === 'Live' ? 'live-tab' : undefined}
              onClick={event => { event.preventDefault(); go(tab) }}>
              <Icon size={23} strokeWidth={view === tab ? 2.5 : 1.8}/>{label}
            </a>
          ))}
          <button aria-expanded={mobile} aria-controls="navigation"
            aria-current={moreSelected ? 'true' : undefined} onClick={() => setMobile(true)}>
            <Menu size={23}/>More
          </button>
        </nav>
        <aside className="sidebar" id="navigation">
          <div className="brand-row">
            <Brand />
            <button
              className="mobile-close plain-icon"
              aria-label="Close sidebar"
              onClick={() => setMobile(false)}
            >
              <X size={18} />
            </button>
          </div>
          <nav>
            {navGroups.map((group) => (
              <div className="nav-group" key={group.name}>
                <h2>{group.name}</h2>
                {group.items.map((v) => {
                  const Icon = icons[v]
                  return (
                    <a
                      href={'#' + slug(v)}
                      key={v}
                      aria-current={view === v ? 'page' : undefined}
                      onClick={(e) => {
                        e.preventDefault()
                        go(v)
                      }}
                    >
                      <Icon size={16} />
                      <span>{v}</span>
                    </a>
                  )
                })}
              </div>
            ))}
          </nav>
          <div className="profile">
            <small className="dashboard-version">v{dashboardPackage.version}</small>
            <button
              className="profile-btn"
              onClick={() => go('Linked Accounts')}
            >
              <span className="profile-avatar">
                {profile?.user?.avatar ? <img className="discord-avatar" src={profile.user.avatar} alt=""/> : <UserRound size={17} />}
              </span>
              <strong>{profile?.user?.username || 'Local profile'}</strong>
              <ChevronRight size={15} />
            </button>
          </div>
          <div
            className="resize-handle"
            role="separator"
            aria-label="Sidebar width"
            aria-orientation="vertical"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault()
                resize(
                  e.currentTarget.parentElement!.offsetWidth +
                    (e.key === 'ArrowLeft' ? -10 : 10),
                )
              }
            }}
            onPointerDown={(e) =>
              e.currentTarget.setPointerCapture(e.pointerId)
            }
            onPointerMove={(e) => {
              if (e.currentTarget.hasPointerCapture(e.pointerId))
                resize(e.clientX)
            }}
            onPointerUp={(e) =>
              e.currentTarget.releasePointerCapture(e.pointerId)
            }
          />
        </aside>
        <div className="workspace">
          <header className="topbar">
            <div className="breadcrumbs">
              <button
                className="plain-icon toggle"
                aria-label="Toggle sidebar"
                onClick={() =>
                  window.matchMedia('(max-width: 780px)').matches
                    ? setMobile(!mobile)
                    : setCollapsed(!collapsed)
                }
              >
                <PanelLeft size={16} />
              </button>
              <i />
              <span>{category}</span>
              <ChevronRight size={12} />
              <b>{view}</b>
            </div>
            <div className="theme-picker"><Beesmas/><Notifications/>
              <button
                className="plain-icon"
                aria-label="Appearance"
                aria-expanded={themeOpen}
                onClick={() => setThemeOpen(!themeOpen)}
              >
                <span className="appearance-glyph" aria-hidden="true">
                  <Moon size={17} data-active={theme==='dark'}/>
                  <Sun size={17} data-active={theme==='light'}/>
                  <Monitor size={17} data-active={theme==='system'}/>
                </span>
              </button>
              {themeOpen && (
                <div className="popover options">
                  {['system', 'dark', 'light'].map((t) => (
                    <button
                      key={t}
                      aria-pressed={theme === t}
                      onClick={() => {
                        setTheme(t)
                        localStorage.setItem('natro-theme', t)
                        setThemeOpen(false)
                      }}
                    >
                      {t[0].toUpperCase() + t.slice(1)}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </header>
          <main className={'canvas view-' + slug(view)}>
            <div className="page-head">
              <h1>
                <span className="heading-icon">
                  <TitleIcon size={18} />
                </span>
                {view === 'Overview'
                  ? greeting +
                    (scope !== 'all'
                      ? ', ' + accountName(scope)
                      : profile?.user
                        ? ', ' + profile.user.name
                        : '')
                  : view}
              </h1>
              {[
                'My Analytics',
                'Fleet Activity',
                'Graphs',
                'Live',
                'Event Logs',
              ].includes(view) && (
                <Selector
                  scope={scope}
                  states={data?.accounts || []}
                  change={select}
                  individual={view === 'Graphs' || view === 'Live'}
                />
              )}
            </div>
            {error && (
              <div role="alert" className="notice">
                Telemetry server unavailable.{' '}
                {fresh ? 'Showing the last successful update.' : ''}
                <button onClick={() => setTick((t) => t + 1)}>Retry</button>
              </div>
            )}
            {!fresh && !error && (
              <div className="panel loading">
                <LoaderCircle size={16} className="spin" />
                Loading telemetry…
              </div>
            )}
            {fresh && (
              <div className="view-content">
                {view === 'Overview' && (
                  <Overview
                    data={fresh}
                    scope={scope}
                    select={select}
                    manage={() => go('Macro Accounts')}
                  />
                )}
                {view === 'My Analytics' &&
                  (fresh.empty ? (
                    <Empty go={() => go('Macro Accounts')} />
                  ) : (
                    <Analytics data={fresh} scope={scope} />
                  ))}
                {view === 'Macro Accounts' && (
                  <MacroAccounts
                    data={fresh}
                    refresh={() => setTick((t) => t + 1)}
                    analytics={(a) => {
                      select(a)
                      go('My Analytics')
                    }}
                  />
                )}
                {view === 'Hardware' && <Hardware active={fresh.accounts.filter(a => a.health === 'Online').length}/>}
                {view === 'Releases' && <Releases />}
                {view === 'Fleet Activity' && (
                  <>
                    <div className="fleet-tiles">
                      {fresh.accounts
                        .filter((a) => scope === 'all' || scope === a.id)
                        .map((a) => (
                          <section key={a.id} className="panel fleet-tile">
                            <span className="health">
                              <i
                                className={
                                  'status-dot ' + a.health.toLowerCase()
                                }
                              />
                              {a.health}
                            </span>
                            <h2>{accountName(a.id)}</h2>
                            <p>{a.task || 'Awaiting telemetry'}</p>
                          </section>
                        ))}
                    </div>
                    <Events
                      events={fresh.events}
                      title="Activity feed"
                      extra={
                        <RangePicker period={period} onChange={setPeriod} />
                      }
                    />
                  </>
                )}
                {view === 'Event Logs' && (
                  <>
                    <div className="view-toolbar">
                      <span className="secondary">Reporting window</span>
                      <RangePicker period={period} onChange={setPeriod} />
                    </div>
                    <EventLog
                      key={scope + period}
                      scope={scope}
                      period={period}
                      refresh={tick}
                    />
                  </>
                )}
                {view === 'Live' && (scope === 'all' ? <p className="table-empty">Connect a macro account to take screenshots.</p> : <Live key={scope} account={scope} />)}
                {view === 'Graphs' && <Gallery key={scope} scope={scope} refresh={tick} open={setReport}/>}
                {view === 'Resources' && <section className="panel summary-block resource-links">
                  <a href="https://beeswarm.live/" target="_blank" rel="noreferrer">Bee Swarm Live</a>
                  <a href="https://bsstrades.com/" target="_blank" rel="noreferrer">BSS Trades</a>
                  <a href="https://bee-swarm-simulator.fandom.com/f" target="_blank" rel="noreferrer">Bee Swarm Simulator Wiki Discussions</a>
                </section>}
                {view === 'Linked Accounts' && (
                  <section className="panel discord-card">
                    <span className="discord-icon">
                      <img src="/discord.svg" width={24} height={24} alt="" />
                    </span>
                    <h2>Discord</h2>
                    {profile?.user ? (
                      <>
                        <p>
                          {profile.user.name} · @{profile.user.username}
                        </p>
                        <button
                          className="subtle-btn"
                          onClick={() => setSignout(true)}
                        >
                          Sign out
                        </button>
                      </>
                    ) : profile?.configured ? (
                      <a className="subtle-btn" href="/api/discord/login">
                        Sign in with Discord
                      </a>
                    ) : (
                      <p>
                        {profile
                          ? 'Set the Discord OAuth credentials in backend/.env to enable sign-in.'
                          : 'Loading Discord settings…'}
                      </p>
                    )}
                  </section>
                )}
              </div>
            )}
          </main>
        </div>
        {signout && <Modal title="Sign out of Discord?" close={() => setSignout(false)}>
          <p>Your macro accounts will keep collecting readings.</p>
          <footer><button onClick={() => setSignout(false)}>Cancel</button><button onClick={async () => {
            setSignout(false)
            try {
              const response = await fetch('/api/discord/logout', {method:'POST'})
              if (!response.ok) throw Error()
              setTick(t => t + 1)
            } catch {notify('Could not sign out of Discord.')}
          }}>Sign out</button></footer></Modal>}
        {report && <ImageViewer image={report} close={() => setReport(null)} />}
      </div>
    </AccountNames.Provider>
  )
}
