import { useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { compareVersions } from '@/plugins/versions'
import { Card } from '@/components/Card'
import { Choice, Field } from '@/components/Field'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Loading, Message } from '@/components/Message'
import { Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import {
  changesBetween,
  LEVEL_NAMES,
  LEVELS,
  methodsOf,
  problemWith,
  startingMethods,
  toForm,
  type MetaForm,
  type ZoneForm
} from '@/data/meta'
import type { Item } from '@/data/model'
import { useSaveMeta, useUnits } from '@/data/useValueSettings'
import { queries } from '@/server/queries'

interface LimitEditorProps {
  item: Item
  /** Which of the value's limits, by position, or a new one. */
  limit: number | 'new'
  /** Leaves the editor, saying whether something was saved. */
  onClose: (saved: boolean) => void
}

/** One alarm limit on a value: its range, level, message, wait, and how its level alerts. */
export function LimitEditor(props: LimitEditorProps) {
  const units = useUnits(props.item)
  // Limits are typed in the units the value is shown in, so it waits for them.
  if (!units.isReady) return <Loading />
  return <Editor key={`${props.item.path} ${props.limit}`} {...props} units={units} />
}

/**
 * The first Signal K expected to wait before raising a limit's notification, test versions of it included. Older ones
 * keep the number and ignore it. The wait is merged and unreleased, so this is the release after the newest one.
 */
const WAITS_SINCE = '2.39.0-0'

const RANGE_PROBLEM = 'range-problem'
const NEW_ZONE: ZoneForm = { lower: '', upper: '', level: 'alarm', message: '', delay: '' }

function Editor({ item, limit, units, onClose }: LimitEditorProps & { units: ReturnType<typeof useUnits> }) {
  const { conversion, preference, symbol } = units
  const [initial] = useState(() => toForm(item.meta, conversion, preference))
  const isNew = limit === 'new'
  const existing = isNew ? undefined : initial.zones[limit]
  const [zone, setZone] = useState<ZoneForm>(existing ?? NEW_ZONE)
  const [chosen, setChosen] = useState<Partial<MetaForm['methods']>>({})
  // What the server has now, which another device or a save that failed halfway may have changed.
  const saved: MetaForm = { ...initial, methods: methodsOf(item.meta) }
  const save = useSaveMeta(item.path)
  const lowest = useRef<HTMLInputElement>(null)
  const [wasRefused, setWasRefused] = useState(false)
  const version = useQuery(queries.version).data
  // A wait someone already set stays in view, so it can be seen and taken off.
  const canWait = (!!version && compareVersions(version, WAITS_SINCE) >= 0) || !!existing?.delay
  if (!isNew && !existing) return <Message title="This limit is gone">It may have been removed somewhere else.</Message>

  const zones = isNew ? [...initial.zones, zone] : initial.zones.map((z, i) => (i === limit ? zone : z))
  const methods = chosen[zone.level] ?? startingMethods(zone.level, item.meta)
  const form: MetaForm = { ...initial, zones, methods: { ...saved.methods, [zone.level]: methods } }
  const changes = changesBetween(saved, form, conversion, preference)
  const isChanged = isNew || Object.keys(changes).length > 0
  const problem = problemWith(form)
  const hasRange = zone.lower.trim() !== '' || zone.upper.trim() !== ''
  const needsRange = wasRefused && !hasRange
  const set = (patch: Partial<ZoneForm>) => setZone({ ...zone, ...patch })
  // Signal K keeps how alerts sound for each level, not for each limit.
  const sharesLevel = zones.filter((z) => z.level === zone.level).length > 1

  const saveForm = (next: MetaForm) =>
    save.mutate(changesBetween(saved, next, conversion, preference), {
      onSuccess: () => onClose(true),
      onError: (error) => toast.error('Couldn’t save', { description: error.message })
    })

  return (
    <div className="*:first:mt-0">
      <Section title={isNew ? 'New alarm limit' : 'Alarm limit'}>
        <Card className="divide-y">
          <Field label="Level">
            {(id) => (
              <Choice
                id={id}
                value={zone.level}
                onChange={(level) => set({ level: level as ZoneForm['level'] })}
                options={LEVELS.map((level): [string, string] => [level, LEVEL_NAMES[level]])}
              />
            )}
          </Field>
          <Field label="Range" hint="Alerts while the value is in it." isGroup>
            {() => (
              <>
                <div className="flex items-center gap-2">
                  <Input
                    ref={lowest}
                    aria-label="From"
                    aria-invalid={needsRange}
                    aria-describedby={needsRange ? RANGE_PROBLEM : undefined}
                    inputMode="decimal"
                    placeholder="Lowest"
                    value={zone.lower}
                    onChange={(event) => set({ lower: event.target.value })}
                  />
                  <span className="text-muted-foreground">to</span>
                  <Input
                    aria-label="To"
                    aria-invalid={needsRange}
                    aria-describedby={needsRange ? RANGE_PROBLEM : undefined}
                    inputMode="decimal"
                    placeholder="Highest"
                    value={zone.upper}
                    onChange={(event) => set({ upper: event.target.value })}
                  />
                  {symbol && <span className="flex-none text-muted-foreground">{symbol}</span>}
                </div>
                {needsRange && (
                  <p id={RANGE_PROBLEM} role="alert" className="mt-1.5 text-sm text-destructive">
                    Enter a lowest value, a highest one, or both
                  </p>
                )}
              </>
            )}
          </Field>
          <Field label="Message" hint="Such as “Shallow water”.">
            {(id) => <Input id={id} value={zone.message} onChange={(event) => set({ message: event.target.value })} />}
          </Field>
          {canWait && (
            <Field label="Delay (seconds)" hint="How long the value must stay in the range before it alerts.">
              {(id) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  placeholder="No delay"
                  value={zone.delay}
                  onChange={(event) => set({ delay: event.target.value })}
                />
              )}
            </Field>
          )}
          <Field
            label="Alert with"
            hint={
              [
                sharesLevel && `For every ${LEVEL_NAMES[zone.level].toLowerCase()} limit on this value.`,
                zone.level === 'emergency' &&
                  !methods.sound &&
                  'An emergency sounds in this app even with this turned off.'
              ]
                .filter(Boolean)
                .join(' ') || undefined
            }
            isGroup
          >
            {() => (
              <div className="flex gap-6">
                {(['sound', 'visual'] as const).map((method) => (
                  <label key={method} className="flex items-center gap-2">
                    <Checkbox
                      checked={methods[method]}
                      onCheckedChange={(checked) =>
                        setChosen({ ...chosen, [zone.level]: { ...methods, [method]: checked } })
                      }
                    />
                    {method === 'sound' ? 'Sound' : 'On screen'}
                  </label>
                ))}
              </div>
            )}
          </Field>
        </Card>
      </Section>
      {!isNew && (
        <Button
          variant="destructive"
          className="mt-6"
          disabled={save.isPending}
          onClick={() => saveForm({ ...saved, zones: initial.zones.filter((_, i) => i !== limit) })}
        >
          Remove alarm limit
        </Button>
      )}
      {(isChanged || save.isPending) && (
        <SaveBar
          status={save.isPending ? 'Saving…' : (problem ?? (isNew ? 'Not added yet' : 'Not saved yet'))}
          label={isNew ? 'Add' : 'Save'}
          isSaving={save.isPending}
          disabled={!!problem}
          onCancel={isNew ? undefined : () => (setZone(existing!), setChosen({}))}
          onSave={() => {
            if (hasRange) return saveForm(form)
            setWasRefused(true)
            lowest.current?.focus()
          }}
        />
      )}
      <LeaveGuard when={isChanged && !isNewAndEmpty(isNew, zone)} isSaving={save.isPending} />
    </div>
  )
}

/** A new limit nobody has typed into yet has nothing to lose. */
const isNewAndEmpty = (isNew: boolean, zone: ZoneForm) =>
  isNew && !zone.lower && !zone.upper && !zone.message && !zone.delay
