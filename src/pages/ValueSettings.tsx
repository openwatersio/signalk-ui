import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Card } from '@/components/Card'
import { Choice, Field } from '@/components/Field'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Loading } from '@/components/Message'
import { Section } from '@/components/Page'
import { SaveBar } from '@/components/SaveBar'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { changesBetween, problemWith, toForm, type MetaForm } from '@/data/meta'
import { leafName, type Item } from '@/data/model'
import { defaultMeta } from '@/data/metadata'
import { useSaveMeta, useUnits } from '@/data/useValueSettings'
import { queries } from '@/server/queries'
import { describeDefaultTimeout } from '@/settings/data'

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

function Editor({ item, units, onClose }: ValueSettingsProps & { units: ReturnType<typeof useUnits> }) {
  const { conversion, preference, symbol } = units
  const [initial] = useState(() => toForm(item.meta, conversion, preference))
  const [form, setForm] = useState(initial)
  // Offered and never filled in, so saving the form doesn't store them as someone's choice.
  const scale = defaultMeta(item.path)?.displayScale
  const usual = (end?: number) =>
    end === undefined ? undefined : String(Number(conversion.toShown(end).toPrecision(4)))
  const save = useSaveMeta(item.path)
  const changes = changesBetween(initial, form, conversion, preference)
  const isChanged = Object.keys(changes).length > 0
  const problem = problemWith(form)
  const set = (patch: Partial<MetaForm>) => setForm({ ...form, ...patch })
  const choices = Object.entries(units.choices)
  const defaultUnit = units.preferredSymbol ?? preference.targetUnit
  const serverSettings = useQuery(queries.serverSettings).data

  return (
    <div className="*:first:mt-0">
      <Section title="Names">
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
          <Field label="Description" isWide>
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
            <Field label="Display unit">
              {(id) => (
                <Choice
                  id={id}
                  value={form.shownIn}
                  onChange={(shownIn) => set({ shownIn })}
                  options={[
                    ['', defaultUnit ? `Default (${defaultUnit})` : 'Default'],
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
                  options={[
                    ['', 'Default'],
                    ...['0', '1', '2', '3', '4'].map((n): [string, string] => [
                      n,
                      n === '1' ? '1 decimal place' : `${n} decimal places`
                    ])
                  ]}
                />
              )}
            </Field>
          )}
          <Field
            label="Stored unit"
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

      <Section title="Gauge">
        <Card className="divide-y">
          <Field label="Range" hint="The ends of the scale a gauge draws." isGroup>
            {() => (
              <div className="flex items-center gap-2">
                <Input
                  aria-label="Gauge from"
                  inputMode="decimal"
                  placeholder={usual(scale?.lower) ?? 'Lowest'}
                  value={form.scaleLower}
                  onChange={(event) => set({ scaleLower: event.target.value })}
                />
                <span className="text-muted-foreground">to</span>
                <Input
                  aria-label="Gauge to"
                  inputMode="decimal"
                  placeholder={usual(scale?.upper) ?? 'Highest'}
                  value={form.scaleUpper}
                  onChange={(event) => set({ scaleUpper: event.target.value })}
                />
                {symbol && <span className="flex-none text-muted-foreground">{symbol}</span>}
              </div>
            )}
          </Field>
          <Field label="Scale">
            {(id) => (
              <Choice
                id={id}
                value={form.scaleType}
                onChange={(scaleType) => set({ scaleType })}
                options={[
                  ['', 'Linear'],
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
          <Field label="Frequency">
            {(id) => (
              <Choice
                id={id}
                value={form.updates}
                onChange={(updates) => set({ updates })}
                options={[
                  ['', 'Default'],
                  ['periodic', 'Regularly, so it can time out'],
                  ['event', 'Only when something changes']
                ]}
              />
            )}
          </Field>
          {form.updates !== 'event' && (
            <Field label="Timeout" hint="Signal K stops showing a value it hasn’t heard from for this long.">
              {(id) => (
                <Choice
                  id={id}
                  value={form.timeout}
                  onChange={(timeout) => set({ timeout: timeout as MetaForm['timeout'] })}
                  options={[
                    ['', describeDefaultTimeout(serverSettings)],
                    ['auto', 'Learned from how often it arrives'],
                    ['seconds', 'Times out after a set time'],
                    ['never', 'Never times out']
                  ]}
                />
              )}
            </Field>
          )}
          {form.updates !== 'event' && form.timeout === 'seconds' && (
            <Field label="Timeout (seconds)">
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
          onCancel={() => setForm(initial)}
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
