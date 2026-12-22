import type { ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import { symbolOf, unitQueries, useChooseOwnUnits, useSetBoatUnits, useUnitChoice } from '@/data/unitPresets'
import { queries } from '@/server/queries'

/** The categories that tell presets apart at a glance. */
const SAMPLE = ['speed', 'depth', 'temperature', 'pressure']

/**
 * How values are shown to you. Signed in, you pick your own units or keep the boat's, and an admin can make theirs the
 * boat's. With security off there's only the boat's.
 */
export function PreferencesPage() {
  const { presets, boat, own, canChooseOwn, canSetBoat, isPending, who } = useUnitChoice()
  const isFromSettings = useSearchParams()[0].get('from') === 'settings'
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
      <Section
        title="Units"
        description={
          canChooseOwn
            ? 'How values are shown to you.'
            : canSetBoat
              ? 'How values are shown on this boat.'
              : who
                ? 'Values are shown in the boat’s units. Your account can’t change settings.'
                : 'Sign in to choose your own units.'
        }
      >
        <Card role="radiogroup" aria-label="Units">
          {canChooseOwn && (
            <Option
              title="Same as the boat"
              line={boat && nameOf(boat)}
              isChosen={!own}
              isDisabled={isSaving}
              onChoose={() => pick(undefined)}
            />
          )}
          {presets.map((preset) => (
            <Option
              key={preset.name}
              title={preset.displayName ?? preset.name}
              line={<Sample preset={preset.name} />}
              isChosen={canChooseOwn ? own === preset.name : boat === preset.name}
              isDisabled={isSaving || (!canChooseOwn && !canSetBoat)}
              onChoose={() => pick(preset.name)}
            />
          ))}
        </Card>
      </Section>
      {canChooseOwn && canSetBoat && own && own !== boat && (
        <Section>
          <Card>
            {/* Its own layout rather than a Row, so the text wraps instead of being cut short on a phone. */}
            <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-base leading-snug font-medium">Use {nameOf(own)} for everyone</p>
                <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
                  Anyone who hasn’t chosen their own sees {nameOf(boat)}.
                </p>
              </div>
              <Button
                variant="secondary"
                className="self-start sm:self-auto"
                disabled={isSaving}
                onClick={() =>
                  setBoat.mutate(own, {
                    onSuccess: () => toast.success(`Everyone sees ${nameOf(own)}`),
                    onError: failed
                  })
                }
              >
                Use for everyone
              </Button>
            </div>
          </Card>
        </Section>
      )}
    </Page>
  )
}

/** A preset's units for the sample categories, such as "kn · m · °C · mbar". */
function Sample({ preset }: { preset: string }) {
  const categories = useQuery(unitQueries.preset(preset)).data?.categories
  const definitions = useQuery(queries.unitDefinitions).data
  if (!categories) return null
  return SAMPLE.map((category) => symbolOf(categories[category], definitions))
    .filter(Boolean)
    .join(' · ')
}

interface OptionProps {
  title: string
  line?: ReactNode
  isChosen: boolean
  isDisabled?: boolean
  onChoose: () => void
}

function Option({ title, line, isChosen, isDisabled, onChoose }: OptionProps) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={isChosen}
      disabled={isDisabled}
      onClick={onChoose}
      className="relative flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left outline-none not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
    >
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base leading-snug font-medium">{title}</span>
        {line && <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">{line}</span>}
      </span>
      {isChosen && <Check className="size-5 flex-none text-primary" />}
    </button>
  )
}
