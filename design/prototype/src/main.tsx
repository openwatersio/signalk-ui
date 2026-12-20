import { createRoot } from 'react-dom/client'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import './index.css'
import './app.css'
import seeThrough from './data/see-through-icons.json'
import { ALL, CATEGORIES, INSTALLED, POPULAR, RECENT, inCategory, search, type Extension } from './catalog'
import { Button } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group'
import { Item, ItemActions, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@/components/ui/item'
import { Sidebar, SidebarContent, SidebarGroup, SidebarHeader, SidebarMenu, SidebarMenuButton, SidebarMenuItem, SidebarProvider } from '@/components/ui/sidebar'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Anchor, BatteryCharging, Bell, BellRing, Cable, ChevronLeft, ChevronRight, CloudSun, Database, Gauge, LayoutGrid, Map as MapIcon, NotebookText, Plus, Puzzle, Radar, Sailboat, Search, Settings, X } from 'lucide-react'

const NAV = [['Dashboard', LayoutGrid], ['Data', Database], ['Extensions', Puzzle], ['Settings', Settings], ['Notifications', Bell]] as const
// Same order as the headings in docs/starter-set.md.
const CATEGORY_ICONS = [MapIcon, Anchor, Radar, CloudSun, Gauge, Sailboat, BatteryCharging, NotebookText, BellRing, Cable]
const ICONS = import.meta.glob<string>('./icons/*.webp', { eager: true, query: '?inline', import: 'default' })
const CARD = 'overflow-hidden rounded-2xl bg-card shadow-sm'
const LINK = 'outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50'

const ADD = '#/extensions/add'
const toItem = (id: string) => `${ADD}/item/${encodeURIComponent(id)}`

function useHash() {
  const [hash, set] = useState(location.hash)
  useEffect(() => {
    const on = () => set(location.hash)
    addEventListener('hashchange', on)
    return () => removeEventListener('hashchange', on)
  }, [])
  return hash
}
function useWide() {
  const query = matchMedia('(min-width: 768px)')
  const [wide, set] = useState(query.matches)
  useEffect(() => {
    const on = () => set(query.matches)
    query.addEventListener('change', on)
    return () => query.removeEventListener('change', on)
  }, [])
  return wide
}

function Icon({ e, size }: { e: Extension; size: number }) {
  const box = { width: size, height: size, borderRadius: size * 0.22 }
  if (e.icon) return <img src={ICONS[`./icons/${e.icon}`]} style={box} className={`block flex-none object-cover ${seeThrough.includes(e.icon) ? 'bg-white' : ''}`} alt="" />
  const Fallback = e.cat === undefined ? Puzzle : CATEGORY_ICONS[e.cat]
  return <span style={box} className="flex flex-none items-center justify-center bg-muted text-muted-foreground"><Fallback style={{ width: size / 2, height: size / 2 }} strokeWidth={1.75} /></span>
}

const COLUMNS = '@2xl:grid-cols-2 @[70rem]:grid-cols-3 @[96rem]:grid-cols-4 @[124rem]:grid-cols-5 @[152rem]:grid-cols-6'
// Two full rows at four or more columns, six entries below that.
const SHORT = '@max-[96rem]:[&>:nth-child(n+7)]:hidden @max-[124rem]:[&>:nth-child(n+9)]:hidden @max-[152rem]:[&>:nth-child(n+11)]:hidden'

/** One card with divided rows on a phone, then as many columns of cards as fit. */
function Rows({ list, short }: { list: Extension[]; short?: boolean }) {
  return <div className={`${CARD} @2xl:grid @2xl:gap-3 @2xl:overflow-visible @2xl:rounded-none @2xl:bg-transparent @2xl:shadow-none ${COLUMNS} ${short ? SHORT : ''}`}>
    {list.map(e => <Item key={e.id} render={<a href={toItem(e.id)} />}
      className={`group/row relative w-full flex-nowrap gap-3 rounded-none border-0 px-4 py-2.5 hover:bg-muted/50 active:bg-muted ${LINK} @2xl:rounded-2xl @2xl:bg-card @2xl:shadow-sm ${short ? 'nth-6:[&>:last-child]:hidden' : ''}`}>
      <ItemMedia className="translate-y-0! self-center!"><Icon e={e} size={44} /></ItemMedia>
      <ItemContent className="min-w-0 gap-0.5">
        <ItemTitle className="block w-full truncate text-base leading-snug">{e.name}</ItemTitle>
        <ItemDescription className="line-clamp-1 text-sm leading-snug break-all">{e.line}</ItemDescription>
      </ItemContent>
      <ItemActions className="gap-1 text-sm text-muted-foreground">{e.bundled && 'Installed'}<ChevronRight className="size-5 opacity-70" /></ItemActions>
      <span className={`absolute right-0 bottom-0 left-[72px] h-px bg-border group-last/row:hidden @2xl:hidden`} />
    </Item>)}
  </div>
}

const H = ({ children }: { children: ReactNode }) => <h2 className="mt-6 mb-2 px-1 text-[17px] leading-6 font-semibold">{children}</h2>

function Page({ title, back, children, action }: { title?: string; back?: string; children: ReactNode; action?: ReactNode }) {
  return <div className={"@container px-4 pb-8 md:px-8"}>
    <header className="flex items-center gap-3 pt-5 pb-4">
      {back && <Button variant="ghost" size="icon" nativeButton={false} render={<a href={back} />} aria-label="Back"
        onClick={ev => { if (history.length > 1 && cameFromInside) { ev.preventDefault(); history.back() } }}
        className="size-11 rounded-full bg-card shadow-sm"><ChevronLeft className="size-6" /></Button>}
      {title && <h1 className="mr-auto min-w-0 px-1 text-[26px] leading-tight font-bold tracking-tight @2xl:text-[30px]">{title}</h1>}
      {action}
    </header>
    {children}
  </div>
}
let cameFromInside = false
addEventListener('hashchange', () => { cameFromInside = true })

function Extensions() {
  return <Page title="Extensions" action={<Button size="icon" nativeButton={false} render={<a href={ADD} />} aria-label="Add an extension" className="size-11 rounded-full"><Plus className="size-6" /></Button>}>
    <Rows list={INSTALLED} />
  </Page>
}

function Add({ query }: { query: string }) {
  const [q, setQ] = useState(query)
  const input = useRef<HTMLInputElement>(null)
  const found = useMemo(() => search(q), [q])
  const change = (value: string) => {
    setQ(value)
    // Kept in the address so that Back from an extension returns to the same results.
    location.replace(value ? `${ADD}?q=${encodeURIComponent(value)}` : ADD)
  }
  return <Page title="Add an extension" back="#/extensions">
    <InputGroup className="h-11 rounded-xl border-0 bg-muted shadow-none dark:bg-muted">
      <InputGroupAddon className="pl-4"><Search className="size-5" /></InputGroupAddon>
      <InputGroupInput ref={input} className="text-base md:text-base" placeholder="Search" aria-label="Search all extensions" enterKeyHint="search" autoComplete="off" autoCorrect="off" value={q}
        onChange={ev => change(ev.target.value)} onKeyDown={ev => { if (ev.key === 'Enter') ev.currentTarget.blur(); if (ev.key === 'Escape') change('') }} />
      {q && <InputGroupAddon align="inline-end"><InputGroupButton size="icon-sm" aria-label="Clear search" className="size-9 rounded-full" onClick={() => { change(''); input.current?.focus() }}><X className="size-5" /></InputGroupButton></InputGroupAddon>}
    </InputGroup>
    {q.trim()
      ? found.length
        ? <div className="mt-4"><Rows list={found} /></div>
        : <div className="px-4 py-16 text-center"><p className="text-[17px] font-semibold">Nothing found for “{q.trim()}”</p><p className="mt-1 text-muted-foreground">Try fewer words, or look through the categories.</p>
            <Button variant="secondary" className="mt-5 h-11 rounded-full px-5 text-base" onClick={() => change('')}>Show categories</Button></div>
      : <>
        <H>Popular</H>
        <Rows list={POPULAR} short />
        <H>Categories</H>
        <div className="grid grid-cols-2 gap-3 @2xl:grid-cols-5 @[112rem]:grid-cols-10">
          {CATEGORIES.map((name, i) => {
            const I = CATEGORY_ICONS[i]
            return <a key={name} href={`${ADD}/category/${i}`} className={`${CARD} ${LINK} flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-muted/50 active:bg-muted @2xl:min-h-28 @2xl:flex-col @2xl:items-start @2xl:justify-between`}>
              <I className="size-6 flex-none text-primary" strokeWidth={1.75} /><span className="text-[15px] leading-5 font-medium">{name}</span>
            </a>
          })}
        </div>
        <H>Recently updated</H>
        <Rows list={RECENT} short />
        <a href={`${ADD}/all`} className={`${CARD} ${LINK} mt-6 flex min-h-14 items-center justify-between px-4 text-base font-medium hover:bg-muted/50 active:bg-muted`}>All extensions<ChevronRight className="size-5 text-muted-foreground opacity-70" /></a>
      </>}
  </Page>
}

const day = (s: string) => new Date(`${s}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="flex min-h-12 items-center justify-between gap-6 border-b px-4 py-2.5 last:border-0"><dt className="flex-none">{label}</dt><dd className="min-w-0 text-right break-words text-muted-foreground">{children}</dd></div>
}

function Detail({ e }: { e: Extension }) {
  const [broken, setBroken] = useState<string[]>([])
  const shots = (e.shots ?? []).filter(s => !broken.includes(s))
  const install = e.bundled
    ? <span className="flex-none text-base text-muted-foreground">Installed</span>
    : <Button className="h-11 w-full rounded-full px-7 text-base @lg:w-auto">Install</Button>
  return <Page back={ADD}>
    <div className="flex flex-col gap-5 @lg:flex-row @lg:items-center">
      <div className="flex min-w-0 flex-1 items-center gap-4 px-1">
        <Icon e={e} size={72} />
        <div className="min-w-0"><h1 className="text-2xl leading-tight font-bold tracking-tight break-words">{e.name}</h1><p className="mt-1 leading-snug text-muted-foreground">{e.line}</p></div>
      </div>
      {install}
    </div>
    <div className="@3xl:grid @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:gap-x-8 @[88rem]:grid-cols-[minmax(0,1fr)_26rem]">
    <div className="min-w-0">
    {shots.length > 0 && <div className="-mx-4 mt-6 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 md:-mx-8 md:scroll-px-8 md:px-8 @3xl:mx-0 @3xl:scroll-px-0 @3xl:rounded-xl @3xl:px-0">
      {shots.map((s, i) => <img key={s} src={s} alt={`Screenshot ${i + 1} of ${e.name}`} onError={() => setBroken(b => [...b, s])} className="h-56 w-auto max-w-none flex-none snap-start rounded-xl bg-muted @lg:h-72 @[88rem]:h-96" />)}
    </div>}
    {e.about && e.about !== e.line && <><H>About</H><p className="max-w-prose px-1 text-base leading-relaxed break-words">{e.about}</p></>}
    </div>
    <div className="min-w-0">
    <H>Details</H>
    <dl className={CARD}>
      <Fact label="Installs and starts">{e.starts === undefined ? 'Not checked' : e.starts ? 'Yes' : <span className="text-destructive">Problems found</span>}</Fact>
      {e.by && <Fact label="Made by">{e.by}</Fact>}
      <Fact label="Updated">{day(e.updated)}</Fact>
      <Fact label="Version">{e.version}</Fact>
      <Fact label="Package">{e.id}</Fact>
      {e.url && <Fact label="Website"><a href={e.url} target="_blank" rel="noreferrer" className="-my-2.5 inline-flex min-h-11 items-center font-medium text-primary">{new URL(e.url).hostname.replace('www.', '')}</a></Fact>}
    </dl>
    </div>
    </div>
  </Page>
}

function route(hash: string) {
  const [path, params] = hash.slice(2).split('?')
  const [, add, kind, value] = path.split('/')
  if (add !== 'add') return <Extensions />
  if (kind === 'category' && CATEGORIES[+value]) return <Page title={CATEGORIES[+value]} back={ADD}><Rows list={inCategory(+value)} /></Page>
  if (kind === 'all') return <Page title="All extensions" back={ADD}><Rows list={ALL} /></Page>
  const e = kind === 'item' && ALL.find(x => x.id === decodeURIComponent(value))
  if (e) return <Detail key={e.id} e={e} />
  return <Add query={new URLSearchParams(params).get('q') ?? ''} />
}

const scrolls = new Map<string, number>()
function App() {
  const hash = useHash(), wide = useWide()
  const main = useRef<HTMLElement>(null)
  const place = hash.split('?')[0]
  useLayoutEffect(() => {
    const el = main.current!
    el.scrollTop = scrolls.get(place) ?? 0
    // Going forward to a page starts at its top; going back returns to where you were.
    return () => { for (const k of scrolls.keys()) if (k.startsWith(place + '/')) scrolls.delete(k) }
  }, [place, wide])
  const content = <main ref={main} onScroll={ev => scrolls.set(place, ev.currentTarget.scrollTop)} className="min-h-0 min-w-0 flex-1 overflow-y-auto">{route(hash)}</main>
  return <TooltipProvider>{wide
    ? <SidebarProvider style={{ '--sidebar-width': '15rem' } as React.CSSProperties} className="h-full min-h-0">
        <Sidebar><SidebarHeader className="px-5 pt-7 pb-3 text-lg font-bold">Signal K</SidebarHeader><SidebarContent><SidebarGroup className="px-3"><SidebarMenu className="gap-1">
          {NAV.map(([n, I]) => <SidebarMenuItem key={n}><SidebarMenuButton isActive={n === 'Extensions'} render={n === 'Extensions' ? <a href="#/extensions" /> : undefined} className="h-11 gap-3 px-3 text-base [&_svg]:size-5"><I />{n}</SidebarMenuButton></SidebarMenuItem>)}
        </SidebarMenu></SidebarGroup></SidebarContent></Sidebar>
        {content}
      </SidebarProvider>
    : <div className="flex h-full flex-col">{content}
        <nav className="grid flex-none grid-cols-5 border-t bg-card pb-[env(safe-area-inset-bottom)]">
          {NAV.map(([n, I]) => <a key={n} href={n === 'Extensions' ? '#/extensions' : undefined} aria-current={n === 'Extensions' ? 'page' : undefined} className="flex h-14 flex-col items-center justify-center gap-1 text-[11px] font-medium text-muted-foreground aria-[current=page]:text-primary"><I className="size-6" />{n}</a>)}
        </nav></div>}</TooltipProvider>
}

const dark = matchMedia('(prefers-color-scheme: dark)')
const setTheme = () => {
  const theme = new URLSearchParams(location.search).get('theme') ?? (dark.matches ? 'dark' : 'light')
  document.documentElement.dataset.theme = theme
  document.documentElement.classList.toggle('dark', theme !== 'light')
}
setTheme()
dark.addEventListener('change', setTheme)
createRoot(document.getElementById('root')!).render(<App />)
