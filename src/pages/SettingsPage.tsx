import { Card, Row } from '@/components/Card'
import { Page, Section } from '@/components/Page'

/** Sections not built here yet open the standard admin UI's page. See docs/structure.md. */
const STOCK = '/admin/#'

export function SettingsPage() {
  return (
    <Page title="Settings">
      <Card>
        <Row to="/settings/boat" title="Boat" line="Name, MMSI, size and type" />
      </Card>
      <Section
        title="In the standard admin UI"
        description="These open the standard admin UI until they're built here."
      >
        <Card>
          <Row href={`${STOCK}/serverConfiguration/connections/-`} title="Connections" />
          <Row href={`${STOCK}/data/priorities`} title="Data priority" />
          <Row href={`${STOCK}/security/users`} title="Users" />
          <Row href={`${STOCK}/security/devices`} title="Devices" />
          <Row href={`${STOCK}/security/access/requests`} title="Access requests" />
          <Row href={`${STOCK}/security/settings`} title="Security" />
          <Row href={`${STOCK}/serverConfiguration/settings`} title="Server" />
          <Row href={`${STOCK}/serverConfiguration/log`} title="Server log" />
          <Row href={`${STOCK}/serverConfiguration/backuprestore`} title="Backups" />
          <Row href={`${STOCK}/serverConfiguration/update`} title="Server update" />
        </Card>
      </Section>
    </Page>
  )
}
