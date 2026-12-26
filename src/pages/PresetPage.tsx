import { useEffect, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Download, Trash2 } from 'lucide-react'
import { useNavigate } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { Field } from '@/components/Field'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Loaded, Loading, Message } from '@/components/Message'
import { Lead } from '@/components/Lead'
import { Page, Section } from '@/components/Page'
import { Prompt } from '@/components/Prompt'
import { SaveBar } from '@/components/SaveBar'
import { Button } from '@/components/ui/button'
import { DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import {
  byFamiliarity,
  categoryName,
  DECIMALS,
  DEFAULT_PRESET,
  exportPreset,
  isNameTaken,
  presetId,
  presetPath,
  unitChoices,
  unitQueries,
  useDeletePreset,
  useSavePreset,
  useUnitChoice,
  type PresetList,
  type Preset
} from '@/data/unitPresets'
import { UnitsWarning, useSayPresetUnfinished } from '@/data/UnitsWarning'
import { useNames } from '@/lib/address'
import { queries } from '@/server/queries'
import { ServerError } from '@/server/http'
import type { UnitDefinition, UnitPreference } from '@/server/types'
import { SAVED } from '@/settings/saved'

const failed = (what: string) => (error: Error) => toast.error(`Couldn’t ${what}`, { description: error.message })

/**
 * Every category in a preset and the unit it shows in, under Settings, where only admins go. A custom preset can be
 * changed, exported and deleted, and a built-in one copied.
 */
export function PresetPage() {
  const id = useNames().id!
  const home = '/settings/units'
  const presetQuery = useQuery({ ...unitQueries.preset(id), retry: false })
  const listQuery = useQuery(unitQueries.presets)
  const list = listQuery.data
  const { boat, canSetBoat: isAdmin } = useUnitChoice()
  const definitionsQuery = useQuery(queries.unitDefinitions)
  const remove = useDeletePreset()
  const sayUnfinished = useSayPresetUnfinished()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [isDeleting, setIsDeleting] = useState(false)
  const isCustom = !!list?.custom?.some((p) => p.name === id)
  const isGone = presetQuery.error instanceof ServerError && presetQuery.error.status === 404
  const preset = presetQuery.data
  const title = preset?.name ?? id

  // A built-in preset can't change, so editing one makes a new preset.
  if (isAdmin && preset && list && !isCustom && !definitionsQuery.isPending)
    return <CopyEditor key={id} id={id} title={title} preset={preset} list={list} definitions={definitionsQuery.data} />

  return (
    <Page
      title={title}
      back={home}
      menu={
        isAdmin &&
        preset && (
          <>
            <DropdownMenuItem onClick={() => exportPreset(id, preset)}>
              <Download /> Export
            </DropdownMenuItem>
            {isCustom && <DropdownMenuSeparator />}
            {isCustom && (
              <DropdownMenuItem
                variant="destructive"
                onClick={() => {
                  // Another admin may have made it the boat's since, which the warning needs to know.
                  void client.invalidateQueries({ queryKey: unitQueries.config.queryKey })
                  setIsDeleting(true)
                }}
              >
                <Trash2 /> Delete preset
              </DropdownMenuItem>
            )}
          </>
        )
      }
    >
      <UnitsWarning />
      {isGone ? (
        <Message title="There’s no such preset">It may have been deleted.</Message>
      ) : (
        <Loaded query={presetQuery} what="the preset">
          {(loaded) =>
            // Which categories have a choice isn't known until the definitions load. Without them, every one shows.
            definitionsQuery.isPending ? (
              <Loading />
            ) : isAdmin && listQuery.isPending ? (
              // Whether an admin can change it isn't known until the list loads.
              <Loading />
            ) : isAdmin && isCustom && listQuery.data ? (
              // Keyed by ID alone, so a change saved elsewhere doesn't throw away what's being typed.
              <Editor key={id} id={id} preset={loaded} list={listQuery.data} definitions={definitionsQuery.data} />
            ) : (
              // Without the list, admins see it as anyone does, since copying needs the list too.
              <Units preset={loaded} definitions={definitionsQuery.data} />
            )
          }
        </Loaded>
      )}
      <Confirm
        open={isDeleting}
        title={`Delete ${title}?`}
        action="Delete"
        destructive
        onConfirm={() =>
          remove.mutate(id, {
            onSuccess: (warning) => {
              sayUnfinished(`Deleted ${title}`, warning)
              void navigate(home, { replace: true, state: SAVED })
            },
            onError: failed('delete it')
          })
        }
        onClose={() => setIsDeleting(false)}
      >
        {boat === id
          ? `It’s the default, so ${nameOf(DEFAULT_PRESET, list)} becomes the default. Anyone who chose it goes back to the default too.`
          : 'Anyone who chose it goes back to the default.'}
      </Confirm>
    </Page>
  )
}

const nameOf = (id: string, list?: { builtIn?: { name: string; displayName?: string }[] }) =>
  list?.builtIn?.find((p) => p.name === id)?.displayName ?? id

/** The categories worth showing: the ones with more than one unit to choose from. */
function shownCategories(preset: Preset, definitions?: Record<string, UnitDefinition>) {
  return Object.entries(preset.categories ?? {})
    .filter(([, p]) => p.baseUnit && (!definitions || unitChoices(p.baseUnit, definitions).length > 1))
    .sort(([a], [b]) => byFamiliarity(a, b))
}

const unitLabel = (p: UnitPreference, definitions?: Record<string, UnitDefinition>) =>
  unitChoices(p.baseUnit!, definitions, p.targetUnit).find(([unit]) => unit === p.targetUnit)?.[1]

const decimalsLabel = (format?: string) => {
  const places = format ? DECIMALS.indexOf(format) : -1
  return places < 0 ? undefined : places === 1 ? '1 decimal place' : `${places} decimal places`
}

function Units({ preset, definitions }: { preset: Preset; definitions?: Record<string, UnitDefinition> }) {
  return (
    <>
      {preset.description && <Lead>{preset.description}</Lead>}
      <Section>
        <Card>
          {shownCategories(preset, definitions).map(([category, p]) => (
            <Row
              key={category}
              title={categoryName(category)}
              line={decimalsLabel(p.displayFormat)}
              end={unitLabel(p, definitions)}
            />
          ))}
        </Card>
      </Section>
    </>
  )
}

export function Editor({
  id,
  preset,
  list,
  definitions
}: {
  id: string
  preset: Preset
  list: PresetList
  definitions?: Record<string, UnitDefinition>
}) {
  const fromServer = (from: Preset) => ({ name: (from.name ?? id).trim(), categories: from.categories ?? {} })
  // What the form started from, to tell an edit from a change someone else saved.
  const [base, setBase] = useState(() => fromServer(preset))
  const [name, setName] = useState(base.name)
  const [categories, setCategories] = useState(base.categories)
  const [seen, setSeen] = useState(preset)
  const isChanged = name.trim() !== base.name || JSON.stringify(categories) !== JSON.stringify(base.categories)
  // The preset as it is now, for when a save finishes.
  const latest = useRef(preset)
  useEffect(() => {
    latest.current = preset
  }, [preset])
  const reset = (from: Preset) => {
    const next = fromServer(from)
    setBase(next)
    setName(next.name)
    setCategories(next.categories)
  }
  // A change saved elsewhere replaces the form, unless it's being edited, when saving overwrites it.
  if (preset !== seen) {
    setSeen(preset)
    if (!isChanged) reset(preset)
  }
  const save = useSavePreset()
  const sayUnfinished = useSayPresetUnfinished()
  const problem = !name.trim()
    ? 'Give it a name'
    : isNameTaken(name, id, list)
      ? 'Another preset has this name'
      : undefined
  const change = (category: string, next: Partial<UnitPreference>) =>
    setCategories((current) => ({ ...current, [category]: { ...current[category], ...next } }))
  return (
    <form
      id="preset"
      onSubmit={(event) => {
        event.preventDefault()
        const submitted = { name: name.trim(), categories }
        const before = preset
        save.mutate(
          { id, preset: { ...preset, version: preset.version ?? '1.0.0', name: submitted.name, categories } },
          {
            onSuccess: (warning) => {
              // Another save may have landed after this one, and then the form shows that. A refetch that failed
              // leaves the preset as it was before, which isn't someone else's change.
              const now = fromServer(latest.current)
              const isOurs =
                now.name === submitted.name && JSON.stringify(now.categories) === JSON.stringify(categories)
              if (latest.current !== before && !isOurs) reset(latest.current)
              else {
                setBase(submitted)
                // Anything typed while saving stays.
                setName((current) => (current === name ? submitted.name : current))
              }
              sayUnfinished('Saved', warning)
            },
            onError: failed('save')
          }
        )
      }}
    >
      <LeaveGuard when={isChanged} isSaving={save.isPending} />
      <Fields
        name={name}
        onName={setName}
        categories={categories}
        onChange={change}
        problem={problem}
        definitions={definitions}
        note="Changes apply to everyone who uses this preset."
      />
      {isChanged && (
        <SaveBar
          form="preset"
          status={save.isPending ? 'Saving…' : (problem ?? 'Not saved yet')}
          isSaving={save.isPending}
          disabled={!!problem}
          onCancel={() => reset(preset)}
        />
      )}
    </form>
  )
}

/**
 * A built-in preset, to edit as a new one. The checkmark shows once something has changed, asks for a name, and saves
 * the new preset. Its page then takes this one's place.
 */
function CopyEditor({
  id: from,
  title,
  preset,
  list,
  definitions
}: {
  id: string
  title: string
  preset: Preset
  list: PresetList
  definitions?: Record<string, UnitDefinition>
}) {
  const all = [...(list.builtIn ?? []), ...(list.custom ?? [])]
  const start = preset.categories ?? {}
  const [categories, setCategories] = useState(start)
  const [isNaming, setIsNaming] = useState(false)
  const isChanged = JSON.stringify(categories) !== JSON.stringify(start)
  const save = useSavePreset()
  const sayUnfinished = useSayPresetUnfinished()
  const navigate = useNavigate()
  const submit = (name: string) => {
    const newName = name.trim()
    const id = presetId(
      newName,
      all.map((p) => p.name)
    )
    save.mutate(
      {
        id,
        preset: {
          ...preset,
          version: preset.version ?? '1.0.0',
          name: newName,
          categories,
          description: `Started from ${title}.`
        }
      },
      {
        onSuccess: (warning) => {
          sayUnfinished(`Saved ${newName}`, warning)
          // The new preset takes the built-in one's place, so Back goes to the list.
          void navigate(presetPath(id), { replace: true, state: SAVED })
        },
        onError: failed('save it')
      }
    )
  }
  return (
    <Page
      title={title}
      back="/settings/units"
      actions={
        isChanged && (
          <Button
            size="icon"
            aria-label="Save as a new preset"
            title="Save as a new preset"
            onClick={() => setIsNaming(true)}
          >
            <Check />
          </Button>
        )
      }
      menu={
        <>
          <DropdownMenuItem onClick={() => exportPreset(from, preset)}>
            <Download /> Export
          </DropdownMenuItem>
        </>
      }
    >
      <LeaveGuard when={isChanged} isSaving={save.isPending} />
      <UnitsWarning />
      {preset.description && <Lead>{preset.description}</Lead>}
      <Fields
        categories={categories}
        onChange={(category, next) =>
          setCategories((current) => ({ ...current, [category]: { ...current[category], ...next } }))
        }
        definitions={definitions}
        note="Built-in presets can’t be changed, so your changes are saved as a new preset."
      />
      <Prompt
        open={isNaming}
        title="Save as a new preset"
        label="Name"
        initial=""
        action="Save"
        isBusy={save.isPending}
        problemWith={(name) => (isNameTaken(name, '', list) ? 'Another preset has this name' : undefined)}
        onSubmit={submit}
        onClose={() => setIsNaming(false)}
      />
    </Page>
  )
}

/** A preset's units and decimal places for each kind of value, and its name when it has one to change. */
function Fields({
  name,
  onName,
  categories,
  onChange,
  problem,
  definitions,
  note
}: {
  name?: string
  onName?: (name: string) => void
  categories: Record<string, UnitPreference>
  onChange: (category: string, next: Partial<UnitPreference>) => void
  problem?: string
  definitions?: Record<string, UnitDefinition>
  note: string
}) {
  return (
    <>
      {onName && (
        <Section>
          <Card>
            <Field label="Name">
              {(id) => (
                <Input id={id} value={name} aria-invalid={!!problem} onChange={(event) => onName(event.target.value)} />
              )}
            </Field>
          </Card>
        </Section>
      )}
      <Section title="Units" description={note}>
        <Card>
          {shownCategories({ categories }, definitions).map(([category, p]) => (
            <UnitRow
              key={category}
              category={category}
              preference={p}
              definitions={definitions}
              onChange={(next) => onChange(category, next)}
            />
          ))}
        </Card>
      </Section>
    </>
  )
}

/**
 * The symbol at the end of a unit's label, such as "rpm" in "revolutions per minute (rpm)". One with a hyphen is the
 * unit's ID, such as "duration-verbose", which says less than the label.
 */
const symbolIn = (label: string) => /\(([^()-]+)\)$/.exec(label)?.[1] ?? label

/** Decimal places shown as an example, which reads more plainly than a count. */
const EXAMPLES = ['12', '12.3', '12.34', '12.345']

function UnitRow({
  category,
  preference,
  definitions,
  onChange
}: {
  category: string
  preference: UnitPreference
  definitions?: Record<string, UnitDefinition>
  onChange: (next: Partial<UnitPreference>) => void
}) {
  const label = categoryName(category)
  // A format other than decimal places, such as a time layout, stays as it is.
  const hasDecimals = !preference.displayFormat || DECIMALS.includes(preference.displayFormat)
  return (
    <div className="relative flex flex-col gap-2 px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border @xl:flex-row @xl:items-center">
      <span className="min-w-0 flex-1 text-base leading-snug font-medium">{label}</span>
      <div className="flex gap-2">
        <Choice
          label={`${label} unit`}
          className="min-w-0 flex-1 @xl:w-72 @xl:flex-none"
          shorten={symbolIn}
          value={preference.targetUnit ?? ''}
          options={unitChoices(preference.baseUnit!, definitions, preference.targetUnit)}
          onChange={(targetUnit) => onChange({ targetUnit })}
        />
        {hasDecimals && (
          <Choice
            label={`${label} decimal places`}
            className="w-32 flex-none"
            value={preference.displayFormat ?? ''}
            options={[
              ['', 'Automatic'],
              ...DECIMALS.map((format, places): [string, string] => [format, EXAMPLES[places]!])
            ]}
            onChange={(displayFormat) => onChange({ displayFormat: displayFormat || undefined })}
          />
        )}
      </div>
    </div>
  )
}

function Choice({
  label,
  value,
  options,
  className,
  shorten,
  onChange
}: {
  label: string
  value: string
  options: [string, string][]
  className?: string
  /** Says the chosen option in fewer characters, for a screen without room for all of it. */
  shorten?: (text: string) => string
  onChange: (next: string) => void
}) {
  return (
    <Select items={Object.fromEntries(options)} value={value} onValueChange={(next) => onChange(next ?? '')}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue className="block! truncate">
          {(chosen: string) => {
            const text = options.find(([option]) => option === chosen)?.[1] ?? chosen
            if (!shorten) return text
            return (
              <>
                <span className="@xl:hidden">{shorten(text)}</span>
                <span className="hidden @xl:inline">{text}</span>
              </>
            )
          }}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        {options.map(([option, text]) => (
          <SelectItem key={option} value={option}>
            {text}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
