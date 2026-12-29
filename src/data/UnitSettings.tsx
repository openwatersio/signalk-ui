import { useQuery } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { SelectRow } from '@/components/SelectRow'
import { Section } from '@/components/Page'
import { symbolOf, unitQueries, useChooseOwnUnits, useSetBoatUnits, useUnitChoice } from './unitPresets'
import { queries } from '@/server/queries'

/** Stands for following the default in the list. Not a preset ID, which can't have a colon. */
const DEFAULT = ':default'

/** The categories that tell presets apart at a glance. */
const SAMPLE = ['speed', 'depth', 'temperature', 'pressure']

/**
 * Chooses the units you see values in, on the first page of Settings. Signed in, you pick your own or keep the default. With
 * security off there's only the default. Admins choose the default and manage the presets on the boat's Units page.
 */
export function UnitSettings() {
  const { presets, boat, own, isOwnKnown, canChooseOwn, canSetBoat, isPending, who } = useUnitChoice()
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
    <Section title="Preferences">
      <Card>
        <SelectRow
          title="Preferred units"
          line={
            !canChooseOwn && (
              // It wraps where it is too long for a phone.
              <span className="whitespace-normal">
                {canSetBoat
                  ? 'How values are shown on this boat.'
                  : who
                    ? 'Your account can’t change settings.'
                    : 'Sign in to choose your own units.'}
              </span>
            )
          }
          value={own ?? (!isOwnKnown ? '' : canChooseOwn ? DEFAULT : (boat ?? ''))}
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
          action={canSetBoat ? { label: 'Manage units…', onSelect: () => void navigate('/settings/units') } : undefined}
        />
      </Card>
    </Section>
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
