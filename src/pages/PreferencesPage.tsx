import { useQuery } from '@tanstack/react-query'
import { useNavigate, useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { AppearanceSettings } from '@/app/AppearanceSettings'
import { Card } from '@/components/Card'
import { SelectRow } from '@/components/SelectRow'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { symbolOf, unitQueries, useChooseOwnUnits, useSetBoatUnits, useUnitChoice } from '@/data/unitPresets'
import { BackgroundSettings } from '@/home/BackgroundSettings'
import { queries } from '@/server/queries'

/** Stands for following the default in the list. Not a preset ID, which can't have a colon. */
const DEFAULT = ':default'

/** The categories that tell presets apart at a glance. */
const SAMPLE = ['speed', 'depth', 'temperature', 'pressure']

/**
 * How the UI looks to you: its colors, units and what is behind Home. Signed in, you pick your own units or keep the
 * default, and an admin can make theirs the default. With security off there's only the default. Admins manage the
 * presets themselves in Settings.
 */
export function PreferencesPage() {
  const { presets, boat, own, canChooseOwn, canSetBoat, isPending, who } = useUnitChoice()
  const isFromSettings = useSearchParams()[0].get('from') === 'settings'
  const navigate = useNavigate()
  const chooseOwn = useChooseOwnUnits()
  const setBoat = useSetBoatUnits()
  const isSaving = chooseOwn.isPending || setBoat.isPending
  const nameOf = (id?: string) => presets.find((p) => p.name === id)?.displayName ?? id
  const failed = (error: Error) => toast.error('Couldn’t change units', { description: error.message })
  const pick = (preset?: string) => {
    if (canChooseOwn) chooseOwn.mutate(preset, { onError: failed })
    else if (preset) setBoat.mutate(preset, { onError: failed })
  }
  return (
    <Page title="Preferences" back={isFromSettings ? '/settings' : undefined} isBusy={isPending}>
      <AppearanceSettings />
      <Section
        title="Units"
        description={
          canChooseOwn
            ? 'How values are shown to you.'
            : canSetBoat
              ? 'How values are shown on this boat.'
              : who
                ? 'Values are shown in the default units. Your account can’t change settings.'
                : 'Sign in to choose your own units.'
        }
      >
        <Card>
          <SelectRow
            title="Preferred units"
            value={canChooseOwn ? (own ?? DEFAULT) : (boat ?? '')}
            disabled={isPending || isSaving || (!canChooseOwn && !canSetBoat)}
            options={[
              ...(canChooseOwn ? [{ value: DEFAULT, label: 'Default', line: boat && nameOf(boat) }] : []),
              ...presets.map((preset) => ({
                value: preset.name,
                label: preset.displayName ?? preset.name,
                line: <Sample preset={preset.name} />
              }))
            ]}
            onChange={(value) => pick(value === DEFAULT ? undefined : value)}
            action={
              canSetBoat ? { label: 'Manage units…', onSelect: () => void navigate('/settings/units') } : undefined
            }
          />
        </Card>
      </Section>
      {canChooseOwn && canSetBoat && own && own !== boat && (
        <Section>
          <Card>
            {/* Its own layout rather than a Row, so the text wraps instead of being cut short on a phone. */}
            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-base leading-snug font-medium">Make {nameOf(own)} the default</p>
                <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
                  Replaces {nameOf(boat)} for anyone who hasn’t chosen their own units.
                </p>
              </div>
              <Button
                variant="secondary"
                className="self-start sm:self-auto"
                disabled={isSaving}
                onClick={() =>
                  setBoat.mutate(own, {
                    onSuccess: () => toast.success(`${nameOf(own)} is the default`),
                    onError: failed
                  })
                }
              >
                Make default
              </Button>
            </div>
          </Card>
        </Section>
      )}
      <BackgroundSettings />
    </Page>
  )
}

/** A preset's units for the sample categories, such as "kn · m · °C · mbar". */
export function Sample({ preset }: { preset: string }) {
  const categories = useQuery(unitQueries.preset(preset)).data?.categories
  const definitions = useQuery(queries.unitDefinitions).data
  if (!categories) return null
  return SAMPLE.map((category) => symbolOf(categories[category], definitions))
    .filter(Boolean)
    .join(' · ')
}
