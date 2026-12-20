import { useMemo } from 'react'
import { Plus, RefreshCw, CircleArrowUp } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SearchField } from '@/components/SearchField'
import { ButtonLink } from '@/components/ButtonLink'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { ChangeMark, ExtensionList } from '@/extensions/ExtensionList'
import type { Extension } from '@/extensions/model'
import { createSearch } from '@/extensions/search'
import { useExtensions } from '@/extensions/useExtensions'
import { useCheckForUpdates, useInstall } from '@/server/queries'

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
  const isUpdate = (e: Extension) => !!e.installed?.update && !e.change
  const groups = [
    { title: 'New', extensions: found.filter(isNew) },
    {
      title: 'Updates',
      extensions: found.filter(isUpdate),
      line: (e: Extension) => `${e.installed!.version} to ${e.installed!.update}`
    },
    { title: 'Installed', extensions: found.filter((e) => !isNew(e) && !isUpdate(e)), line: statusLine }
  ]
  return (
    <Page
      title="Extensions"
      actions={
        <ButtonLink size="icon" aria-label="Add an extension" to="/extensions/add">
          <Plus className="size-6" />
        </ButtonLink>
      }
      menu={<MenuItems updates={installed.filter(isUpdate)} />}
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

function MenuItems({ updates }: { updates: Extension[] }) {
  const install = useInstall()
  const check = useCheckForUpdates()
  return (
    <>
      {updates.length > 0 && (
        <DropdownMenuItem
          onClick={() => updates.forEach((e) => install.mutate({ name: e.id, version: e.installed!.update! }))}
        >
          <CircleArrowUp /> Update all
        </DropdownMenuItem>
      )}
      <DropdownMenuItem
        onClick={() =>
          toast.promise(check.mutateAsync(), {
            loading: 'Checking for updates…',
            success: 'Checked for updates',
            error: 'Couldn’t check for updates'
          })
        }
      >
        <RefreshCw /> Check for updates
      </DropdownMenuItem>
    </>
  )
}
