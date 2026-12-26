import { useMemo } from 'react'
import { Link } from 'react-router'
import { Plus, CircleArrowUp } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CheckForUpdates } from '@/plugins/CheckForUpdates'
import { ChangeMark, PluginList } from '@/plugins/PluginList'
import { hasProblem, type Plugin } from '@/plugins/model'
import { createSearch } from '@/plugins/search'
import { usePlugins } from '@/plugins/usePlugins'
import { useUpdates } from '@/plugins/useUpdates'

const FILTERS = {
  all: { label: 'All plugins', empty: '', matches: () => true },
  // A plugin with nothing to turn on is always working.
  on: {
    label: 'Turned on',
    empty: 'Nothing is turned on',
    matches: (e: Plugin) => !!e.installed && (e.installed.state ?? 'on') === 'on'
  },
  off: {
    label: 'Turned off',
    empty: 'Nothing is turned off',
    matches: (e: Plugin) => !!e.installed?.state && e.installed.state !== 'on'
  },
  problems: { label: 'With problems', empty: 'No problems', matches: hasProblem }
} satisfies Record<string, { label: string; empty: string; matches: (e: Plugin) => boolean }>
type Filter = keyof typeof FILTERS
const isFilter = (value: string | null): value is Filter => !!value && Object.hasOwn(FILTERS, value)

export function PluginsPage() {
  const { installed, changed, isPending, error } = usePlugins()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const shown = params.get('show')
  const filter = isFilter(shown) ? shown : 'all'
  // Both are kept in the address so that Back from a plugin returns to the same list.
  const narrow = (q: string, show: Filter) =>
    setParams({ ...(q && { q }), ...(show !== 'all' && { show }) }, { replace: true })
  const search = useMemo(() => {
    const ids = new Set(installed.map((e) => e.id))
    return createSearch([...installed, ...changed.filter((e) => !ids.has(e.id))])
  }, [installed, changed])
  const found = search(query).filter(FILTERS[filter].matches)
  const isNew = (e: Plugin) => !e.installed
  const needsSetup = (e: Plugin) => e.installed?.state === 'setup'
  const groups = [
    { title: 'New', plugins: found.filter(isNew) },
    { title: 'Needs setup', plugins: found.filter(needsSetup), line: statusLine },
    { title: 'Installed', plugins: found.filter((e) => !isNew(e) && !needsSetup(e)), line: statusLine }
  ]
  return (
    <Page
      wide
      title="Plugins"
      actions={
        <ButtonLink aria-label="Install a plugin" to="/plugins/add">
          <Plus className="size-5" /> Install
        </ButtonLink>
      }
      aside={<UpdatesChip />}
      menu={<MenuItems />}
    >
      <div className="flex gap-2">
        <div className="min-w-0 flex-1">
          <SearchField label="Search installed plugins" value={query} onChange={(q) => narrow(q, filter)} />
        </div>
        <Select
          items={Object.fromEntries(Object.entries(FILTERS).map(([value, { label }]) => [value, label]))}
          value={filter}
          onValueChange={(value) => narrow(query, isFilter(value) ? value : 'all')}
        >
          <SelectTrigger aria-label="Filter" className="flex-none bg-card shadow-card">
            <SelectValue />
          </SelectTrigger>
          <SelectContent align="end">
            {Object.entries(FILTERS).map(([value, { label }]) => (
              <SelectItem key={value} value={value}>
                {label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {isPending && <Loading />}
      {error && !installed.length && <Message title="Couldn’t load your plugins">{error.message}</Message>}
      {groups.map(({ title, plugins, line }) =>
        plugins.length ? (
          <Section key={title} title={title}>
            <PluginList plugins={plugins} line={line} end={onOff} />
          </Section>
        ) : null
      )}
      {!isPending && !error && !found.length && filter !== 'all' && (
        <Message
          title={query ? `Nothing here matches “${query.trim()}”` : FILTERS[filter].empty}
          action={
            <Button variant="secondary" onClick={() => narrow(query, 'all')}>
              Show all
            </Button>
          }
        />
      )}
      {!isPending && !error && !found.length && filter === 'all' && (
        <Message
          title={query ? `Nothing installed matches “${query.trim()}”` : 'No plugins yet'}
          action={
            <ButtonLink to={`/plugins/add${query ? `?q=${encodeURIComponent(query)}` : ''}`}>
              {query ? 'Search all plugins' : 'Install a plugin'}
            </ButtonLink>
          }
        />
      )}
    </Page>
  )
}

/** What a plugin says about itself matters most when it's a problem. */
function statusLine(e: Plugin) {
  const status = e.installed?.status
  if (e.installed?.cantRun) return <span className="text-destructive">WebAssembly is turned off</span>
  if (status?.type === 'error') return <span className="text-destructive">{status.message}</span>
  return e.line
}

function onOff(e: Plugin) {
  if (e.change) return <ChangeMark change={e.change} />
  return e.installed?.state === 'off' && 'Off'
}

function MenuItems() {
  const { available, updateAll } = useUpdates()
  return (
    <>
      {available.length > 0 && (
        <DropdownMenuItem onClick={updateAll}>
          <CircleArrowUp /> Update all
        </DropdownMenuItem>
      )}
      <CheckForUpdates />
    </>
  )
}

/** Leads to the same page as Notifications. Just the icon and count on a narrow phone. */
function UpdatesChip() {
  const count = useUpdates().available.length
  if (!count) return null
  const words = count === 1 ? '1 update available' : `${count} updates available`
  return (
    <Link
      to="/plugins/updates"
      aria-label={words}
      className="flex h-9 flex-none items-center gap-1.5 rounded-full bg-card px-3 text-sm font-medium text-primary shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <CircleArrowUp className="size-5" />
      <span className="@xs:hidden">{count}</span>
      <span className="hidden @xs:inline">{words}</span>
    </Link>
  )
}
