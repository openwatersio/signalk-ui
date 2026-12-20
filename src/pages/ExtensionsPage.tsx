import { useMemo } from 'react'
import { Link } from 'react-router'
import { Plus, CircleArrowUp } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { ButtonLink } from '@/components/ButtonLink'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { CheckForUpdates } from '@/extensions/CheckForUpdates'
import { ChangeMark, ExtensionList } from '@/extensions/ExtensionList'
import type { Extension } from '@/extensions/model'
import { createSearch } from '@/extensions/search'
import { useExtensions } from '@/extensions/useExtensions'
import { useUpdates } from '@/extensions/useUpdates'

export function ExtensionsPage() {
  const { installed, changed, isPending, error } = useExtensions()
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const search = useMemo(() => {
    const ids = new Set(installed.map((e) => e.id))
    return createSearch([...installed, ...changed.filter((e) => !ids.has(e.id))])
  }, [installed, changed])
  const found = search(query)
  const isNew = (e: Extension) => !e.installed
  const groups = [
    { title: 'New', extensions: found.filter(isNew) },
    { title: 'Installed', extensions: found.filter((e) => !isNew(e)), line: statusLine }
  ]
  return (
    <Page
      title="Extensions"
      actions={
        <ButtonLink size="icon" aria-label="Add an extension" to="/extensions/add">
          <Plus className="size-6" />
        </ButtonLink>
      }
      aside={<UpdatesChip />}
      menu={<MenuItems />}
    >
      <SearchField
        label="Search installed extensions"
        value={query}
        onChange={(q) => setParams(q ? { q } : {}, { replace: true })}
      />
      {isPending && <Loading />}
      {error && !installed.length && <Message title="Couldn’t load your extensions">{error.message}</Message>}
      {groups.map(({ title, extensions, line }) =>
        extensions.length ? (
          <Section key={title} title={title}>
            <ExtensionList extensions={extensions} line={line} end={onOff} />
          </Section>
        ) : null
      )}
      {!isPending && !error && !found.length && (
        <Message
          title={query ? `Nothing installed matches “${query.trim()}”` : 'No extensions yet'}
          action={
            <ButtonLink to={`/extensions/add${query ? `?q=${encodeURIComponent(query)}` : ''}`}>
              {query ? 'Search all extensions' : 'Add an extension'}
            </ButtonLink>
          }
        />
      )}
    </Page>
  )
}

/** What an extension says about itself matters most when it's a problem. */
function statusLine(e: Extension) {
  const status = e.installed?.status
  if (status?.type === 'error') return <span className="text-destructive">{status.message}</span>
  return e.line
}

function onOff(e: Extension) {
  if (e.change) return <ChangeMark change={e.change} />
  return e.installed?.plugin && !e.installed.plugin.data?.enabled && 'Off'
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
      to="/extensions/updates"
      aria-label={words}
      className="flex h-9 flex-none items-center gap-1.5 rounded-full bg-card px-3 text-sm font-medium text-primary shadow-card outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <CircleArrowUp className="size-5" />
      <span className="@xs:hidden">{count}</span>
      <span className="hidden @xs:inline">{words}</span>
    </Link>
  )
}
