import { useEffect, useLayoutEffect, useState, type FormEvent, type ReactNode } from 'react'
import { focusManager, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@base-ui/react/dialog'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/Card'
import { Spinner } from '@/components/Message'
import { queries, useLogin, useSignIn } from '@/server/queries'
import { Entry, EntryField, Username } from './Entry'
import { RequestAccount, type Asked } from './RequestAccount'

export function SignIn() {
  const { data: login } = useLogin()
  const [isAsking, setIsAsking] = useState(false)
  // Kept while they are back here, since an admin can still answer it.
  const [asked, setAsked] = useState<Asked>()
  if (isAsking) return <RequestAccount asked={asked} onAsked={setAsked} onLeave={() => setIsAsking(false)} />
  return (
    <SignInForm title="Sign in to Signal K">
      {login?.allowNewUserRegistration && (
        <Button variant="link" onClick={() => setIsAsking(true)}>
          Request an account
        </Button>
      )}
      {login?.readOnlyAccess && (
        <a className="font-medium text-primary" href="#/">
          Continue without signing in
        </a>
      )}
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

function SignInForm({ title, username, children }: { title: string; username?: string; children?: ReactNode }) {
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
          {signIn.isError && (
            <p role="alert" className="text-destructive">
              {signIn.error.message || 'Couldn’t sign in.'}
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
