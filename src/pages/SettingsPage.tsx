import { useQuery } from '@tanstack/react-query'
import { Card, Row } from '@/components/Card'
import { Page, Section } from '@/components/Page'
import { useCanChooseHistory } from '@/extensions/useHistoryProviders'
import { queries, useLogin } from '@/server/queries'

export function SettingsPage() {
  const canChooseHistory = useCanChooseHistory()
  const isSecure = !!useLogin().data?.authenticationRequired
  const waiting = useQuery({ ...queries.accessRequests, enabled: isSecure }).data?.length ?? 0
  return (
    <Page title="Settings">
      <Card>
        <Row to="/settings/boat" title="Boat" line="Name, MMSI, size and type" />
        <Row to="/settings/antennas" title="GPS antennas" line="Where each antenna is on the boat" />
      </Card>
      <Section title="People and devices">
        <Card>
          {isSecure ? (
            <>
              <Row to="/settings/users" title="Users" line="Who can sign in, and what they can do" />
              <Row to="/settings/devices" title="Devices" line="Displays and apps that have been let in" />
              <Row
                to="/settings/access-requests"
                title="Access requests"
                line={waiting ? `${waiting} waiting` : 'Nobody is waiting'}
              />
              <Row to="/settings/security" title="Security" line="Signing in, and what others can see" />
            </>
          ) : (
            <Row
              to="/settings/security"
              title="Security is off"
              line="Anyone on the boat’s network can change anything"
            />
          )}
        </Card>
      </Section>
      <Section title="Data">
        <Card>
          <Row
            to="/settings/connections"
            title="Connections"
            line="How instruments reach Signal K, and how they’re doing"
          />
          <Row
            to="/settings/priority"
            title="Source priority"
            line="Which device to use when several report the same"
          />
          <Row to="/settings/timeouts" title="Data timeouts" line="When a value that stops arriving is cleared" />
          {canChooseHistory && (
            <Row to="/settings/history" title="History" line="Which extension answers questions about the past" />
          )}
        </Card>
      </Section>
      <Section title="Signal K">
        <Card>
          <Row to="/settings/server" title="Server" line="Version, options, logs and backups" />
        </Card>
      </Section>
    </Page>
  )
}
