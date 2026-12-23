import { useState, type FormEvent } from 'react'
import { ButtonLink } from '@/components/ButtonLink'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Card } from '@/components/Card'
import { Logo } from './Logo'
import { Spinner } from '@/components/Message'
import { useLogin, useSignIn } from '@/server/queries'

export function SignIn() {
  const { data: login } = useLogin()
  const signIn = useSignIn()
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
        <h1 className="mt-4 mb-6 text-center text-[26px] font-bold tracking-tight">Sign in to Signal K</h1>
        <Card>
          <form onSubmit={submit} className="space-y-4 p-5">
            <label className="block space-y-1.5">
              <span className="font-medium">Username</span>
              <Input
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                autoCorrect="off"
                autoFocus
                required
              />
            </label>
            <label className="block space-y-1.5">
              <span className="font-medium">Password</span>
              <Input name="password" type="password" autoComplete="current-password" required />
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
              <ButtonLink variant="secondary" className="w-full" href={login.oidcLoginUrl}>
                Sign in with {login.oidcProviderName ?? 'single sign-on'}
              </ButtonLink>
            )}
          </form>
        </Card>
        {login?.readOnlyAccess && (
          <p className="mt-5 text-center">
            <a className="text-primary" href="#/">
              Continue without signing in
            </a>
          </p>
        )}
      </div>
    </main>
  )
}
