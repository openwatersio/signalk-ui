import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Upload } from 'lucide-react'
import { useSearchParams } from 'react-router'
import { toast } from 'sonner'
import { AppearanceSettings } from '@/app/AppearanceSettings'
import { Card } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Option } from '@/components/Option'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import {
  importTarget,
  readPresetFile,
  symbolOf,
  unitQueries,
  useChooseOwnUnits,
  useSavePreset,
  useSetBoatUnits,
  useUnitChoice,
  warnAfter,
  type Preset
} from '@/data/unitPresets'
import { BackgroundSettings } from '@/home/BackgroundSettings'
import { queries } from '@/server/queries'

/** The categories that tell presets apart at a glance. */
const SAMPLE = ['speed', 'depth', 'temperature', 'pressure']

/**
 * How the UI looks to you: its colors, units and what is behind Home. Signed in, you pick your own units or keep the
 * boat's, and an admin can make theirs the boat's. With security off there's only the boat's.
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
      <AppearanceSettings />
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
              to={boat && `/preferences/units/${boat}`}
              toLabel="Units the boat uses"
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
              to={`/preferences/units/${preset.name}`}
              toLabel={`Units in ${preset.displayName ?? preset.name}`}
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
      {canSetBoat && <Import />}
      <BackgroundSettings />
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

/** Adds a preset from a file, such as one exported from another boat. One with a custom preset's name can replace it. */
function Import() {
  const input = useRef<HTMLInputElement>(null)
  const listQuery = useQuery(unitQueries.presets)
  const save = useSavePreset()
  const [replacing, setReplacing] = useState<{ id: string; preset: Preset }>()
  const store = (id: string, preset: Preset) =>
    save.mutate(
      { id, preset },
      {
        onSuccess: (warning) => {
          toast.success(`Imported ${preset.name ?? id}`)
          warnAfter(warning)
        },
        onError: (error) => toast.error('Couldn’t import it', { description: error.message })
      }
    )
  return (
    <Section>
      <Card>
        <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-base leading-snug font-medium">Import a preset</p>
            <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
              From a file exported here or on another boat.
            </p>
          </div>
          <input
            ref={input}
            type="file"
            accept=".json,application/json"
            className="hidden"
            aria-label="Preset file"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              event.target.value = ''
              if (!file || !listQuery.data) return
              try {
                const target = importTarget(file.name, await readPresetFile(file), listQuery.data)
                if (target.replaces) setReplacing(target)
                else store(target.id, target.preset)
              } catch (error) {
                toast.error('Couldn’t import it', { description: (error as Error).message })
              }
            }}
          />
          <Button
            variant="secondary"
            className="self-start sm:self-auto"
            // Without the list, a file could replace a preset without asking, or hide a built-in one.
            disabled={save.isPending || !listQuery.isSuccess}
            onClick={() => input.current?.click()}
          >
            <Upload /> Choose file
          </Button>
        </div>
      </Card>
      <Confirm
        open={!!replacing}
        title={`Replace ${listQuery.data?.custom?.find((p) => p.name === replacing?.id)?.displayName ?? replacing?.id}?`}
        action="Replace"
        onConfirm={() => replacing && store(replacing.id, replacing.preset)}
        onClose={() => setReplacing(undefined)}
      >
        A preset with this name is already here. Anyone who uses it will see the units from the file.
      </Confirm>
    </Section>
  )
}
