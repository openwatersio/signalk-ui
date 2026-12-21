import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Switch } from '@/components/ui/switch'
import { queries, useDeleteConnection, useSaveConnection } from '@/server/queries'
import type { Connection } from '@/server/types'
import { connectionSchema, toForm, toServer, typeTitle, type ConnectionForm } from '@/settings/connections'
import { ConnectionDevices } from '@/pages/SourcePage'
import { SAVED } from '@/settings/saved'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))
const pathOf = (id: string) => `/settings/connections/${encodeURIComponent(id)}`

/** How a connection is doing, from what the server last said about it and how much it's sending. */
function useHealth(c: Connection): { text: string; isProblem: boolean } {
  const status = useQuery(queries.statuses).data?.find((s) => s.statusType === 'provider' && s.id === c.id)
  const rate = useQuery(queries.statistics).data?.providerStatistics?.[c.id]?.deltaRate
  if (c.enabled === false) return { text: 'Off', isProblem: false }
  if (status?.type === 'error') return { text: status.message, isProblem: true }
  const flow = rate === undefined ? undefined : rate ? `${Math.round(rate)} updates a second` : 'No data coming in'
  return { text: [flow, status?.message].filter(Boolean).join(' · ') || typeTitle(c), isProblem: rate === 0 }
}

export function ConnectionsPage() {
  const connections = useQuery(queries.connections)
  return (
    <Page
      title="Connections"
      back="/settings"
      aside={
        <ButtonLink to="/settings/connections/new" variant="secondary" size="sm">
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
              Add one for each way instruments reach this computer, such as an NMEA 2000 gateway.
            </Message>
          )
        }
      </Loaded>
    </Page>
  )
}

function ConnectionRow({ connection: c }: { connection: Connection }) {
  const save = useSaveConnection()
  const health = useHealth(c)
  return (
    <Row
      to={pathOf(c.id)}
      title={c.id}
      line={<span className={health.isProblem ? 'text-destructive' : undefined}>{health.text}</span>}
      action={
        c.editable !== false && (
          <Switch
            aria-label={`${c.id} on`}
            checked={c.enabled !== false}
            disabled={save.isPending}
            onCheckedChange={(enabled) =>
              save.mutate(
                { ...c, enabled, originalId: c.id },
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
  const id = useParams().id
  const isNew = id === undefined
  const connections = useQuery(queries.connections)
  const ports = useQuery(queries.serialPorts).data ?? []
  const save = useSaveConnection()
  const remove = useDeleteConnection()
  const navigate = useNavigate()
  const [isRemoving, setIsRemoving] = useState(false)
  const connection = connections.data?.find((c) => c.id === id)
  const title = isNew ? 'Add connection' : id

  const onSave = (form: Record<string, unknown>) => {
    const next = toServer(form as ConnectionForm, connection)
    save.mutate(next, {
      onSuccess: () => {
        toast.success(isNew ? `Added ${next.id}` : 'Saved')
        if (isNew || next.id !== id) void navigate(pathOf(next.id), { replace: true, state: SAVED })
      },
      onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
    })
  }

  return (
    <Page
      title={title}
      back="/settings/connections"
      menu={
        connection && (
          <>
            <DropdownMenuItem variant="destructive" onClick={() => setIsRemoving(true)}>
              <Trash2 /> Remove connection
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )
      }
    >
      <Loaded query={connections} what="the connections">
        {() =>
          isNew || (connection && connection.editable !== false) ? (
            <Suspense fallback={<Loading />}>
              {connection && <Health connection={connection} />}
              {connection && (
                <div className="mb-6 *:first:mt-0">
                  <ConnectionDevices connection={connection.id} />
                </div>
              )}
              <SettingsForm
                schema={connectionSchema(ports, connection)}
                configuration={connection ? toForm(connection) : { enabled: true, logging: false }}
                isSaving={save.isPending}
                isFirstTime={false}
                saveLabel={isNew ? 'Add connection' : undefined}
                onSave={onSave}
              />
            </Suspense>
          ) : connection ? (
            <Message title="This connection is set up by hand">
              Its settings are more than this page can show. Change it in the settings file, or in the standard admin
              UI.
            </Message>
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
            onSuccess: () => {
              toast.success(`Removed ${id}`)
              void navigate('/settings/connections', { replace: true, state: SAVED })
            },
            onError: (problem) => toast.error('Couldn’t remove it', { description: problem.message })
          })
        }
        onClose={() => setIsRemoving(false)}
      >
        Signal K stops reading from it. Data that only came from here stops arriving.
      </Confirm>
    </Page>
  )
}

function Health({ connection }: { connection: Connection }) {
  const health = useHealth(connection)
  return (
    <p className={`mb-4 px-1 text-sm ${health.isProblem ? 'text-destructive' : 'text-muted-foreground'}`}>
      {health.text}
    </p>
  )
}
