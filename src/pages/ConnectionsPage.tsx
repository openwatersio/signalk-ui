import { lazy, Suspense, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useLocation, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading, LoadFailed, Message, Spinner } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page, Section } from '@/components/Page'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { useConnectionState } from '@/server/connection'
import { queries, useDeleteConnection, useDiscover, useEnableConnection, useSaveConnection } from '@/server/queries'
import type { Connection } from '@/server/types'
import {
  connectionSchema,
  describeFound,
  explainErrors,
  foundForm,
  notAdded,
  toForm,
  toServer,
  typeTitle,
  type ConnectionForm
} from '@/settings/connections'
import { useNames } from '@/lib/address'
import { ConnectionDevices } from '@/pages/SourcePage'
import { RemoteAccess } from '@/pages/RemoteAccess'
import { isWebSocket, moveAsked, remoteOf } from '@/settings/remoteAccess'
import { SAVED } from '@/settings/saved'
import { BOAT_ADDRESS } from '@/settings/pages'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))
const NEW = '/settings/connections/new'
const pathOf = (id: string) => `/settings/connections/${encodeURIComponent(id)}`

/** How a connection is doing, from what the server last said about it and how much it's sending. */
function useHealth(c: Connection): { text: string; isProblem: boolean } {
  const status = useQuery(queries.statuses).data?.find((s) => s.statusType === 'provider' && s.id === c.id)
  const rate = useQuery(queries.statistics).data?.providerStatistics?.[c.id]?.deltaRate
  if (c.enabled === false) return { text: 'Disabled', isProblem: false }
  if (status?.type === 'error') return { text: status.message, isProblem: true }
  const flow = rate === undefined ? undefined : rate ? `${Math.round(rate)} updates a second` : 'No data coming in'
  return { text: [flow, status?.message].filter(Boolean).join(' · ') || typeTitle(c), isProblem: rate === 0 }
}

export function ConnectionsPage() {
  const connections = useQuery(queries.connections)
  return (
    <Page
      title="Connections"
      back={BOAT_ADDRESS}
      aside={
        <ButtonLink to={NEW} variant="secondary" size="sm">
          <Plus /> Add connection
        </ButtonLink>
      }
    >
      <Loaded query={connections} what="the connections">
        {(list) =>
          list.length ? (
            <Card>
              {list.map((c, i) => (
                <ConnectionRow key={`${c.id}-${i}`} connection={c} />
              ))}
            </Card>
          ) : (
            <Message title="No connections yet">
              Add one for each way instruments reach Signal K, such as an NMEA 2000 gateway.
            </Message>
          )
        }
      </Loaded>
    </Page>
  )
}

function ConnectionRow({ connection: c }: { connection: Connection }) {
  const save = useEnableConnection()
  const health = useHealth(c)
  return (
    <Row
      to={pathOf(c.id)}
      title={c.id}
      line={<span className={health.isProblem ? 'text-destructive' : undefined}>{health.text}</span>}
      action={
        c.editable !== false && (
          <Switch
            aria-label={`${c.id} enabled`}
            checked={c.enabled !== false}
            disabled={save.isPending}
            onCheckedChange={(enabled) =>
              save.mutate(
                { id: c.id, enabled },
                { onError: (problem) => toast.error('Couldn’t change it', { description: problem.message }) }
              )
            }
          />
        )
      }
    />
  )
}

export function ConnectionPage() {
  const id = useNames().id
  const isNew = id === undefined
  const connections = useQuery(queries.connections)
  const ports = useQuery(queries.serialPorts).data ?? []
  const hasCanboat = useQuery(queries.hasCanboat).data
  const save = useSaveConnection()
  const remove = useDeleteConnection()
  const navigate = useNavigate()
  const [isRemoving, setIsRemoving] = useState(false)
  const connection = connections.data?.find((c) => c.id === id)
  /** The one that was chosen from what Signal K found. */
  const chosen = useLocation().state as Partial<Chosen> | null
  const found = chosen?.found
  const title = isNew ? 'Add connection' : id

  const onSave = (form: Record<string, unknown>) => {
    const next = toServer(form, connection)
    save.mutate(next, {
      onSuccess: () => {
        if (connection && next.id !== id) moveAsked(connection.id, next.id, remoteOf(toForm(connection)))
        // Drawn at once. Otherwise the old form can be typed in for a moment on a slow device, and that is lost.
        if (isNew || next.id !== id) void navigate(pathOf(next.id), { replace: true, state: SAVED, flushSync: true })
      },
      onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
    })
  }

  return (
    <Page
      title={title}
      back={found ? NEW : '/settings/connections'}
      menu={
        connection && (
          <DropdownMenuItem variant="destructive" onClick={() => setIsRemoving(true)}>
            <Trash2 /> Remove connection
          </DropdownMenuItem>
        )
      }
    >
      <Loaded query={connections} what="the connections">
        {(list) =>
          isNew || (connection && connection.editable !== false) ? (
            <Suspense fallback={<Loading />}>
              {connection && <Health connection={connection} />}
              {connection && (
                <div className="mb-6 *:first:mt-0">
                  <ConnectionDevices connection={connection.id} />
                </div>
              )}
              {isNew && !found && <Discovered existing={list} />}
              {/* A new page takes this one's place once it's saved under another name, and wouldn't have what is typed meanwhile. */}
              <div inert={save.isPending && save.variables.id !== id}>
                <SettingsForm
                  key={found?.id}
                  schema={connectionSchema(ports, connection, hasCanboat)}
                  configuration={connection ? toForm(connection) : (chosen?.form ?? { enabled: true, logging: false })}
                  isSaving={save.isPending}
                  isFirstTime={false}
                  saveLabel={isNew ? 'Add connection' : undefined}
                  transformErrors={explainErrors}
                  above={
                    connection &&
                    ((form, change) =>
                      form.type === 'SignalK' &&
                      isWebSocket(form.kind) && (
                        <RemoteAccess connection={connection} form={form} onToken={(token) => change({ token })} />
                      ))
                  }
                  onSave={onSave}
                />
              </div>
            </Suspense>
          ) : connection ? (
            <Message title="This connection is set up by hand">
              Its settings are more than this page can show. Change it in the settings file, or in the standard admin
              UI.
            </Message>
          ) : connections.error ? (
            // The list is from before. One that was just saved isn't in it, and is not missing.
            <LoadFailed what="the connections" error={connections.error} onRetry={() => void connections.refetch()} />
          ) : (
            <Message title="There’s no such connection">It may have been removed.</Message>
          )
        }
      </Loaded>
      <Confirm
        open={isRemoving}
        title={`Remove ${id}?`}
        action="Remove"
        destructive
        onConfirm={() =>
          remove.mutate(id!, {
            onSuccess: () => void navigate('/settings/connections', { replace: true, state: SAVED }),
            onError: (problem) => toast.error('Couldn’t remove it', { description: problem.message })
          })
        }
        onClose={() => setIsRemoving(false)}
      >
        Data that only comes from this connection stops arriving.
      </Confirm>
    </Page>
  )
}

interface Chosen {
  found: Connection
  form: ConnectionForm
}

/** How long Signal K listens for most of what it can find. A slower one still joins the list. */
const SEARCH_MS = 10_000
/** A second search during the first misses what the first has heard, so coming back to the page doesn't start one. */
let lastSearch = -SEARCH_MS

/** What Signal K finds on the network while the page is open. Choosing one fills in the form. */
function Discovered({ existing }: { existing: Connection[] }) {
  const found = notAdded(useQuery(queries.discovered).data ?? [], existing)
  const { mutate: discover, isError } = useDiscover()
  const [isOver, setIsOver] = useState(false)
  const isOpen = useConnectionState() === 'open'
  useEffect(() => {
    // What it finds before the connection is open would be missed.
    if (!isOpen) return
    if (Date.now() - lastSearch >= SEARCH_MS) {
      lastSearch = Date.now()
      discover()
    }
    const timer = setTimeout(() => setIsOver(true), lastSearch + SEARCH_MS - Date.now())
    return () => clearTimeout(timer)
  }, [discover, isOpen])
  if (!found.length && (isOver || isError)) return null
  return (
    <div className="mb-6 *:first:mt-0">
      <Section title="Discovered connections">
        {found.length ? (
          <Card>
            {describeFound(found).map(({ connection: c, name, line }) => (
              // The address differs so that leaving a form with something typed in it asks first.
              <Row
                key={c.id}
                to={`${NEW}?found=${encodeURIComponent(c.id)}`}
                state={{ found: c, form: foundForm(c, existing) } satisfies Chosen}
                title={name}
                line={line}
              />
            ))}
          </Card>
        ) : (
          <div role="status" aria-label="Loading" className="flex justify-center py-2">
            <Spinner className="size-7" />
          </div>
        )}
      </Section>
    </div>
  )
}

function Health({ connection }: { connection: Connection }) {
  const health = useHealth(connection)
  return <Lead isProblem={health.isProblem}>{health.text}</Lead>
}
