import { lazy, Suspense, useState, type FormEvent } from 'react'
import type { RJSFSchema, UiSchema } from '@rjsf/utils'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { needsRestartFor } from '@/app/waiting'
import { Card } from '@/components/Card'
import { Loaded, Loading, Message, Spinner } from '@/components/Message'
import { Page } from '@/components/Page'
import { Button } from '@/components/ui/button'
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import {
  queries,
  useDisableSecurity,
  useEnableSecurity,
  useIsTurningOff,
  useLogin,
  useSaveSecurity
} from '@/server/queries'
import {
  explainErrors,
  securityRestart,
  securitySchema,
  securityToForm,
  securityToServer,
  SETUP_CODE,
  username
} from '@/settings/security'
import { TurningOff } from './UsersPage'
import { BOAT_ADDRESS } from '@/settings/pages'

const SettingsForm = lazy(() => import('@/settings/SettingsForm'))

export function SecurityPage() {
  const { data: login } = useLogin()
  if (!login?.authenticationRequired) return <SecurityOff />
  return (
    <Page title="Security" back={BOAT_ADDRESS}>
      <SecuritySettings />
    </Page>
  )
}

/** Someone who had security on turns it back on as one of its admins. Anyone else becomes the first. */
function SecurityOff() {
  const { data: login } = useLogin()
  const backup = useQuery(queries.securityBackup)
  const enable = useEnableSecurity()
  const [admin, setAdmin] = useState<string>()
  const [isStartingOver, setIsStartingOver] = useState(false)
  if (login?.securityWasEnabled || admin)
    return (
      <Page title="Security" back={BOAT_ADDRESS}>
        <Message title="Security will be enabled when Signal K restarts">
          Signal K can’t restart itself until security is enabled, so restart it the way you normally do. Then sign in
          {admin && ` as ${admin}`}.
        </Message>
      </Page>
    )
  // One for both forms, so that switching between them can't send the second before the first is answered.
  const send = (username: string, body: Parameters<typeof enable.mutateAsync>[0]) =>
    // Awaited, because the callbacks of mutate are dropped when someone leaves the page before it has answered.
    enable.mutateAsync(body).then(() => {
      needsRestartFor('Security')
      setAdmin(username)
    })
  const choose = (startOver: boolean) => {
    enable.reset()
    setIsStartingOver(startOver)
  }
  return (
    // The form for a first admin says that it's disabled.
    <Page title={backup.data && !isStartingOver ? 'Security is disabled' : 'Security'} back={BOAT_ADDRESS}>
      <Loaded query={backup} what="the security settings">
        {(hasBackup) =>
          hasBackup && !isStartingOver ? (
            <TurnBackOn enable={enable} send={send} onStartOver={() => choose(true)} />
          ) : (
            <>
              <TurnOn enable={enable} send={send} />
              {hasBackup && (
                <div className="mt-6 text-center">
                  <Button variant="link" disabled={enable.isPending} onClick={() => choose(false)}>
                    Use an earlier admin
                  </Button>
                </div>
              )}
            </>
          )
        }
      </Loaded>
    </Page>
  )
}

type Send = (
  username: string,
  body: Parameters<ReturnType<typeof useEnableSecurity>['mutateAsync']>[0]
) => Promise<void>

interface TurnBackOnProps {
  enable: ReturnType<typeof useEnableSecurity>
  send: Send
  onStartOver: () => void
}

function TurnBackOn({ enable, send, onStartOver }: TurnBackOnProps) {
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const username = String(form.get('username')).trim()
    // The form shows what went wrong.
    send(username, { restore: true, username, password: String(form.get('password')) }).catch(() => {})
  }
  return (
    <>
      <Card>
        <form onSubmit={submit} className="space-y-4 p-5">
          <label className="block space-y-1.5">
            <span className="font-medium">Username</span>
            <Input name="username" autoComplete="username" autoCapitalize="none" autoCorrect="off" required />
          </label>
          <label className="block space-y-1.5">
            <span className="font-medium">Password</span>
            <Input name="password" type="password" autoComplete="current-password" required />
          </label>
          {enable.isError && (
            <p role="alert" className="text-destructive">
              {enable.error.message}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={enable.isPending}>
            {enable.isPending && <Spinner className="text-current" />} Enable security
          </Button>
        </form>
      </Card>
      <div className="mt-5 text-center">
        <Button variant="link" disabled={enable.isPending} onClick={onStartOver}>
          Start over with a new admin
        </Button>
      </div>
    </>
  )
}

const firstAdminSchema = (needsCode: boolean): RJSFSchema => ({
  type: 'object',
  required: ['userId', 'password', ...(needsCode ? ['setupCode'] : [])],
  properties: {
    userId: username,
    password: { type: 'string', title: 'Password' },
    ...(needsCode && { setupCode: { type: 'string', ...SETUP_CODE } }),
    allow_readonly: {
      type: 'boolean',
      title: 'Allow anyone to view data',
      description: 'Without signing in. They can’t change anything.',
      default: true
    }
  }
})
const FIRST_ADMIN = firstAdminSchema(false)
const FIRST_ADMIN_WITH_CODE = firstAdminSchema(true)
const FIRST_ADMIN_UI: UiSchema = {
  password: { 'ui:widget': 'password', 'ui:options': { autocomplete: 'new-password' } },
  setupCode: { 'ui:options': { autocomplete: 'off' } }
}

/** Security starts with one admin, and takes effect when Signal K next starts. */
function TurnOn({ enable, send }: Omit<TurnBackOnProps, 'onStartOver'>) {
  const { data: login } = useLogin()
  return (
    <>
      <Card className="mb-6 p-4">
        <p className="font-medium">Security is disabled</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Anyone on the boat’s network can change settings, install plugins and control equipment. Enable it to have
          people sign in. You’ll be the first admin.
        </p>
      </Card>
      <Suspense fallback={<Loading />}>
        <SettingsForm
          schema={login?.securitySetupCodeRequired ? FIRST_ADMIN_WITH_CODE : FIRST_ADMIN}
          uiSchema={FIRST_ADMIN_UI}
          configuration={{}}
          isSaving={enable.isPending}
          isFirstTime={false}
          saveLabel="Enable security"
          saveStatus="Not enabled yet"
          transformErrors={explainErrors}
          onSave={(form) => {
            const body = form as { userId: string; password: string; allow_readonly: boolean; setupCode?: string }
            // The form shows what went wrong.
            send(body.userId, body).catch(() => {})
          }}
        />
        {enable.isError && (
          <p role="alert" className="mt-4 px-4 text-destructive">
            {enable.error.message || 'Couldn’t enable security'}
          </p>
        )}
      </Suspense>
    </>
  )
}

function SecuritySettings() {
  const config = useQuery(queries.security)
  const save = useSaveSecurity()
  const users = useQuery(queries.users)
  const isTurningOff = useIsTurningOff()
  const backup = useQuery(queries.securityBackup)
  const { data: login } = useLogin()
  // The server asks for a password, which someone who signs in through another site doesn't have.
  const me = users.data?.find((u) => u.userId === login?.username && u.type === 'admin' && !u.isOIDC)
  if (isTurningOff === undefined) return <Loading />
  if (isTurningOff) return <TurningOff />
  return (
    <Loaded query={config} what="the security settings">
      {(current) =>
        current.immutableConfig ? (
          <Message title="These settings are fixed">
            Signal K was started with its admin set from outside, so security can’t be changed here.
          </Message>
        ) : (
          <Suspense fallback={<Loading />}>
            <SettingsForm
              schema={securitySchema(current)}
              configuration={securityToForm(current)}
              isSaving={save.isPending}
              isFirstTime={false}
              onSave={(form) =>
                void save.mutateAsync(securityToServer(current, form)).then(
                  () => {
                    const waiting = securityRestart(current, form)
                    if (waiting) needsRestartFor(waiting)
                  },
                  (problem: Error) => toast.error('Couldn’t save', { description: problem.message })
                )
              }
            />
            {me && typeof backup.data === 'boolean' && <TurnOff username={me.userId} isSaving={save.isPending} />}
          </Suspense>
        )
      }
    </Loaded>
  )
}

function TurnOff({ username, isSaving }: { username: string; isSaving: boolean }) {
  const disable = useDisableSecurity()
  const [isAsking, setIsAsking] = useState(false)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const password = String(new FormData(event.currentTarget).get('password'))
    void disable.mutateAsync({ username, password }).then(
      () => needsRestartFor('Security'),
      () => {}
    )
  }
  return (
    <>
      <Button
        variant="secondary"
        className="mt-6 w-full text-destructive"
        disabled={isSaving}
        onClick={() => {
          disable.reset()
          setIsAsking(true)
        }}
      >
        Disable security
      </Button>
      <AlertDialog open={isAsking} onOpenChange={(open) => !disable.isPending && setIsAsking(open)}>
        <AlertDialogContent>
          <form onSubmit={submit} className="contents">
            <AlertDialogHeader>
              <AlertDialogTitle>Disable security?</AlertDialogTitle>
            </AlertDialogHeader>
            {/* For password managers, which fill in the password of the account they see. */}
            <input type="text" name="username" autoComplete="username" value={username} readOnly hidden />
            <label className="block space-y-1.5">
              <span className="font-medium">Password</span>
              <Input name="password" type="password" autoComplete="current-password" autoFocus required />
            </label>
            {disable.isError && (
              <p role="alert" className="text-destructive">
                {disable.error.message === 'Invalid username or password'
                  ? 'That password isn’t right.'
                  : disable.error.message}
              </p>
            )}
            <AlertDialogFooter>
              <AlertDialogCancel disabled={disable.isPending}>Cancel</AlertDialogCancel>
              <Button type="submit" variant="destructive" disabled={disable.isPending}>
                {disable.isPending && <Spinner className="text-current" />} Disable
              </Button>
            </AlertDialogFooter>
          </form>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
