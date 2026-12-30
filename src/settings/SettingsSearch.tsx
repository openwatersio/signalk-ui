import { useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { useIsInstalling, useRestart } from '@/app/Restart'
import { ButtonLink } from '@/components/ButtonLink'
import { usePhotos } from '@/home/backgrounds'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/SearchField'
import { useCanChooseHistory } from '@/plugins/useHistoryProviders'
import { queries, useLogin } from '@/server/queries'
import { isSearch } from './find'
import { createSettingsSearch, RESTART, settingsGroups, type SettingsGroup } from './pages'

/** Finds the boat's settings, for admins. Its children show until someone searches. */
export function SettingsSearch({ children }: { children: (groups: SettingsGroup[]) => ReactNode }) {
  const canChooseHistory = useCanChooseHistory()
  const hasPhotos = !!usePhotos()?.length
  const isSecure = !!useLogin().data?.authenticationRequired
  const security = useQuery({ ...queries.security, enabled: isSecure })
  const server = useQuery(queries.serverSettings)
  const groups = useMemo(
    () => settingsGroups({ isSecure, canChooseHistory, hasPhotos, security: security.data, server: server.data }),
    [isSecure, canChooseHistory, hasPhotos, security.data, server.data]
  )
  const search = useMemo(() => createSettingsSearch(groups), [groups])
  // Kept in the address so that Back from a result returns to the same list.
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const navigate = useNavigate()
  const { ask } = useRestart()
  const isInstalling = useIsInstalling()
  const isSearching = isSearch(query)
  const found = isSearching ? search(query) : []
  const open = (to: string) => {
    if (to !== RESTART) void navigate(to)
    else if (!isInstalling) ask()
  }
  // Without these, a setting that exists can't be found yet.
  const missing = [server, ...(isSecure ? [security] : [])].filter((q) => q.data === undefined)
  const failed = missing.filter((q) => q.error)
  return (
    <>
      <SearchField
        label="Search settings"
        value={query}
        onChange={(q) => setParams(q ? { q } : {}, { replace: true })}
        onEnter={found[0] && (() => open(found[0]!.to))}
      />
      {isSearching && failed.length > 0 && (
        <Card className="mt-6">
          <Row
            title="Couldn’t search every setting"
            line={failed[0]!.error?.message}
            end={
              <Button
                size="sm"
                variant="secondary"
                disabled={failed.some((q) => q.isFetching)}
                onClick={() => failed.forEach((q) => void q.refetch())}
              >
                Try again
              </Button>
            }
          />
        </Card>
      )}
      {!isSearching ? (
        children(groups)
      ) : found.length ? (
        <Card className="mt-6">
          {found.map(({ to, title, line }) =>
            to === RESTART ? (
              <Row
                key={to}
                title={title}
                end={
                  <Button size="sm" variant="secondary" disabled={isInstalling} onClick={ask}>
                    Restart
                  </Button>
                }
              />
            ) : (
              <Row key={to} to={to} title={title} line={line} />
            )
          )}
        </Card>
      ) : failed.length ? null : missing.length ? (
        <Loading />
      ) : (
        <Message
          title={`No settings match “${query.trim()}”`}
          action={
            <ButtonLink variant="secondary" to={`/plugins?q=${encodeURIComponent(query)}`}>
              Search plugins
            </ButtonLink>
          }
        >
          Looking for a plugin? Its settings are on its own page.
        </Message>
      )}
    </>
  )
}
