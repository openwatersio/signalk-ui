import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { focusManager, useQueryClient } from '@tanstack/react-query'
import { Dialog } from '@base-ui/react/dialog'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/Card'
import { SoundBar } from '@/notifications/SoundBar'
import { Logo } from './Logo'
import { Spinner } from '@/components/Message'
import { queries, useLogin, useSignIn } from '@/server/queries'

export function SignIn() {
  const { data: login } = useLogin()
  return (
    <SignInForm title="Sign in to Signal K">
      {login?.readOnlyAccess && (
        <a className="text-primary" href="#/">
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
  return (
    <Dialog.Root open>
      <Dialog.Portal>
        <Dialog.Popup aria-label={title} className="fixed inset-0 z-50 flex flex-col bg-background outline-none">
          {/* The boat's alarms go on sounding, and this covers the bar that quiets them. */}
          <div className="flex-none has-[button]:pt-[env(safe-area-inset-top)] has-[p]:pt-[env(safe-area-inset-top)]">
            <SoundBar isAlone />
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto">
            <SignInForm title={title} username={username}>
              <Button variant="link" onClick={onLeave}>
                Leave without saving
              </Button>
            </SignInForm>
          </div>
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
    <main className="grid min-h-full place-items-center px-4 pt-[calc(2rem+env(safe-area-inset-top))] pb-8">
      <div className="w-full max-w-sm">
        <Logo className="mx-auto h-16" />
        <h1 className="mt-4 mb-6 text-center text-[26px] font-bold tracking-tight">{title}</h1>
        <Card>
          <form onSubmit={submit} className="space-y-4 p-5">
            <label className="block space-y-1.5">
              <span className="font-medium">Username</span>
              <Input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                defaultValue={username}
                readOnly={!!username}
                autoFocus={!username}
                required
              />
            </label>
            <label className="block space-y-1.5">
              <span className="font-medium">Password</span>
              <Input name="password" type="password" autoComplete="current-password" autoFocus={!!username} required />
            </label>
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
        {children && <div className="mt-5 text-center">{children}</div>}
      </div>
    </main>
  )
}
