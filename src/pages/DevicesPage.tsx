import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading, Message } from '@/components/Message'
import { Page } from '@/components/Page'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { queries, useDeleteDevice, useUpdateDevice } from '@/server/queries'
import type { Permission } from '@/server/types'
import { SAVED } from '@/settings/saved'
import { accessUntil, deviceName, deviceSchema, permissionTitle } from '@/settings/security'
import { SecurityOn } from './UsersPage'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

/** Displays, apps and other servers that were let in through an access request. */
export function DevicesPage() {
  const devices = useQuery(queries.devices)
  return (
    <Page title="Devices" back="/settings">
      <SecurityOn>
        <Loaded query={devices} what="the devices">
          {(list) =>
            list.length ? (
              <Card>
                {list
                  .toSorted((a, b) => deviceName(a).localeCompare(deviceName(b)))
                  .map((d) => (
                    <Row
                      key={d.clientId}
                      to={`/settings/devices/${encodeURIComponent(d.clientId)}`}
                      title={deviceName(d)}
                      line={`${permissionTitle(d.permissions)} · ${accessUntil(d.tokenExpiry)}`}
                    />
                  ))}
              </Card>
            ) : (
              <Message title="No devices yet">
                A display or app that asks for access shows up in Notifications. Once you let it in, it’s listed here.
              </Message>
            )
          }
        </Loaded>
      </SecurityOn>
    </Page>
  )
}

export function DevicePage() {
  const id = useParams().id!
  const devices = useQuery(queries.devices)
  const update = useUpdateDevice()
  const remove = useDeleteDevice()
  const navigate = useNavigate()
  const [isRemoving, setIsRemoving] = useState(false)
  const device = devices.data?.find((d) => d.clientId === id)
  const name = device ? deviceName(device) : 'Device'
  return (
    <Page
      title={name}
      back="/settings/devices"
      menu={
        device && (
          <>
            <DropdownMenuItem variant="destructive" onClick={() => setIsRemoving(true)}>
              <Trash2 /> Remove device
            </DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )
      }
    >
      <SecurityOn>
        <Loaded query={devices} what="the devices">
          {() =>
            device ? (
              <>
                <p className="mb-4 px-1 text-sm text-muted-foreground">
                  {accessUntil(device.tokenExpiry)} · {device.clientId}
                </p>
                <Suspense fallback={<Loading />}>
                  <SettingsForm
                    schema={deviceSchema}
                    configuration={{ description: device.description, permissions: device.permissions }}
                    isSaving={update.isPending}
                    isFirstTime={false}
                    onSave={(form) =>
                      update.mutate(
                        {
                          clientId: id,
                          permissions: form.permissions as Permission,
                          description: form.description as string | undefined
                        },
                        {
                          onSuccess: () => toast.success('Saved'),
                          onError: (problem) => toast.error('Couldn’t save', { description: problem.message })
                        }
                      )
                    }
                  />
                </Suspense>
              </>
            ) : (
              <Message title="There’s no such device">It may have been removed.</Message>
            )
          }
        </Loaded>
      </SecurityOn>
      <Confirm
        open={isRemoving}
        title={`Remove ${name}?`}
        action="Remove"
        destructive
        onConfirm={() =>
          remove.mutate(id, {
            onSuccess: () => {
              toast.success(`Removed ${name}`)
              void navigate('/settings/devices', { replace: true, state: SAVED })
            },
            onError: (problem) => toast.error('Couldn’t remove it', { description: problem.message })
          })
        }
        onClose={() => setIsRemoving(false)}
      >
        It loses access right away. To connect again, it has to ask again.
      </Confirm>
    </Page>
  )
}
