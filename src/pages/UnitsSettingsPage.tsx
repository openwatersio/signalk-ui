import { useRef, useState } from 'react'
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
    <Page title="Units" back={BOAT_ADDRESS}>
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

type NamedPreset = Preset & { name: string }

/** Adds a preset from a file, such as one exported from another boat. One with a custom preset's name can replace it. */
function Import() {
  const input = useRef<HTMLInputElement>(null)
  const fail = (error: Error) => toast.error('Couldn’t import it', { description: error.message })
  const save = useSavePreset(fail)
  const sayUnfinished = useSayPresetUnfinished()
  const [replacing, setReplacing] = useState<{ fileName: string; preset: NamedPreset; id: string; title: string }>()
  /** `agreed` is the preset someone said yes to replacing. If the file would now replace another, that is asked too. */
  const store = (fileName: string, preset: NamedPreset, agreed?: string) => {
    let name = preset.name
    save.mutate(
      (list) => {
        const target = importTarget(fileName, preset, list)
        if (target.replaces && target.id !== agreed) {
          const title = list.custom?.find((p) => p.name === target.id)?.displayName ?? target.id
          setReplacing({ fileName, preset, id: target.id, title })
          return undefined
        }
        name = target.preset.name
        return target
      },
      { onSuccess: (saved) => saved && sayUnfinished(`Imported ${name}`, saved.warning) }
    )
  }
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
            if (!file) return
            try {
              store(file.name, await readPresetFile(file))
            } catch (error) {
              fail(error as Error)
            }
          }}
        />
        <ActionText
          title="Import a preset"
          action={
            <Button variant="secondary" disabled={save.isPending} onClick={() => input.current?.click()}>
              <Upload /> Choose file
            </Button>
          }
        >
          From a file exported here or on another boat.
        </ActionText>
      </Card>
      <Confirm
        open={!!replacing}
        title={`Replace ${replacing?.title}?`}
        action="Replace"
        onConfirm={() => replacing && store(replacing.fileName, replacing.preset, replacing.id)}
        onClose={() => setReplacing(undefined)}
      >
        Anyone who uses it will see the units from the file.
      </Confirm>
    </Section>
  )
}
