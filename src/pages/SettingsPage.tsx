import type { ReactNode } from 'react'
import { Sailboat } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { cn } from 'cn'
import { AppearanceSettings } from '@/app/AppearanceSettings'
import { Card, Row } from '@/components/Card'
import { Page } from '@/components/Page'
import { UnitSettings } from '@/data/UnitSettings'
import { BackgroundSettings } from '@/home/BackgroundSettings'
import { SoundSettings } from '@/notifications/SoundSettings'
import { useIsAdmin } from '@/server/queries'
import { SettingsSearch } from '@/settings/SettingsSearch'
import { BOAT_ADDRESS, OWN } from '@/settings/pages'
import { useSought } from '@/settings/useSought'
import { useServerName, useWho } from '@/settings/who'

/** The first page of Settings, for everyone: the boat, then what belongs to this person and this device. */
export function SettingsPage() {
  const isAdmin = useIsAdmin()
  const name = useServerName()
  const who = useWho()
  const settings = (
    <>
      <Card className="mt-6">
        <Row
          to={BOAT_ADDRESS}
          title={name}
          // It wraps where it is too long for a phone.
          line={<span className="whitespace-normal">{who}</span>}
          media={
            <span className="grid size-10 flex-none place-items-center text-muted-foreground">
              <Sailboat className="size-6" />
            </span>
          }
        />
      </Card>
      <Sought id={OWN.colors}>
        <AppearanceSettings />
      </Sought>
      <Sought id={OWN.units}>
        <UnitSettings />
      </Sought>
      <Sought id={OWN.sound}>
        <SoundSettings />
      </Sought>
      <Sought id={OWN.background}>
        <BackgroundSettings />
      </Sought>
    </>
  )
  return <Page title="Settings">{isAdmin ? <SettingsSearch>{() => settings}</SettingsSearch> : settings}</Page>
}

/** A part of the page that a search result can lead to. */
function Sought({ id, children }: { id: string; children: ReactNode }) {
  const { className, ...sought } = useSought(id, useSearchParams()[0].get('setting') === id, 'start')
  return (
    <div {...sought} className={cn('rounded-xl', className)}>
      {children}
    </div>
  )
}
