import { useMemo, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
import { usePhotos } from '@/home/backgrounds'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/SearchField'
import { useCanChooseHistory } from '@/plugins/useHistoryProviders'
import { usePlugins } from '@/plugins/usePlugins'
import { queries, useLogin } from '@/server/queries'
import { isSearch } from './find'
import { createSettingsSearch, settingsGroups, type SettingsGroup } from './pages'

const NOTHING = (): ReturnType<ReturnType<typeof createSettingsSearch>> => []

/** Reads every schema once for each list of groups, and not at all without one. */
const useSearch = (groups?: SettingsGroup[]) =>
  useMemo(() => (groups ? createSettingsSearch(groups) : NOTHING), [groups])

/** Finds the boat's settings, for admins. Its children show until someone searches. */
export function SettingsSearch({ children }: { children: (groups: SettingsGroup[]) => ReactNode }) {
  const canChooseHistory = useCanChooseHistory()
  const hasPhotos = !!usePhotos()?.length
  const isSecure = !!useLogin().data?.authenticationRequired
  const security = useQuery({ ...queries.security, enabled: isSecure })
  const server = useQuery(queries.serverSettings)
  // A plugin can make its settings with a function, which may be slow. So the search goes by what the server last said
  // about its plugins, and doesn't ask by itself unless it has said nothing yet. The server says when they change.
  const plugins = useQuery({ ...queries.plugins, staleTime: Infinity })
  const { installed } = usePlugins({ kept: true })
  // Signal K has no plugins to list while they are disabled as a server feature.
  const hasPlugins = server.data?.interfaces?.plugins !== false
  const groups = useMemo(
    () =>
      settingsGroups({
        isSecure,
        canChooseHistory,
        hasPhotos,
        security: security.data,
        server: server.data,
        // What was listed before plugins were disabled is still kept.
        plugins: hasPlugins ? installed : []
      }),
    [isSecure, canChooseHistory, hasPhotos, security.data, server.data, hasPlugins, installed]
  )
  // Kept in the address so that Back from a result returns to the same list.
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const navigate = useNavigate()
  const isSearching = isSearch(query)
  // Only while someone searches. A plugin's status changes often, and each change would read every schema again.
  const search = useSearch(isSearching ? groups : undefined)
  const found = search(query)
  // Without these, a setting that exists can't be found yet.
  const missing = [server, ...(hasPlugins ? [plugins] : []), ...(isSecure ? [security] : [])].filter(
    (q) => q.data === undefined
  )
  const failed = missing.filter((q) => q.error)
  return (
    <>
      <SearchField
        label="Search settings"
        value={query}
        // Drawn at once, so that Enter right after typing opens what was typed.
        onChange={(q) => setParams(q ? { q } : {}, { replace: true, flushSync: true })}
        onEnter={found[0] && (() => void navigate(found[0]!.to))}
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
          {found.map(({ to, title, line }, index) => (
            // Two of a plugin's settings can share an address, when one's name is another's path.
            <Row key={`${index} ${to}`} to={to} title={title} line={line} />
          ))}
        </Card>
      ) : failed.length ? null : missing.length ? (
        <Loading />
      ) : (
        <Message
          title={`No settings match “${query.trim()}”`}
          action={
            <ButtonLink variant="secondary" to={`/plugins/add?q=${encodeURIComponent(query)}`}>
              Search all plugins
            </ButtonLink>
          }
        />
      )}
    </>
  )
}
