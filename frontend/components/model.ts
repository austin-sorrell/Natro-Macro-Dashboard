export type Account = 'Main' | 'Alt1' | 'Alt2' | 'Alt3' | 'Alt4'
export type Scope = Account | 'all'
export type Period = '12h' | '24h' | '7d' | '30d'
export type View =
  | 'Hardware'
  | 'Overview'
  | 'Macro Accounts'
  | 'Releases'
  | 'My Analytics'
  | 'Fleet Activity'
  | 'Graphs'
  | 'Live'
  | 'Event Logs'
  | 'Linked Accounts'
  | 'Resources'
export type Value = number | null
export type AccountState = {
  id: Account
  primary: boolean
  avatar: string | null
  name: string
  events: number
  last: Value
  health: string
  hph: Value
  avg: Value
  session: Value
  task: string | null
  uptime: Value
}
export type EventItem = {
  id: number
  account: Account
  ts: number
  summary: string
  kind: string
}
export type Report = {
  id: number
  account: Account
  ts: number
  url: string
  original: string
  kind: string
}
export type Point = { ts: number; hph: Value } & Partial<
  Record<Account, number>
>
export type Data = {
  demo: boolean
  empty: boolean
  now: number
  accounts: AccountState[]
  series: Point[]
  events: EventItem[]
  honey_frames: {account: Account; received: number; version: number}[]
  reports: Report[]
  incoming_planters: {account: Account; reported:number; name:string; field:string; nectar:string; harvest:number}[]
  incoming_nectar: Record<string, Value>
  nectars: Record<string, Value>
  planters: { by_type: Record<string, number>; by_field: Record<string, number> }
  recent_activity: { account: Account; summary: string; ts: number }[]
  collections: { name: string; count: number }[]
  cooldowns: { account: Account; summary: string; ts: number }[]
  effects: { account: Account; end: number; buffs: Record<string,number> }[]
  overview: Record<string, Value>
  summary: Record<string, Value>
}
export const accounts: Account[] = ['Main', 'Alt1', 'Alt2', 'Alt3', 'Alt4']
export const accountName = (a: Scope) =>
  a === 'all' ? 'All Accounts' : a.replace('Alt', 'Alt ')
export const compact = (v: Value | undefined, digits = 2) => {
  if (v == null) return '—'
  for (const [size, suffix] of [
    [1e15, 'Q'],
    [1e12, 'T'],
    [1e9, 'B'],
    [1e6, 'M'],
    [1e3, 'K'],
  ] as const)
    if (Math.abs(v) >= size) return (v / size).toFixed(digits) + suffix
  return Math.round(v).toLocaleString('en-US')
}
export function duration(v: Value | undefined) {
  if (v == null) return '—'
  return Math.floor(v / 3600) + 'h ' + Math.floor((v % 3600) / 60) + 'm'
}
export const dateText = (ts: number) =>
  new Date(ts * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'Etc/GMT+5',
  })
export const clock = (ts: number) =>
  new Date(ts * 1000).toLocaleTimeString('en-US', {
    hour12: true,
    hour: 'numeric',
    minute: '2-digit',
    timeZone: 'Etc/GMT+5',
  })
export const stamp = (ts: Value) =>
  ts == null ? 'Awaiting webhook' : dateText(ts) + ' · ' + clock(ts) + ' EST'
export const COLORS = ['#9bb5d0', '#76a8db', '#94be9b', '#ae95db', '#da9095']
export const navGroups: { name: string; items: View[] }[] = [
  { name: 'Dashboard', items: ['Overview', 'Macro Accounts', 'Hardware', 'Releases'] },
  {
    name: 'Analytics',
    items: ['My Analytics', 'Fleet Activity', 'Live', 'Graphs', 'Event Logs'],
  },
  { name: 'Miscellaneous', items: ['Linked Accounts', 'Resources'] },
]
export const slug = (v: View) => v.toLowerCase().replaceAll(' ', '-')
