import { useId, useState, type ReactNode } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Loading } from '@/components/Message'
import { Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { changesBetween, problemWith, toForm, type MetaForm } from '@/data/meta'
import { leafName, type Item } from '@/data/model'
import { useSaveMeta, useUnits } from '@/data/useValueSettings'
import { queries } from '@/server/queries'

interface ValueSettingsProps {
  item: Item
  /** Leaves the editor, saying whether something was saved. */
  onClose: (saved: boolean) => void
}

/** A value's settings: names, units, gauge range and how it updates. Alarm limits have an editor of their own. */
export function ValueSettings({ item, onClose }: ValueSettingsProps) {
  const units = useUnits(item)
  // The form starts from the units the server prefers, so it waits for them.
  if (!units.isReady) return <Loading />
  return <Editor key={item.path} item={item} units={units} onClose={onClose} />
}

/** The server's own default when Settings › Data timeouts has none. */
const DEFAULT_TIMEOUT_SECONDS = 60

function Editor({ item, units, onClose }: ValueSettingsProps & { units: ReturnType<typeof useUnits> }) {
  const { conversion, preference, symbol } = units
  const [initial] = useState(() => toForm(item.meta, conversion, preference))
  const [form, setForm] = useState(initial)
  const save = useSaveMeta(item.path)
  const changes = changesBetween(initial, form, conversion, preference)
  const isChanged = Object.keys(changes).length > 0
  const problem = problemWith(form)
  const set = (patch: Partial<MetaForm>) => setForm({ ...form, ...patch })
  const choices = Object.entries(units.choices)
  const defaultUnit = units.preferredSymbol ?? preference.targetUnit
  const staleness = useQuery(queries.serverSettings).data?.staleness
  const seconds = staleness?.useDefaultTimeouts === false ? 0 : (staleness?.defaultTimeout ?? DEFAULT_TIMEOUT_SECONDS)
  const defaultTimeout = seconds === 0 ? 'never' : `${seconds} s`

  return (
    <div className="*:first:mt-0">
      <Section title="Name">
        <Card className="divide-y">
          <Field label="Name" hint="Shown in lists and on gauges.">
            {(id) => (
              <Input
                id={id}
                value={form.displayName}
                placeholder={leafName({ path: item.path })}
                onChange={(event) => set({ displayName: event.target.value })}
              />
            )}
          </Field>
          <Field label="Short name" hint="For small gauges, such as DBT.">
            {(id) => (
              <Input id={id} value={form.shortName} onChange={(event) => set({ shortName: event.target.value })} />
            )}
          </Field>
          <Field label="Long name">
            {(id) => (
              <Input id={id} value={form.longName} onChange={(event) => set({ longName: event.target.value })} />
            )}
          </Field>
          <Field label="Description">
            {(id) => (
              <Textarea
                id={id}
                value={form.description}
                onChange={(event) => set({ description: event.target.value })}
              />
            )}
          </Field>
        </Card>
      </Section>

      <Section title="Units">
        <Card className="divide-y">
          {choices.length > 0 && (
            <Field label="Shown in">
              {(id) => (
                <Choice
                  id={id}
                  value={form.shownIn}
                  onChange={(shownIn) => set({ shownIn })}
                  options={[
                    ['', defaultUnit ? `Your preference (${defaultUnit})` : 'Your preference'],
                    ...choices.map(([unit, c]): [string, string] => [
                      unit,
                      c.longName ? `${c.longName} (${c.symbol ?? unit})` : (c.symbol ?? unit)
                    ])
                  ]}
                />
              )}
            </Field>
          )}
          {choices.length > 0 && (
            <Field label="Decimal places">
              {(id) => (
                <Choice
                  id={id}
                  value={form.decimals}
                  onChange={(decimals) => set({ decimals })}
                  options={[['', 'Your preference'], ...['0', '1', '2', '3', '4'].map((n): [string, string] => [n, n])]}
                />
              )}
            </Field>
          )}
          <Field
            label="Stored in"
            hint="The unit Signal K keeps it in. Change it only for data that arrives without one."
          >
            {(id) => (
              <Choice
                id={id}
                value={form.units}
                onChange={(next) => set({ units: next })}
                options={[['', 'Not set'], ...units.storedIn.map((unit): [string, string] => [unit, unit])]}
              />
            )}
          </Field>
        </Card>
      </Section>

      <Section title="Gauge range" description="The ends of the scale a gauge draws.">
        <Card className="divide-y">
          <div className="flex items-center gap-2 px-4 py-3">
            <Input
              aria-label="Gauge from"
              inputMode="decimal"
              placeholder="Lowest"
              value={form.scaleLower}
              onChange={(event) => set({ scaleLower: event.target.value })}
            />
            <span className="text-muted-foreground">to</span>
            <Input
              aria-label="Gauge to"
              inputMode="decimal"
              placeholder="Highest"
              value={form.scaleUpper}
              onChange={(event) => set({ scaleUpper: event.target.value })}
            />
            {symbol && <span className="flex-none text-muted-foreground">{symbol}</span>}
          </div>
          <Field label="Scale">
            {(id) => (
              <Choice
                id={id}
                value={form.scaleType}
                onChange={(scaleType) => set({ scaleType })}
                options={[
                  ['', 'Even'],
                  ['logarithmic', 'Logarithmic'],
                  ['squareroot', 'Square root'],
                  ['power', 'Power']
                ]}
              />
            )}
          </Field>
          {form.scaleType === 'power' && (
            <Field label="Power">
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={form.scalePower}
                  onChange={(event) => set({ scalePower: event.target.value })}
                />
              )}
            </Field>
          )}
        </Card>
      </Section>

      <Section title="Updates">
        <Card className="divide-y">
          <Field label="How it updates">
            {(id) => (
              <Choice
                id={id}
                value={form.updates}
                onChange={(updates) => set({ updates })}
                options={[
                  ['', 'As Signal K defines it'],
                  ['periodic', 'Regularly, so it can time out'],
                  ['event', 'Only when something changes']
                ]}
              />
            )}
          </Field>
          {form.updates !== 'event' && (
            <Field label="Time out after" hint="Signal K stops showing a value it hasn’t heard from for this long.">
              {(id) => (
                <Choice
                  id={id}
                  value={form.timeout}
                  onChange={(timeout) => set({ timeout: timeout as MetaForm['timeout'] })}
                  options={[
                    ['', `Default (${defaultTimeout})`],
                    ['auto', 'Learn from how often it arrives'],
                    ['seconds', 'A set time'],
                    ['never', 'Never']
                  ]}
                />
              )}
            </Field>
          )}
          {form.updates !== 'event' && form.timeout === 'seconds' && (
            <Field label="Seconds">
              {(id) => (
                <Input
                  id={id}
                  inputMode="numeric"
                  value={form.timeoutSeconds}
                  onChange={(event) => set({ timeoutSeconds: event.target.value })}
                />
              )}
            </Field>
          )}
        </Card>
      </Section>

      {(isChanged || save.isPending) && (
        <SaveBar
          status={save.isPending ? 'Saving…' : (problem ?? 'Not saved yet')}
          isSaving={save.isPending}
          disabled={!!problem}
          onUndo={() => setForm(initial)}
          onSave={() =>
            save.mutate(changes, {
              onSuccess: () => {
                toast.success('Saved')
                onClose(true)
              },
              onError: (error) => toast.error('Couldn’t save', { description: error.message })
            })
          }
        />
      )}
      <LeaveGuard when={isChanged && !save.isPending} />
    </div>
  )
}

/** A label above its control, with a hint below. */
export function Field({
  label,
  hint,
  children
}: {
  label: string
  hint?: string
  children: (id: string) => ReactNode
}) {
  const id = useId()
  return (
    <div className="px-4 py-3">
      <label htmlFor={id} className="mb-1.5 block font-medium">
        {label}
      </label>
      {children(id)}
      {hint && <p className="mt-1.5 text-sm text-muted-foreground">{hint}</p>}
    </div>
  )
}

interface ChoiceProps {
  id?: string
  /** Names it when there is no label beside it. */
  label?: string
  value: string
  options: [value: string, title: string][]
  onChange: (value: string) => void
}

export function Choice({ id, label, value, options, onChange }: ChoiceProps) {
  return (
    <Select items={Object.fromEntries(options)} value={value} onValueChange={(next) => onChange(next ?? '')}>
      <SelectTrigger id={id} aria-label={label} className="w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, title]) => (
          <SelectItem key={option} value={option}>
            {title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
