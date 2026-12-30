import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Navigate } from 'react-router'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { Loaded } from '@/components/Message'
import { Page, Section } from '@/components/Page'
import { SelectRow } from '@/components/SelectRow'
import { backgroundOptions } from '@/home/BackgroundSettings'
import { usePhotos } from '@/home/backgrounds'
import type { Background } from '@/home/layout'
import { Photos } from '@/home/Photos'
import { useLayout } from '@/home/useLayout'
import { queries } from '@/server/queries'
import { BOAT_ADDRESS } from '@/settings/pages'

/** The boat's default for what is behind Home, for admins. Everyone chooses their own on the first page of Settings. */
export function BackgroundPage() {
  const photos = usePhotos() ?? []
  const { background, saveBackgroundForBoat } = useLayout()
  const [isSaving, setIsSaving] = useState(false)
  // Without security there is no default, and the only choice is on the first page.
  const saved = useQuery({ ...queries.appData('global'), enabled: !!saveBackgroundForBoat })
  if (!saveBackgroundForBoat) return <Navigate to="/settings" replace />
  const boat = background.boat ?? { kind: 'auto' as const }
  const save = async (next: Background) => {
    setIsSaving(true)
    try {
      await saveBackgroundForBoat(next)
    } catch (error) {
      toast.error('Couldn’t change the default', { description: (error as Error).message })
    } finally {
      setIsSaving(false)
    }
  }
  return (
    <Page title="Home background" back={BOAT_ADDRESS}>
      <Loaded query={saved} what="the default">
        {() => (
          <>
            <Section>
              <Card>
                <SelectRow
                  title="Default"
                  value={boat.kind}
                  disabled={isSaving}
                  options={backgroundOptions(boat, photos)}
                  onChange={(kind) => void save({ kind: kind as 'auto' | 'none' })}
                />
              </Card>
            </Section>
            {photos.length > 0 && (
              <Section title="Photos">
                <Photos
                  chosen={boat.kind === 'photo' ? boat.id : undefined}
                  isDisabled={isSaving}
                  onChoose={(id) => void save({ kind: 'photo', id })}
                />
              </Section>
            )}
          </>
        )}
      </Loaded>
    </Page>
  )
}
