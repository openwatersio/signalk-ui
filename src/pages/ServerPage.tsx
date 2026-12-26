import { useSearchParams } from 'react-router'
import { cn } from 'cn'
import { useCanRestart, useIsInstalling, useRestart } from '@/app/Restart'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import { SettingsSearch } from '@/settings/SettingsSearch'
import { ServerVersion } from '@/settings/ServerVersion'
import { BOAT_ADDRESS, RESTART } from '@/settings/pages'
import { useSought } from '@/settings/useSought'
import { useServerName, useWho } from '@/settings/who'

/** The boat's page: who is signed in, for everyone, and the boat's settings, for admins. */
export function ServerPage() {
  const isAdmin = useIsAdmin()
  const name = useServerName()
  return (
    // Without a name of its own while the boat's isn't known, so the tab isn't blank.
    <Page title={name} name={name.trim()} back="/settings">
      {!isAdmin ? (
        <Who />
      ) : (
        <SettingsSearch>
          {(groups) => (
            <>
              <Who />
              {groups.map(({ title, hasVersion, pages }) => (
                <Section key={title ?? ''} title={title}>
                  <Card>
                    {hasVersion && (
                      <>
                        <ServerVersion />
                        <Restart />
                      </>
                    )}
                    {pages.map(({ to, title, line }) => (
                      <Row key={to} to={to} title={title} line={line} />
                    ))}
                  </Card>
                </Section>
              ))}
            </>
          )}
        </SettingsSearch>
      )}
    </Page>
  )
}

function Who() {
  const { data: login } = useLogin()
  const signOut = useSignOut()
  const who = useWho()
  return (
    <Card className="mt-6">
      <Row
        title={who}
        end={
          login?.status === 'loggedIn' ? (
            <Button size="sm" variant="secondary" disabled={signOut.isPending} onClick={() => signOut.mutate()}>
              Sign out
            </Button>
          ) : (
            login?.authenticationRequired && (
              // Signing in leads back here, so Back skips the sign-in page.
              <ButtonLink size="sm" to="/sign-in" replace state={{ from: BOAT_ADDRESS }}>
                Sign in
              </ButtonLink>
            )
          )
        }
      />
    </Card>
  )
}

function Restart() {
  const { ask } = useRestart()
  const canRestart = useCanRestart()
  const isInstalling = useIsInstalling()
  const { className, ...sought } = useSought(RESTART, useSearchParams()[0].get('setting') === RESTART)
  if (!canRestart) return null
  return (
    <div
      {...sought}
      className={cn(
        'relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:bg-border',
        className
      )}
    >
      <Row
        title="Restart Signal K"
        end={
          <Button size="sm" variant="secondary" disabled={isInstalling} onClick={ask}>
            Restart
          </Button>
        }
      />
    </div>
  )
}
