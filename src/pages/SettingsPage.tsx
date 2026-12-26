import { Sailboat } from 'lucide-react'
import { Card, Row } from '@/components/Card'
import { Page } from '@/components/Page'
import { useIsAdmin } from '@/server/queries'
import { SettingsSearch } from '@/settings/SettingsSearch'
import { BOAT_ADDRESS, PREFERENCES } from '@/settings/pages'
import { useServerName, useWho } from '@/settings/who'

/** The first page of Settings, for everyone: the boat, then what belongs to this person and this device. */
export function SettingsPage() {
  const isAdmin = useIsAdmin()
  const name = useServerName()
  const who = useWho()
  const rows = (
    <div className="mt-6 space-y-5">
      <Card>
        <Row
          to={BOAT_ADDRESS}
          title={name}
          line={<Whole>{who}</Whole>}
          media={
            <span className="grid size-10 flex-none place-items-center text-muted-foreground">
              <Sailboat className="size-6" />
            </span>
          }
        />
      </Card>
      <Card>
        <Row to={PREFERENCES.to} title={PREFERENCES.title} line={<Whole>{PREFERENCES.line!}</Whole>} />
      </Card>
      <Card>
        <Row href="/documentation/" newTab title="Help" />
        {isAdmin && <Row href="/admin/" title="Standard admin UI" />}
      </Card>
    </div>
  )
  return <Page title="Settings">{isAdmin ? <SettingsSearch>{() => rows}</SettingsSearch> : rows}</Page>
}

/** A row's line that wraps where it is too long for a phone. */
const Whole = ({ children }: { children: string }) => <span className="whitespace-normal">{children}</span>
