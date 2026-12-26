import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Upload } from 'lucide-react'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { ActionText } from '@/components/ActionText'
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
  type Preset
} from '@/data/unitPresets'
import { UnitsWarning, useSayPresetUnfinished } from '@/data/UnitsWarning'
import { Sample } from '@/data/UnitSettings'
import { BOAT_ADDRESS } from '@/settings/pages'

/**
 * The boat's unit presets, for admins: which one is the default, and a list of them that opens each preset's own page
 * to change, export or delete it. Everyone chooses their own on the first page of Settings.
 */
export function UnitsSettingsPage() {
  const { presets, boat, isPending } = useUnitChoice()
  const setBoat = useSetBoatUnits()
  return (
    <Page title="Units" back={BOAT_ADDRESS} isBusy={isPending}>
      <UnitsWarning />
      <Section>
        <Card>
          <SelectRow
            title="Default"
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
  const sayUnfinished = useSayPresetUnfinished()
  const [replacing, setReplacing] = useState<{ id: string; preset: Preset }>()
  const store = (id: string, preset: Preset) =>
    save.mutate(
      { id, preset },
      {
        onSuccess: (warning) => {
          sayUnfinished(`Imported ${preset.name ?? id}`, warning)
        },
        onError: (error) => toast.error('Couldn’t import it', { description: error.message })
      }
    )
  return (
    <Section>
      <Card>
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
        <ActionText
          title="Import a preset"
          action={
            <Button
              variant="secondary"
              // Without the list, a file could replace a preset without asking, or hide a built-in one.
              disabled={save.isPending || !listQuery.isSuccess}
              onClick={() => input.current?.click()}
            >
              <Upload /> Choose file
            </Button>
          }
        >
          From a file exported here or on another boat.
        </ActionText>
      </Card>
      <Confirm
        open={!!replacing}
        title={`Replace ${listQuery.data?.custom?.find((p) => p.name === replacing?.id)?.displayName ?? replacing?.id}?`}
        action="Replace"
        onConfirm={() => replacing && store(replacing.id, replacing.preset)}
        onClose={() => setReplacing(undefined)}
      >
        Anyone who uses it will see the units from the file.
      </Confirm>
    </Section>
  )
}
