import { useEffect, useId, useRef, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, Trash2 } from 'lucide-react'
import { useNavigate, useParams } from 'react-router'
import { toast } from 'sonner'
import { Card, Row } from '@/components/Card'
import { Confirm } from '@/components/Confirm'
import { LeaveGuard } from '@/components/LeaveGuard'
import { Loaded, Loading, Message } from '@/components/Message'
import { Page, Section } from '@/components/Page'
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
  uniqueName,
  unitChoices,
  unitQueries,
  useDeletePreset,
  useSavePreset,
  useUnitChoice,
  warnAfter,
  type PresetList,
  type Preset
} from '@/data/unitPresets'
import { queries } from '@/server/queries'
import { ServerError } from '@/server/http'
import type { UnitDefinition, UnitPreference } from '@/server/types'
import { SAVED } from '@/settings/saved'

const failed = (what: string) => (error: Error) => toast.error(`Couldn’t ${what}`, { description: error.message })

/**
 * Every category in a preset and the unit it shows in. Opened from Preferences, it's for looking. Opened from Settings,
 * where only admins go, a custom preset can be changed, exported and deleted, and a built-in one copied.
 */
export function PresetPage({ isManaging = false }: { isManaging?: boolean }) {
  const id = useParams().id!
  const home = isManaging ? '/settings/units' : '/preferences'
  const presetQuery = useQuery({ ...unitQueries.preset(id), retry: false })
  const listQuery = useQuery(unitQueries.presets)
  const list = listQuery.data
  const { boat, canSetBoat } = useUnitChoice()
  const isAdmin = isManaging && canSetBoat
  const definitionsQuery = useQuery(queries.unitDefinitions)
  const save = useSavePreset()
  const remove = useDeletePreset()
  const navigate = useNavigate()
  const client = useQueryClient()
  const [isDeleting, setIsDeleting] = useState(false)
  const isCustom = !!list?.custom?.some((p) => p.name === id)
  const isGone = presetQuery.error instanceof ServerError && presetQuery.error.status === 404
  const preset = presetQuery.data
  const title = preset?.name ?? id

  const copy = () => {
    // Without the list, the copy could take the ID or name of a preset that's already there.
    if (!preset || !list) return
    const all = [...(list.builtIn ?? []), ...(list.custom ?? [])]
    const name = uniqueName(
      `${title} copy`,
      all.map((p) => p.displayName ?? p.name)
    )
    const newId = presetId(
      name,
      all.map((p) => p.name)
    )
    save.mutate(
      {
        id: newId,
        preset: { ...preset, version: preset.version ?? '1.0.0', name, description: `Started from ${title}.` }
      },
      {
        onSuccess: (warning) => {
          toast.success(`Made ${name}`)
          warnAfter(warning)
          // The copy takes the original's place, so Back goes to the list.
          void navigate(`/settings/units/${newId}`, { replace: true })
        },
        onError: failed('copy it')
      }
    )
  }

  return (
    <Page
      title={title}
      back={home}
      actions={
        isAdmin &&
        preset &&
        listQuery.isSuccess &&
        !isCustom && (
          <Button variant="secondary" disabled={save.isPending} onClick={copy}>
            <Copy /> Make a copy
          </Button>
        )
      }
      menu={
        isAdmin &&
        preset && (
          <>
            <DropdownMenuItem onClick={() => exportPreset(id, preset)}>
              <Download /> Export
            </DropdownMenuItem>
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
            <DropdownMenuSeparator />
          </>
        )
      }
    >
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
              <Units preset={loaded} definitions={definitionsQuery.data} canCopy={isAdmin && listQuery.isSuccess} />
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
              toast.success(`Deleted ${title}`)
              warnAfter(warning)
              void navigate(home, { replace: true, state: SAVED })
            },
            onError: failed('delete it')
          })
        }
        onClose={() => setIsDeleting(false)}
      >
        {boat === id
          ? `The boat uses it, so the boat goes back to ${nameOf(DEFAULT_PRESET, list)}. Anyone who chose it goes back to the boat’s units too.`
          : 'Anyone who chose it goes back to the boat’s units.'}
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

function Units({
  preset,
  definitions,
  canCopy
}: {
  preset: Preset
  definitions?: Record<string, UnitDefinition>
  canCopy: boolean
}) {
  return (
    <>
      {preset.description && <p className="mb-4 px-1 text-muted-foreground">{preset.description}</p>}
      <Section description={canCopy ? 'Built-in presets can’t be changed. Make a copy to change it.' : undefined}>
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
  const nameId = useId()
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
              toast.success('Saved')
              warnAfter(warning)
            },
            onError: failed('save')
          }
        )
      }}
    >
      <LeaveGuard when={isChanged && !save.isPending} />
      <Section>
        <Card>
          <div className="flex flex-col gap-2 px-4 py-3">
            <label htmlFor={nameId} className="text-sm font-medium">
              Name
            </label>
            <Input
              id={nameId}
              value={name}
              aria-invalid={!!problem}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
        </Card>
      </Section>
      <Section title="Units" description="Changes apply to everyone who uses this preset.">
        <Card>
          {shownCategories({ categories }, definitions).map(([category, p]) => (
            <UnitRow
              key={category}
              category={category}
              preference={p}
              definitions={definitions}
              onChange={(next) => change(category, next)}
            />
          ))}
        </Card>
      </Section>
      {isChanged && (
        <SaveBar
          form="preset"
          status={save.isPending ? 'Saving…' : (problem ?? 'Not saved yet')}
          isSaving={save.isPending}
          disabled={!!problem}
          onUndo={() => reset(preset)}
        />
      )}
    </form>
  )
}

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
    <div className="relative flex flex-col gap-2 px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:bg-border @lg:flex-row @lg:items-center">
      <span className="min-w-0 flex-1 text-base leading-snug font-medium">{label}</span>
      <div className="flex gap-2">
        <Choice
          label={`${label} unit`}
          className="w-full @lg:w-56"
          value={preference.targetUnit ?? ''}
          options={unitChoices(preference.baseUnit!, definitions, preference.targetUnit)}
          onChange={(targetUnit) => onChange({ targetUnit })}
        />
        {hasDecimals && (
          <Choice
            label={`${label} decimal places`}
            className="w-28 flex-none"
            value={preference.displayFormat ?? ''}
            options={[['', 'Any'], ...DECIMALS.map((format, places): [string, string] => [format, EXAMPLES[places]!])]}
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
  onChange
}: {
  label: string
  value: string
  options: [string, string][]
  className?: string
  onChange: (next: string) => void
}) {
  return (
    <Select items={Object.fromEntries(options)} value={value} onValueChange={(next) => onChange(next ?? '')}>
      <SelectTrigger aria-label={label} className={className}>
        <SelectValue />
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
