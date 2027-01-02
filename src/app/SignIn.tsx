import { useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react'
import { focusManager, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@base-ui/react/dialog'
import { toast } from 'sonner'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { queries, useCreateFirstAdmin, useLogin, useSignIn } from '@/server/queries'
import { NO_SECURITY, SETUP_CODE, USERNAME, USERNAME_RULE } from '@/settings/security'
import { Entry, EntryField, Username } from './Entry'
import { RequestAccount, type Asked } from './RequestAccount'

export function SignIn() {
  const { data: login } = useLogin()
  const [isAsking, setIsAsking] = useState(false)
  // Kept while they are back here, since an admin can still answer it.
  const [asked, setAsked] = useState<Asked>()
  // Here, because Signal K can refuse an admin and have one all the same. What it said then shows where they sign in.
  const [problem, setProblem] = useState<string>()
  const look = login?.readOnlyAccess && (
    <a className="font-medium text-primary" href="#/">
      Continue without signing in
    </a>
  )
  if (login?.noUsers)
    return (
      <FirstAdmin problem={problem} onProblem={setProblem}>
        {look}
      </FirstAdmin>
    )
  if (isAsking) return <RequestAccount asked={asked} onAsked={setAsked} onLeave={() => setIsAsking(false)} />
  return (
    <SignInForm title="Sign in to Signal K" problem={problem}>
      {login?.allowNewUserRegistration && (
        <Button
          variant="link"
          onClick={() => {
            setProblem(undefined)
            setIsAsking(true)
          }}
        >
          Request an account
        </Button>
      )}
      {look}
    </SignInForm>
  )
}

interface SignInAgainProps {
  username?: string
  /** Gives up the changes, for whoever isn't that person. */
  onLeave: () => void
}

/**
 * Covers the page someone was changing when their session ended, which is still there once they sign in. The changes are
 * theirs, so nobody else can sign in here without leaving them.
 */
export function SignInAgain({ username, onLeave }: SignInAgainProps) {
  const title = 'Sign in to save your changes'
  // Toasts then keep clear of this page's title and not of the one it covers. See toasts.css.
  useLayoutEffect(() => {
    document.documentElement.dataset.covered = ''
    return () => void delete document.documentElement.dataset.covered
  }, [])
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Popup aria-label={title} className="fixed inset-0 z-50 overflow-y-auto bg-background outline-none">
          <SignInForm title={title} username={username}>
            <Button variant="link" onClick={onLeave}>
              Leave without saving
            </Button>
          </SignInForm>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  )
}

interface FirstAdminProps {
  problem?: string
  onProblem: (problem?: string) => void
  children?: ReactNode
}

/**
 * For a server with security on and nobody to sign in, so there is no admin to ask for an account either. Single sign-on
 * isn't offered, because it could make someone who isn't an admin the first user, and then nobody can become one. See
 * docs/server-issues.md.
 */
function FirstAdmin({ problem, onProblem, children }: FirstAdminProps) {
  const { data: login } = useLogin()
  const client = useQueryClient()
  const create = useCreateFirstAdmin()
  const [refused, setRefused] = useState<string>()
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    // A phone's keyboard adds a space after a word it suggests.
    const userId = String(form.get('username')).trim()
    onProblem(undefined)
    if (!new RegExp(USERNAME).test(userId)) return setRefused(USERNAME_RULE)
    setRefused(undefined)
    const setupCode = form.get('setupCode')
    const admin = {
      userId,
      password: String(form.get('password')),
      setupCode: setupCode === null ? undefined : String(setupCode)
    }
    // Awaited, because the callbacks of mutate are dropped when the sign-in page takes this one's place.
    void create
      .mutateAsync(admin)
      .catch((error: Error) => {
        onProblem(error.message || 'Couldn’t enable security')
        // Nobody signs in then, so this page is gone.
        if (client.getQueryData(queries.login.queryKey)?.authenticationRequired === false)
          toast.error('Security is disabled', { description: NO_SECURITY })
      })
      // Lets go of the password and the code.
      .finally(create.reset)
  }
  return (
    <Entry title="Create an admin account">
      <Card>
        <form onSubmit={submit} className="space-y-4 p-5">
          <Username pattern=".*\S.*" autoFocus />
          <EntryField label="Password" name="password" type="password" autoComplete="new-password" />
          {login?.securitySetupCodeRequired && (
            <EntryField
              label={SETUP_CODE.title}
              description={SETUP_CODE.description}
              name="setupCode"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
            />
          )}
          {(refused ?? problem) && (
            <p role="alert" className="text-destructive">
              {refused ?? problem}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={create.isPending}>
            {create.isPending && <Spinner className="text-current" />} Create an admin account
          </Button>
        </form>
      </Card>
      {children && <div className="mt-5 flex flex-col items-center gap-3">{children}</div>}
    </Entry>
  )
}

interface SignInFormProps {
  title: string
  username?: string
  /** What went wrong before they came to sign in. */
  problem?: string
  children?: ReactNode
}

function SignInForm({ title, username, problem, children }: SignInFormProps) {
  const { data: login } = useLogin()
  const signIn = useSignIn()
  const client = useQueryClient()
  // Another tab may have signed them in, as single sign-on does.
  useEffect(() => {
    if (!username) return
    const check = () => void client.invalidateQueries({ queryKey: queries.login.queryKey })
    // Coming back from another window is a focus alone, and from another tab on a phone it can be the page showing alone.
    const unsubscribe = focusManager.subscribe(check)
    addEventListener('focus', check)
    return () => {
      unsubscribe()
      removeEventListener('focus', check)
    }
  }, [client, username])
  const [rememberMe, setRememberMe] = useState(true)
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    signIn.mutate({ username: String(form.get('username')), password: String(form.get('password')), rememberMe })
  }
  return (
    <Entry title={title}>
      <Card>
        <form onSubmit={submit} className="space-y-4 p-5">
          <Username defaultValue={username} readOnly={!!username} autoFocus={!username} />
          <EntryField
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoFocus={!!username}
          />
          <div className="flex min-h-11 items-center justify-between gap-4">
            <label htmlFor="remember">Stay signed in</label>
            <Switch id="remember" checked={rememberMe} onCheckedChange={setRememberMe} />
          </div>
          {(signIn.isError || (signIn.isIdle && problem)) && (
            <p role="alert" className="text-destructive">
              {signIn.isError ? signIn.error.message || 'Couldn’t sign in.' : problem}
            </p>
          )}
          <Button type="submit" className="w-full" disabled={signIn.isPending}>
            {signIn.isPending && <Spinner className="text-current" />} Sign in
          </Button>
          {login?.oidcEnabled && login.oidcLoginUrl && (
            <ButtonLink
              variant="secondary"
              className="w-full"
              href={login.oidcLoginUrl}
              // Leaving this tab would lose the changes.
              target={username && '_blank'}
            >
              Sign in with {login.oidcProviderName ?? 'single sign-on'}
            </ButtonLink>
          )}
        </form>
      </Card>
      {children && <div className="mt-5 flex flex-col items-center gap-3">{children}</div>}
    </Entry>
  )
}
