import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { ButtonLink } from '@/components/ButtonLink'
import { Card, Row } from '@/components/Card'
import { Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { SearchField } from '@/components/SearchField'
import { useCanChooseHistory } from '@/addons/useHistoryProviders'
import { queries, useLogin } from '@/server/queries'
import { createSettingsSearch, settingsGroups } from '@/settings/pages'
import { ServerVersion } from '@/settings/ServerVersion'

export function SettingsPage() {
  const canChooseHistory = useCanChooseHistory()
  const isSecure = !!useLogin().data?.authenticationRequired
  const waiting = useQuery({ ...queries.accessRequests, enabled: isSecure }).data?.length ?? 0
  const security = useQuery({ ...queries.security, enabled: isSecure })
  const server = useQuery(queries.serverSettings)
  const groups = useMemo(
    () => settingsGroups({ isSecure, waiting, canChooseHistory, security: security.data, server: server.data }),
    [isSecure, waiting, canChooseHistory, security.data, server.data]
  )
  const search = useMemo(() => createSettingsSearch(groups), [groups])
  // Kept in the address so that Back from a result returns to the same list.
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const navigate = useNavigate()
  const isSearching = /[\p{L}\p{N}]/u.test(query)
  const found = isSearching ? search(query) : []
  // Without these, a setting that exists can't be found yet.
  const missing = [server, ...(isSecure ? [security] : [])].filter((q) => q.data === undefined)
  const failed = missing.filter((q) => q.error)
  return (
    <Page title="Settings">
      <SearchField
        label="Search settings"
        value={query}
        onChange={(q) => setParams(q ? { q } : {}, { replace: true })}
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
        groups.map(({ title, hasVersion, pages }) => (
          <Section key={title ?? ''} title={title}>
            <Card>
              {hasVersion && <ServerVersion />}
              {pages.map(({ to, title, line }) => (
                <Row key={to} to={to} title={title} line={line} />
              ))}
            </Card>
          </Section>
        ))
      ) : found.length ? (
        <Card className="mt-6">
          {found.map(({ to, title, line }) => (
            <Row key={to} to={to} title={title} line={line} />
          ))}
        </Card>
      ) : failed.length ? null : missing.length ? (
        <Loading />
      ) : (
        <Message
          title={`No settings match “${query.trim()}”`}
          action={
            <ButtonLink variant="secondary" to={`/addons?q=${encodeURIComponent(query)}`}>
              Search add-ons
            </ButtonLink>
          }
        >
          Looking for an add-on? Its settings are on its own page.
        </Message>
      )}
    </Page>
  )
}
