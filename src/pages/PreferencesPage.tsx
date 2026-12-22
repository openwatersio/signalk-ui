import { useRef, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronRight, Upload } from 'lucide-react'
import { Link } from 'react-router'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Page, Section } from '@/components/Page'
import { Button } from '@/components/ui/button'
import {
  presetId,
  readPresetFile,
  symbolOf,
  unitQueries,
  useChooseOwnUnits,
  useSavePreset,
  useSetBoatUnits,
  useUnitChoice,
  type Preset
} from '@/data/unitPresets'
import { queries } from '@/server/queries'

/** The categories that tell presets apart at a glance. */
const SAMPLE = ['speed', 'depth', 'temperature', 'pressure']

/**
 * How values are shown to you. Signed in, you pick your own units or keep the boat's, and an admin can make theirs the
 * boat's. With security off there's only the boat's.
 */
export function PreferencesPage() {
  const { presets, boat, own, canChooseOwn, canSetBoat, isPending, who } = useUnitChoice()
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
    <Page title="Preferences" isBusy={isPending}>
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

/**
 * Adds a preset from a file, such as one exported from another boat. One with the name of a custom preset can replace
 * it. One with a built-in preset's name gets a name of its own, since the server would hide the built-in one behind it.
 */
function Import() {
  const input = useRef<HTMLInputElement>(null)
  const list = useQuery(unitQueries.presets).data
  const save = useSavePreset()
  const [replacing, setReplacing] = useState<{ id: string; preset: Preset }>()
  const store = (id: string, preset: Preset) =>
    save.mutate(
      { id, preset },
      {
        onSuccess: () => toast.success(`Imported ${preset.name ?? id}`),
        onError: (error) => toast.error('Couldn’t import it', { description: error.message })
      }
    )
  const builtIn = (list?.builtIn ?? []).map((p) => p.name)
  const custom = (list?.custom ?? []).map((p) => p.name)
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
              if (!file) return
              try {
                const preset = await readPresetFile(file)
                const stem = file.name.replace(/\.json$/i, '')
                const named = /^[a-zA-Z0-9_-]+$/.test(stem) ? stem : presetId(preset.name, [])
                const id = builtIn.includes(named) ? presetId(named, [...builtIn, ...custom]) : named
                const complete = { ...preset, version: preset.version ?? '1.0.0' }
                if (custom.includes(id)) setReplacing({ id, preset: complete })
                else store(id, complete)
              } catch (error) {
                toast.error('Couldn’t import it', { description: (error as Error).message })
              }
            }}
          />
          <Button
            variant="secondary"
            className="self-start sm:self-auto"
            disabled={save.isPending}
            onClick={() => input.current?.click()}
          >
            <Upload /> Choose file
          </Button>
        </div>
      </Card>
      <Confirm
        open={!!replacing}
        title={`Replace ${list?.custom?.find((p) => p.name === replacing?.id)?.displayName ?? replacing?.id}?`}
        action="Replace"
        onConfirm={() => replacing && store(replacing.id, replacing.preset)}
        onClose={() => setReplacing(undefined)}
      >
        A preset with this name is already here. Anyone who uses it will see the units from the file.
      </Confirm>
    </Section>
  )
}

interface OptionProps {
  title: string
  line?: ReactNode
  /** The preset's own page, listing every unit. */
  to?: string
  isChosen: boolean
  isDisabled?: boolean
  onChoose: () => void
}

function Option({ title, line, to, isChosen, isDisabled, onChoose }: OptionProps) {
  return (
    <div className="relative flex min-h-14 items-stretch not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border">
      <button
        type="button"
        role="radio"
        aria-checked={isChosen}
        disabled={isDisabled}
        onClick={onChoose}
        className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base leading-snug font-medium">{title}</span>
          {line && <span className="mt-0.5 block truncate text-sm leading-snug text-muted-foreground">{line}</span>}
        </span>
        {isChosen && <Check className="size-5 flex-none text-primary" />}
      </button>
      {to ? (
        <Link
          to={to}
          aria-label={`Units in ${title}`}
          className="flex w-12 flex-none items-center justify-center text-muted-foreground/70 outline-none hover:bg-muted/50 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset active:bg-muted"
        >
          <ChevronRight className="size-5" />
        </Link>
      ) : (
        <span className="w-12 flex-none" />
      )}
    </div>
  )
}
