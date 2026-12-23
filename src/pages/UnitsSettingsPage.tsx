import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Page, Section } from '@/components/Page'
import { SelectRow } from '@/components/SelectRow'
import { Button } from '@/components/ui/button'
import {
  importTarget,
  readPresetFile,
  unitQueries,
  useSavePreset,
  useSetBoatUnits,
  useUnitChoice,
  warnAfter,
  type Preset
} from '@/data/unitPresets'
import { Sample } from '@/pages/PreferencesPage'

/**
 * The boat's unit presets, for admins: which one is the default, and a list of them that opens each preset's own page
 * to change, export or delete it. Everyone chooses their own under Preferences.
 */
export function UnitsSettingsPage() {
  const { presets, boat, isPending } = useUnitChoice()
  const setBoat = useSetBoatUnits()
  return (
    <Page title="Units" back="/settings" isBusy={isPending}>
      <Section>
        <Card>
          <SelectRow
            title="Default units"
            line="For anyone who hasn’t chosen their own"
            value={boat ?? ''}
            disabled={isPending || setBoat.isPending}
            options={presets.map((preset) => ({
              value: preset.name,
              label: preset.displayName ?? preset.name,
              line: <Sample preset={preset.name} />
            }))}
            onChange={(id) =>
              setBoat.mutate(id, {
                onError: (error) => toast.error('Couldn’t change the default', { description: error.message })
              })
            }
          />
        </Card>
      </Section>
      <Section title="Presets">
        <Card>
          {presets.map((preset) => (
            <Row
              key={preset.name}
              to={`/settings/units/${preset.name}`}
              title={preset.displayName ?? preset.name}
              line={<Sample preset={preset.name} />}
            />
          ))}
        </Card>
      </Section>
      <Import />
    </Page>
  )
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
