import { useCanRestart, useIsInstalling, useRestart } from '@/app/Restart'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { PluginIcon } from '@/plugins/PluginIcon'
import { onOff, statusLine, withProblem } from '@/plugins/PluginList'
import { useIsAdmin, useLogin, useSignOut } from '@/server/queries'
import { SettingsSearch } from '@/settings/SettingsSearch'
import { ServerVersion } from '@/settings/ServerVersion'
import { BOAT_ADDRESS, RESTART } from '@/settings/pages'
import { SoughtRow } from '@/settings/SoughtRow'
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
                    {hasVersion && <ServerVersion />}
                    {pages.map(({ to, title, line, plugin }) =>
                      plugin ? (
                        <Row
                          key={to}
                          to={to}
                          media={<PluginIcon plugin={plugin} />}
                          title={title}
                          line={statusLine(plugin)}
                          end={withProblem(plugin, onOff(plugin))}
                        />
                      ) : (
                        <Row key={to} to={to} title={title} line={line} />
                      )
                    )}
                  </Card>
                </Section>
              ))}
              <Restart />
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

/** The last thing on the page, under however many plugins there are. */
function Restart() {
  const { ask } = useRestart()
  const canRestart = useCanRestart()
  const isInstalling = useIsInstalling()
  if (!canRestart) return null
  return (
    <Card className="mt-6">
      <SoughtRow id={RESTART}>
        <Row
          title="Restart Signal K"
          end={
            <Button size="sm" variant="secondary" disabled={isInstalling} onClick={ask}>
              Restart
            </Button>
          }
        />
      </SoughtRow>
    </Card>
  )
}
