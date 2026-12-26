import { lazy, Suspense, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { useNames } from '@/lib/address'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Loaded, Loading, Message } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page } from '@/components/Page'
import { DropdownMenuItem } from '@/components/ui/dropdown-menu'
import { queries, useAddUser, useDeleteUser, useIsTurningOff, useLogin, useUpdateUser } from '@/server/queries'
import type { Permission } from '@/server/types'
import { SAVED } from '@/settings/saved'
import { explainErrors, newUserSchema, permissionTitle, userSchema, whyKeep } from '@/settings/security'
import { BOAT_ADDRESS } from '@/settings/pages'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

const PASSWORD = { 'ui:widget': 'password', 'ui:options': { autocomplete: 'new-password' } }
const userPath = (id: string) => `/settings/users/${encodeURIComponent(id)}`
const failed = (what: string) => (problem: Error) => toast.error(`Couldn’t ${what}`, { description: problem.message })

/** Until the restart, the server has no users to show or change. */
export const TurningOff = () => <Message title="Security will be disabled when Signal K restarts" />

/** Users only exist with security on. Without it, these pages say so and lead to turning it on. */
export function SecurityOn({ children }: { children: ReactNode }) {
  const { data: login } = useLogin()
  const isTurningOff = useIsTurningOff()
  if (isTurningOff === undefined) return <Loading />
  if (isTurningOff) return <TurningOff />
  if (login?.authenticationRequired) return children
  return (
    <Message
      title="Security is disabled"
      action={
        <ButtonLink to="/settings/security" replace>
          Enable security
        </ButtonLink>
      }
    >
      Anyone on the boat’s network can change anything. Enable security to have people sign in.
    </Message>
  )
}

export function UsersPage() {
  const users = useQuery(queries.users)
  const me = useLogin().data?.username
  const isTurningOff = useIsTurningOff()
  return (
    <Page
      title="Users"
      back={BOAT_ADDRESS}
      aside={
        isTurningOff === false && (
          <ButtonLink to="/settings/users/new" variant="secondary" size="sm">
            <Plus /> Add user
          </ButtonLink>
        )
      }
    >
      <SecurityOn>
        <Loaded query={users} what="the users">
          {(list) => (
            <Card>
              {list
                .toSorted((a, b) => a.userId.localeCompare(b.userId))
                .map((u) => (
                  <Row
                    key={u.userId}
                    to={userPath(u.userId)}
                    title={u.userId === me ? `${u.userId} (you)` : u.userId}
                    line={permissionTitle(u.type)}
                  />
                ))}
            </Card>
          )}
        </Loaded>
      </SecurityOn>
    </Page>
  )
}

export function NewUserPage() {
  const add = useAddUser()
  const navigate = useNavigate()
  return (
    <Page title="Add user" back="/settings/users">
      <SecurityOn>
        <Suspense fallback={<Loading />}>
          <SettingsForm
            schema={newUserSchema}
            uiSchema={{ password: PASSWORD }}
            configuration={{}}
            isSaving={add.isPending}
            isFirstTime={false}
            saveLabel="Add user"
            transformErrors={explainErrors}
            onSave={(form) =>
              add.mutate(form as { userId: string; password: string; type: Permission }, {
                onSuccess: () => void navigate('/settings/users', { replace: true, state: SAVED }),
                onError: failed('add them')
              })
            }
          />
        </Suspense>
      </SecurityOn>
    </Page>
  )
}

export function UserPage() {
  const id = useNames().id!
  const users = useQuery(queries.users)
  const me = useLogin().data?.username
  const update = useUpdateUser()
  const remove = useDeleteUser()
  const navigate = useNavigate()
  const [isRemoving, setIsRemoving] = useState(false)
  // The password never comes back, so the form starts again after each save to clear it.
  const [saves, setSaves] = useState(0)
  const isTurningOff = useIsTurningOff()
  const user = users.data?.find((u) => u.userId === id)
  const keep = user && users.data && whyKeep(user, users.data, me)
  return (
    <Page
      title={id}
      back="/settings/users"
      menu={
        user &&
        isTurningOff === false && (
          <DropdownMenuItem variant="destructive" disabled={!!keep} onClick={() => setIsRemoving(true)}>
            <Trash2 /> Remove user
          </DropdownMenuItem>
        )
      }
    >
      <SecurityOn>
        <Loaded query={users} what="the users">
          {() =>
            user ? (
              <>
                {keep && <Lead>{keep}</Lead>}
                <Suspense fallback={<Loading />}>
                  <SettingsForm
                    key={saves}
                    schema={userSchema(!keep)}
                    uiSchema={{ password: PASSWORD }}
                    configuration={{ type: user.type }}
                    isSaving={update.isPending}
                    isFirstTime={false}
                    onSave={(form) =>
                      update.mutate(
                        { userId: id, type: form.type as Permission, password: form.password as string | undefined },
                        {
                          onSuccess: () => setSaves((n) => n + 1),
                          onError: failed('save')
                        }
                      )
                    }
                  />
                </Suspense>
              </>
            ) : (
              <Message title="There’s no such user">They may have been removed.</Message>
            )
          }
        </Loaded>
      </SecurityOn>
      <Confirm
        open={isRemoving}
        title={`Remove ${id}?`}
        action="Remove"
        destructive
        onConfirm={() =>
          remove.mutate(id, {
            onSuccess: () => void navigate('/settings/users', { replace: true, state: SAVED }),
            onError: failed('remove them')
          })
        }
        onClose={() => setIsRemoving(false)}
      >
        They won’t be able to sign in again.
      </Confirm>
    </Page>
  )
}
