import { lazy, Suspense, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useNames } from '@/lib/address'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading, Message } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { queries, useDeleteDevice, useIsTurningOff, useUpdateDevice } from '@/server/queries'
import type { Permission } from '@/server/types'
import { SAVED } from '@/settings/saved'
import { accessUntil, descriptionOf, deviceName, deviceSchema, permissionTitle } from '@/settings/security'
import { SecurityOn } from './UsersPage'
import { BOAT_ADDRESS } from '@/settings/pages'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

/** Displays, apps and other servers approved through an access request. */
export function DevicesPage() {
  const devices = useQuery(queries.devices)
  return (
    <Page title="Devices" back={BOAT_ADDRESS}>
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
                A display or app that requests access shows up in Notifications. Once it’s approved, it’s listed here.
              </Message>
            )
          }
        </Loaded>
      </SecurityOn>
    </Page>
  )
}

export function DevicePage() {
  const id = useNames().id!
  const devices = useQuery(queries.devices)
  const update = useUpdateDevice()
  const remove = useDeleteDevice()
  const navigate = useNavigate()
  const [isRemoving, setIsRemoving] = useState(false)
  const isTurningOff = useIsTurningOff()
  const device = devices.data?.find((d) => d.clientId === id)
  const name = device ? deviceName(device) : 'Device'
  return (
    <Page
      title={name}
      back="/settings/devices"
      menu={
        device &&
        isTurningOff === false && (
          <DropdownMenuItem variant="destructive" onClick={() => setIsRemoving(true)}>
            <Trash2 /> Remove device
          </DropdownMenuItem>
        )
      }
    >
      <SecurityOn>
        <Loaded query={devices} what="the devices">
          {() =>
            device ? (
              <>
                <Lead>
                  {accessUntil(device.tokenExpiry)} · {device.clientId}
                </Lead>
                <Suspense fallback={<Loading />}>
                  <SettingsForm
                    schema={deviceSchema}
                    configuration={{ description: descriptionOf(device), permissions: device.permissions }}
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
            onSuccess: () => void navigate('/settings/devices', { replace: true, state: SAVED }),
            onError: (problem) => toast.error('Couldn’t remove it', { description: problem.message })
          })
        }
        onClose={() => setIsRemoving(false)}
      >
        It loses access right away. To connect again, it has to request access.
      </Confirm>
    </Page>
  )
}
