import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { cn } from 'cn'
import { ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react'
import { Card, Row } from '@/components/Card'
import { EditableSelect } from '@/components/EditableSelect'
import { BARE, Line } from '@/components/Line'
import { Message } from '@/components/Message'
import { SearchField } from '@/components/SearchField'
import { Sheet } from '@/components/Sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { isAngle } from '@/data/angles'
import { Reading } from '@/components/Reading'
import { groupName, groupOf, itemName, matches, type Item } from '@/data/model'
import { convert } from '@/data/units'
import type { Size, SlotChoice, WidgetItem } from '@/home/model'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { typeOf } from './catalog'
import {
  candidates,
  changeChoice,
  choiceFor,
  choiceOf,
  deviceName,
  devicesOf,
  directionOf,
  displayOf,
  isSetUp,
  optionsOf,
  rootOf,
  sampleOf,
  sharesUnit,
  sizeOf,
  slotData,
  unitsFor,
  type Context
} from './slots'
import { SPANS, type Direction, type OptionDef, type SlotDef, type WidgetType } from './types'
import { Preview } from './Widget'

export const SIZE_NAMES: Record<Size, string> = { '1x1': 'Small', '2x1': 'Wide', '1x2': 'Tall', '2x2': 'Large' }

interface WidgetSettingsProps {
  /** The widget to set up. Nothing closes the sheet. */
  item?: WidgetItem
  isNew?: boolean
  context: Context
  items: readonly Item[]
  onSave: (item: WidgetItem) => void
  onClose: () => void
  /** Back to choosing a kind of widget, for one that isn't on Home yet. */
  onBack?: () => void
}

/** Everything a person can choose about one widget. Nothing changes on Home until Save. */
export function WidgetSettings({ item, ...props }: WidgetSettingsProps) {
  return (
    <Sheet label="Widget settings" open={!!item} onOpenChange={(open) => !open && props.onClose()}>
      {/* A new form for each widget, so nothing typed for one shows for the next. */}
      {item && <Form key={item.id} item={item} {...props} />}
    </Sheet>
  )
}

/**
 * Whether a level or dial has a value and no range to draw it against, and so draws nothing. A value the boat hasn't
 * reported yet isn't counted: its own range comes with it, and until then nobody can tell.
 */
const lacksRange = (item: WidgetItem, context: Context) =>
  Object.entries(typeOf(item.widget)?.slots ?? {}).some(([name, slot]) => {
    const choice = choiceFor(item, typeOf(item.widget), name)
    return (
      slot.scaled &&
      !!choice &&
      context.byPath.has(choice.path) &&
      !slotData(choice, context, { isDial: slot.dial }).scale
    )
  })

interface SettingsBarProps {
  title: string
  isNew?: boolean
  canSave: boolean
  onClose: () => void
  onBack?: () => void
}

/** The top of a widget's settings: the way out, what kind it is, and the button that saves them. */
export function SettingsBar({ title, isNew, canSave, onClose, onBack }: SettingsBarProps) {
  return (
    <div className="flex flex-none items-center justify-between gap-2 p-3">
      {/* A new widget came from the gallery, and the way back to it is how its kind is changed. */}
      {isNew && onBack ? (
        <Button type="button" variant="ghost" onClick={onBack}>
          <ChevronLeft className="size-5" />
          Widgets
        </Button>
      ) : (
        <Button type="button" variant="ghost" onClick={onClose}>
          Cancel
        </Button>
      )}
      <h2 className="truncate text-base font-semibold">{title}</h2>
      <Button type="submit" disabled={!canSave}>
        {isNew ? 'Add' : 'Save'}
      </Button>
    </div>
  )
}

/**
 * The widget at every size it comes in, as it will show, with the chosen one marked. Too many for one row are paired:
 * two to a row, so sizes of one width are over each other and sizes of one height are side by side.
 */
export function Sizes({ isPaired, children }: { isPaired?: boolean; children: ReactNode }) {
  return (
    <div
      role="group"
      aria-label="Size"
      className={cn(
        'items-end justify-center gap-2 rounded-xl bg-muted/50 p-3',
        isPaired ? 'grid grid-cols-[auto_auto] justify-items-center' : 'flex flex-wrap'
      )}
    >
      {children}
    </div>
  )
}

interface SizeButtonProps {
  name: string
  isChosen: boolean
  isDisabled?: boolean
  onChoose: () => void
  /** A picture of the widget at this size. */
  children: ReactNode
}

export function SizeButton({ name, isChosen, isDisabled, onChoose, children }: SizeButtonProps) {
  return (
    <button
      type="button"
      aria-label={name}
      aria-pressed={isChosen}
      disabled={isDisabled}
      onClick={onChoose}
      className={cn(
        'group flex flex-col items-center gap-1 rounded-2xl p-1 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
        'opacity-60 hover:opacity-100 disabled:opacity-30 aria-pressed:text-foreground aria-pressed:opacity-100'
      )}
    >
      {/* Only the picture is marked, so the names of all of them are in the same place. */}
      <span className="rounded-2xl p-1.5 group-aria-pressed:bg-muted group-aria-pressed:ring-2 group-aria-pressed:ring-primary">
        {children}
      </span>
      {name}
    </button>
  )
}

function Form({ item, isNew, context, items, onSave, onClose, onBack }: WidgetSettingsProps & { item: WidgetItem }) {
  const [draft, setDraft] = useState(item)
  // The slot a path is being chosen for.
  const [choosing, setChoosing] = useState<string>()
  const [hasProblem, setHasProblem] = useState(false)
  // What the Advanced button last asked for. Until it is touched, Advanced is open when it has had a reason to be.
  const [asked, setAsked] = useState<boolean>()
  // A reason is something already set there, so a choice made earlier isn't hidden, or a widget with no range to
  // draw against. Once there has been one it is kept: closing as the range became valid would take the field away
  // in the middle of typing it. The range is looked at on every draw, since a value's own can arrive after the form.
  const [hadReason, setHadReason] = useState(
    () =>
      // How far back a graph goes and which way it runs are set above Advanced.
      Object.entries(optionsOf(item)).some(
        ([name, value]) => name !== 'span' && name !== 'direction' && value !== undefined
      ) ||
      Object.keys(typeOf(item.widget)?.slots ?? {}).some((name) =>
        Object.keys(choiceOf(item, name) ?? {}).some((key) => key !== 'path')
      )
  )
  const needsRange = lacksRange(draft, context)
  if (needsRange && !hadReason) setHadReason(true)
  const isAdvanced = asked ?? (hadReason || needsRange)
  const type = typeOf(draft.widget)
  if (!type)
    return (
      <Message title="This kind of widget isn’t available here" action={<Button onClick={onClose}>Close</Button>} />
    )
  const size = sizeOf(draft, type)
  const setOption = (name: string, value: unknown) => {
    const options = { ...draft.options, [name]: value }
    // Only what someone chose is saved, so an option put back to its default is taken out.
    if (value === undefined || value === '') delete options[name]
    setDraft({ ...draft, options })
  }
  const device = type.device
  const root = rootOf(draft)
  if (choosing === DEVICE && device)
    return (
      <DevicePicker
        type={type}
        items={items}
        context={context}
        chosen={root}
        onBack={() => setChoosing(undefined)}
        onChoose={(next) => {
          // What was set for one device's values means nothing for another's.
          const { paths: _, ...rest } = draft
          setDraft({ ...rest, root: next })
          if (lacksRange({ ...rest, root: next }, context)) setAsked(undefined)
          setChoosing(undefined)
        }}
      />
    )
  const slot = choosing && type.slots[choosing]
  const others = Object.keys(type.slots).flatMap((name) =>
    name === choosing ? [] : (choiceOf(draft, name)?.path ?? [])
  )
  if (choosing && slot)
    return (
      <PathPicker
        slot={slot}
        // A value has one line, so the ones the graph has aren't offered again.
        items={slot.with ? items.filter(({ path }) => !others.includes(path)) : items}
        // A further line of a graph is on the first one's axis.
        like={slot.with ? context.byPath.get(choiceOf(draft, slot.with)?.path ?? '') : undefined}
        chosen={choiceOf(draft, choosing)?.path}
        onBack={() => setChoosing(undefined)}
        onChoose={(path) => {
          // A unit, range or source chosen for one path means nothing for another.
          // What is saved for the other slots stays as it is, whatever it holds.
          // A graph's further lines are on its own value's axis. One in another unit has no place on it, and one of the
          // value chosen now would be drawn twice.
          const kept = Object.entries(draft.paths ?? {}).filter(([name]) => {
            const other = type.slots[name]?.with === choosing ? choiceOf(draft, name)?.path : undefined
            return !other || (other !== path && sharesUnit(context, other, path))
          })
          const next = {
            ...draft,
            paths: { ...Object.fromEntries(kept), [choosing]: { path } }
          }
          setDraft(next)
          // A new value with nothing to draw against opens Advanced again, even after it was closed.
          if (lacksRange(next, context)) setAsked(undefined)
          setChoosing(undefined)
        }}
      />
    )
  // Until a value is chosen the sizes are shown with the type's sample, which says more than an empty tile.
  const shown = isSetUp(draft, type) ? { item: draft, context } : sampleOf(type)
  // A device's values are found under it. Only the ones drawn against a range have anything to set.
  const slots = Object.entries(type.slots).filter(
    ([name, each]) => !device || (each.scaled && context.byPath.has(choiceFor(draft, type, name)?.path ?? ''))
  )
  // The next line a graph can have: the first one nothing is chosen for, once the graph has its own value.
  const nextLine = slots.find(([name, each]) => each.with && !choiceOf(draft, name) && choiceOf(draft, each.with))?.[0]
  const nameAt = (path: string) => itemName(context.byPath.get(path) ?? { path })
  const [graph, { span } = {}] = slots.find(([, each]) => each.span) ?? []
  const direction = directionOf(draft, size, !!graph && slotData(choiceOf(shown.item, graph), shown.context).isSided)
  /** A name chosen from the list or written by hand. Only one of the two is kept, and an automatic name leaves nothing. */
  const setName = (key: 'name' | 'label', next?: string) => {
    const { name: _, label: __, ...options } = draft.options ?? {}
    setDraft({ ...draft, options: next ? { ...options, [key]: next } : options })
  }
  /** A change to how one slot is shown. A device's slot is then kept by its path, as one chosen by hand is. */
  const changeSlot = (name: string, change: Partial<SlotChoice>) => {
    const path = choiceFor(draft, type, name)?.path
    setDraft(changeChoice(draft, name, device && path ? { path, ...change } : change))
  }
  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault()
        onSave(draft)
      }}
    >
      <SettingsBar
        title={type.name}
        isNew={isNew}
        canSave={isSetUp(draft, type) && !hasProblem}
        onClose={onClose}
        onBack={onBack}
      />
      {/* Outside what scrolls, so a change further down the form can be seen as it is made. */}
      <div className="flex-none border-t px-4 pt-4 pb-3">
        <Sizes isPaired={type.sizes.length > 3}>
          {type.sizes.map((each) => (
            <SizeButton
              key={each}
              name={SIZE_NAMES[each]}
              isChosen={size === each}
              onChoose={() => setDraft({ ...draft, size: each })}
            >
              <Preview {...shown} size={each} scale={type.sizes.length > 2 ? 0.55 : 0.7} />
            </SizeButton>
          ))}
        </Sizes>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Card className="divide-y">
          {device ? (
            <Chooser
              title={device.title}
              line={
                root
                  ? `${deviceName(root, device, context.byPath)} · ${root}`
                  : `Which ${device.title.toLowerCase()} the widget shows`
              }
              onChoose={() => setChoosing(DEVICE)}
            />
          ) : (
            // A graph's further lines are there once they are added.
            slots
              .filter(([name, each]) => !each.with || choiceOf(draft, name))
              .map(([name, each]) => (
                <div key={name} className="flex items-center">
                  <div className="min-w-0 flex-1">
                    <SlotFields
                      part="value"
                      slot={each}
                      choice={choiceOf(draft, name)}
                      context={context}
                      onChoose={() => setChoosing(name)}
                      onChange={(change) => changeSlot(name, change)}
                      onProblem={setHasProblem}
                    />
                  </div>
                  {each.with && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="mr-2"
                      aria-label={`Remove ${nameAt(choiceOf(draft, name)!.path)}`}
                      title="Remove"
                      onClick={() => {
                        const { [name]: _, ...paths } = draft.paths ?? {}
                        setDraft({ ...draft, paths })
                      }}
                    >
                      <X />
                    </Button>
                  )}
                </div>
              ))
          )}
          {nextLine && (
            <button
              type="button"
              onClick={() => setChoosing(nextLine)}
              className="flex min-h-14 w-full items-center px-4 py-3 text-left font-medium text-primary outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
            >
              Add value
            </button>
          )}
          {span !== undefined && (
            <Line label={SPAN}>
              {(id) => (
                <Choice
                  id={id}
                  value={String(optionsOf(draft).span ?? span)}
                  options={SPANS.map((seconds): [string, string] => [String(seconds), SPAN_NAMES[seconds]])}
                  onChange={(next) => setOption('span', Number(next) === span ? undefined : Number(next))}
                />
              )}
            </Line>
          )}
          {span !== undefined && (
            <div role="group" aria-label={DIRECTION} className="flex items-center justify-between gap-3 py-2 pr-2 pl-4">
              <span aria-hidden className="font-medium">
                {DIRECTION}
              </span>
              <span className="flex gap-1">
                {(['horizontal', 'vertical'] satisfies Direction[]).map((each) => (
                  <SizeButton
                    key={each}
                    name={DIRECTION_NAMES[each]}
                    isChosen={each === direction}
                    onChoose={() => setOption('direction', each)}
                  >
                    <Preview
                      context={shown.context}
                      item={{ ...shown.item, options: { ...shown.item.options, direction: each } }}
                      size={size}
                      scale={0.45}
                    />
                  </SizeButton>
                ))}
              </span>
            </div>
          )}
        </Card>
        {/* A value's own settings in Data already say how to show it, so most widgets need nothing below here. */}
        <button
          type="button"
          aria-expanded={isAdvanced}
          onClick={() => setAsked(!isAdvanced)}
          className="mt-4 flex min-h-11 w-full items-center justify-between rounded-lg px-1 text-[17px] font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Advanced
          <ChevronDown
            className={cn('size-5 text-muted-foreground transition-transform', isAdvanced && 'rotate-180')}
          />
        </button>
        {isAdvanced && (
          <Card className="mt-1 divide-y">
            {/* A graph's further lines are on the first one's axis, in its unit. */}
            {slots
              .filter(([, each]) => !each.with)
              .map(([name, each]) => (
                <SlotFields
                  key={name}
                  part="more"
                  slot={each}
                  // A device shows several values, so each one's settings say which they are for.
                  heading={device ? each.title : undefined}
                  choice={choiceFor(draft, type, name)}
                  context={context}
                  onChoose={() => setChoosing(name)}
                  onChange={(change) => changeSlot(name, change)}
                  onProblem={setHasProblem}
                />
              ))}
            <Line label="Name">
              {(id) => (
                <EditableSelect
                  id={id}
                  value={optionsOf(draft).name ?? SAME}
                  options={[
                    [SAME, 'Automatic'],
                    // A device's name has one length.
                    ...(device
                      ? []
                      : ([
                          ['short', 'Short'],
                          ['full', 'Full']
                        ] as [string, string][]))
                  ]}
                  text={optionsOf(draft).label ?? ''}
                  onChoose={(next) => setName('name', next === SAME ? undefined : next)}
                  // Spaces alone would leave the widget with no name to see.
                  onWrite={(words) => setName('label', words.trim() && words)}
                />
              )}
            </Line>
            {Object.entries(type.options?.properties ?? {}).map(([name, option]) => (
              <OptionField
                key={name}
                option={option}
                value={draft.options?.[name]}
                onChange={(v) => setOption(name, v)}
              />
            ))}
          </Card>
        )}
      </div>
    </form>
  )
}

interface ChoiceProps {
  id: string
  value: string
  options: [string, string][]
  onChange: (value: string) => void
}

function Choice({ id, value, options, onChange }: ChoiceProps) {
  return (
    <Select items={Object.fromEntries(options)} value={value} onValueChange={(next) => onChange(next ?? '')}>
      <SelectTrigger id={id} className={cn(BARE, 'max-w-full gap-2 text-muted-foreground')}>
        <SelectValue />
      </SelectTrigger>
      {/* The row's control is only as wide as its words, and the list needs room for the longest choice. */}
      <SelectContent align="end" className="w-auto min-w-56">
        {options.map(([option, title]) => (
          <SelectItem key={option} value={option}>
            {title}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}

const SPAN = 'Time range'
const DIRECTION = 'Orientation'
const DIRECTION_NAMES: Record<Direction, string> = { horizontal: 'Horizontal', vertical: 'Vertical' }
const SPAN_NAMES: Record<(typeof SPANS)[number], string> = {
  300: '5 min',
  900: '15 min',
  3600: '1 h',
  28800: '8 h',
  86400: '24 h',
  604800: '7 d'
}

// A select can't hold an empty value, so this stands for "whatever it would be anyway".
const SAME = '-'
// What is being chosen when it is the widget's device and not one of its slots, which are named by their type.
const DEVICE = '\u0000device'

/** A row that leads to choosing something, and says what is chosen. */
export function Chooser({ title, line, onChoose }: { title: string; line: string; onChoose: () => void }) {
  return (
    <button
      type="button"
      onClick={onChoose}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset"
    >
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{title}</span>
        <span className="mt-0.5 block truncate text-sm text-muted-foreground">{line}</span>
      </span>
      <ChevronRight className="size-5 flex-none text-muted-foreground/70" />
    </button>
  )
}

interface SlotFieldsProps {
  /** The path that fills it, or everything this widget can show differently from the path's own settings. */
  part: 'value' | 'more'
  /** Said above the settings, where the form holds more than one slot's. */
  heading?: string
  slot: SlotDef
  choice?: SlotChoice
  context: Context
  onChoose: () => void
  /** What changed. A part given as undefined goes back to following the path's own settings. */
  onChange: (change: Partial<SlotChoice>) => void
  onProblem: (isWrong: boolean) => void
}

/** One slot: which path fills it, and what this widget shows differently from the path's own settings. */
function SlotFields({ part, heading, slot, choice, context, onChoose, onChange, onProblem }: SlotFieldsProps) {
  const item = choice ? context.byPath.get(choice.path) : undefined
  const set = onChange
  const sources = Object.keys(item?.values ?? {})
  const units = unitsFor(item, context.definitions)
  if (part === 'value')
    return (
      <Chooser
        title={slot.title}
        line={
          choice
            ? // A path can be chosen before the boat reports it, and the tile then waits for it.
              `${itemName(item ?? { path: choice.path })} · ${choice.path}${item ? '' : ' · not reported right now'}`
            : 'What the widget shows'
        }
        onChoose={onChoose}
      />
    )
  return (
    <>
      {heading && <p className="px-4 pt-3 pb-1 text-sm font-medium text-muted-foreground">{heading}</p>}
      {choice && sources.length > 1 && (
        <Line label="Source">
          {(id) => (
            <Choice
              id={id}
              value={choice.source ?? SAME}
              options={[[SAME, 'The preferred one'], ...sources.map((source): [string, string] => [source, source])]}
              onChange={(source) => set({ source: source === SAME ? undefined : source })}
            />
          )}
        </Line>
      )}
      {choice && units.length > 0 && (
        <Line label="Unit">
          {(id) => (
            <Choice
              id={id}
              value={choice.unit ?? SAME}
              options={[[SAME, 'Default'], ...units.map((unit): [string, string] => [unit.name, unit.label])]}
              // A range is kept in the unit the value is stored in, so it survives a change of unit.
              onChange={(unit) => set({ unit: unit === SAME ? undefined : unit })}
            />
          )}
        </Line>
      )}
      {choice && item && slot.scaled && (
        <Range
          // The numbers are typed in the shown unit, so they start again when it changes.
          key={`${choice.path} ${choice.unit}`}
          choice={choice}
          display={displayOf(item, choice, context.definitions)}
          fallback={slotData({ path: choice.path, sides: choice.sides }, context, { isDial: slot.dial }).scale}
          symbol={displayOf(item, choice, context.definitions)?.symbol ?? item.meta?.units}
          stored={item.meta?.units}
          onChange={(scale) => set({ scale })}
          onProblem={onProblem}
        />
      )}
      {choice && isAngle(item?.meta) && (
        <Line label="Port and starboard">
          {(id) => (
            <Choice
              id={id}
              value={choice.sides === undefined ? SAME : choice.sides ? 'on' : 'off'}
              options={[
                [SAME, 'Automatic'],
                ['on', 'On'],
                ['off', 'Off']
              ]}
              onChange={(sides) => set({ sides: sides === SAME ? undefined : sides === 'on' })}
            />
          )}
        </Line>
      )}
      {choice && isAngle(item?.meta) && slot.dial && (
        <Line label="Zero">
          {(id) => (
            <Choice
              id={id}
              value={choice.zero ?? SAME}
              options={[
                [SAME, 'Automatic'],
                ['top', 'At the top'],
                ['bottom', 'At the bottom']
              ]}
              onChange={(zero) => set({ zero: zero === 'top' || zero === 'bottom' ? zero : undefined })}
            />
          )}
        </Line>
      )}
      {choice && !!item?.meta?.zones?.length && (
        <label className="flex min-h-14 items-center justify-between gap-4 px-4 py-2">
          <span className="font-medium">Show its alarm zones</span>
          <Switch checked={!choice.ignoreZones} onCheckedChange={(on) => set({ ignoreZones: on ? undefined : true })} />
        </label>
      )}
    </>
  )
}

interface RangeProps {
  choice: SlotChoice
  display: ReturnType<typeof displayOf>
  /** The range it has when nothing is typed. */
  fallback?: { lower: number; upper: number }
  symbol?: string
  /** The unit the value is stored in. */
  stored?: string
  onChange: (scale?: { lower: number; upper: number }) => void
  /** Whether what is typed can't be saved as it stands. */
  onProblem: (isWrong: boolean) => void
}

const tidy = (value: number) => String(Number(value.toPrecision(6)))

/** The range a bar or gauge covers, typed in the unit it is shown in and kept in the unit it is stored in. */
function Range({ choice, display, fallback, symbol, stored, onChange, onProblem }: RangeProps) {
  const canConvert = !!display?.formula && !!display.inverseFormula
  const toShown = (value: number) => (canConvert ? (convert(value, display.formula!) ?? value) : value)
  const toStored = (value: number) => (canConvert ? (convert(value, display.inverseFormula!) ?? value) : value)
  const [text, setText] = useState(() => ({
    lower: choice.scale ? tidy(toShown(choice.scale.lower)) : '',
    upper: choice.scale ? tidy(toShown(choice.scale.upper)) : ''
  }))
  // A keypad set for a region that writes 1,5 offers no point.
  const read = (typed: string) => (typed.trim() === '' ? NaN : toStored(Number(typed.trim().replace(',', '.'))))
  const rangeOf = (typed: typeof text) => {
    const [lower, upper] = [read(typed.lower), read(typed.upper)]
    return Number.isFinite(lower) && Number.isFinite(upper) && upper > lower ? { lower, upper } : undefined
  }
  const isEmpty = (typed: typeof text) => typed.lower.trim() === '' && typed.upper.trim() === ''
  const change = (next: typeof text) => {
    setText(next)
    const range = rangeOf(next)
    // Half a range isn't saved, and doesn't take away the one saved before it.
    onProblem(!range && !isEmpty(next))
    if (range || isEmpty(next)) onChange(range)
  }
  const isPartial = !isEmpty(text) && !rangeOf(text)
  // What was typed goes with the fields, so a problem in it can't outlast them and leave Save off for no reason.
  useEffect(() => () => onProblem(false), [onProblem])
  // The numbers are typed in the shown unit where they can be turned back, and in the stored one where they can't.
  const unit = canConvert || !display?.formula ? symbol : stored
  return (
    <div role="group" aria-label="Range">
      <div className="flex min-h-14 items-center gap-3 py-2 pr-2 pl-4">
        <span className="flex-1 font-medium">Range{unit ? ` (${unit})` : ''}</span>
        <Input
          aria-label="Range from"
          inputMode="decimal"
          value={text.lower}
          placeholder={fallback ? tidy(toShown(fallback.lower)) : 'From'}
          className="h-9 w-20 text-center"
          onChange={(event) => change({ ...text, lower: event.target.value })}
        />
        <span className="text-sm text-muted-foreground">to</span>
        <Input
          aria-label="Range to"
          inputMode="decimal"
          value={text.upper}
          placeholder={fallback ? tidy(toShown(fallback.upper)) : 'To'}
          className="h-9 w-20 text-center"
          onChange={(event) => change({ ...text, upper: event.target.value })}
        />
      </div>
      {isPartial ? (
        <p className="px-4 pb-3 text-sm text-muted-foreground">
          A range needs both ends, with the second larger than the first.
        </p>
      ) : (
        !fallback &&
        !choice.scale && (
          <p className="px-4 pb-3 text-sm text-muted-foreground">
            This value has no range of its own, and the widget needs one to draw it.
          </p>
        )
      )}
    </div>
  )
}

function OptionField({
  option,
  value,
  onChange
}: {
  option: OptionDef
  value: unknown
  onChange: (value: unknown) => void
}) {
  if (option.type === 'boolean')
    return (
      <label className="flex min-h-14 items-center justify-between gap-4 px-4 py-2">
        <span className="font-medium">{option.title}</span>
        <Switch checked={value === true} onCheckedChange={(on) => onChange(on || undefined)} />
      </label>
    )
  if (option.type === 'integer' && option.minimum !== undefined && option.maximum !== undefined) {
    const numbers = Array.from({ length: option.maximum - option.minimum + 1 }, (_, index) =>
      String(option.minimum! + index)
    )
    return (
      <Line label={option.title}>
        {(id) => (
          <Choice
            id={id}
            value={Number.isInteger(value) ? String(value) : SAME}
            options={[[SAME, 'Automatic'], ...numbers.map((n): [string, string] => [n, n])]}
            onChange={(next) => onChange(next === SAME ? undefined : Number(next))}
          />
        )}
      </Line>
    )
  }
  return (
    <Line label={option.title}>
      {(id) => (
        <Input
          id={id}
          inputMode={option.type === 'integer' ? 'numeric' : undefined}
          className={BARE}
          value={value === undefined ? '' : String(value)}
          onChange={(event) => {
            const text = event.target.value
            if (option.type === 'string') return onChange(text)
            onChange(text.trim() !== '' && Number.isInteger(Number(text)) ? Number(text) : undefined)
          }}
        />
      )}
    </Line>
  )
}

interface DevicePickerProps {
  type: WidgetType
  items: readonly Item[]
  context: Context
  chosen?: string
  onBack: () => void
  onChoose: (root: string) => void
}

/** The boat's devices of the kind a widget is about, to pick one from. */
function DevicePicker({ type, items, context, chosen, onBack, onChoose }: DevicePickerProps) {
  const device = type.device!
  const found = useMemo(() => devicesOf(type, items), [type, items])
  return (
    <>
      <div className="flex flex-none items-center gap-1 p-3 pb-2">
        <Button type="button" variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
          <ChevronLeft />
        </Button>
        <h2 className="truncate text-base font-semibold">{device.title}</h2>
      </div>
      <ul
        aria-label={device.title}
        className="min-h-0 flex-1 overflow-y-auto border-t pb-[env(safe-area-inset-bottom)]"
      >
        {found.length ? (
          found.map((root) => (
            <li key={root} className="border-b border-border/60 last:border-0">
              <button
                type="button"
                aria-current={root === chosen || undefined}
                onClick={() => onChoose(root)}
                className="block w-full text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-current:bg-muted"
              >
                <Row title={deviceName(root, device, context.byPath)} line={root} />
              </button>
            </li>
          ))
        ) : (
          <Message title={`The boat reports no ${device.title.toLowerCase()}`} />
        )}
      </ul>
    </>
  )
}

interface PathPickerProps {
  slot: SlotDef
  items: readonly Item[]
  /** The value whose unit the ones offered share. */
  like?: Item
  chosen?: string
  onBack: () => void
  onChoose: (path: string) => void
}

/** The boat's values that can fill a slot, to search and pick from. */
function PathPicker({ slot, items, like, chosen, onBack, onChoose }: PathPickerProps) {
  const [query, setQuery] = useState('')
  const fitting = useMemo(() => candidates(items, slot, like), [items, slot, like])
  const found = fitting.filter((item) => matches(item, query))
  return (
    <>
      <div className="flex flex-none items-center gap-1 p-3 pb-2">
        <Button type="button" variant="ghost" size="icon" aria-label="Back" onClick={onBack}>
          <ChevronLeft />
        </Button>
        <div className="min-w-0 flex-1">
          <SearchField label={`Search for a ${slot.title.toLowerCase()}`} value={query} onChange={setQuery} />
        </div>
      </div>
      <ul aria-label="Values" className="min-h-0 flex-1 overflow-y-auto border-t pb-[env(safe-area-inset-bottom)]">
        {found.length ? (
          // Enough to choose from without drawing a large boat's every value. Searching finds the rest.
          found.slice(0, 200).map((item) => (
            <li key={item.path} className="border-b border-border/60 last:border-0">
              <button
                type="button"
                aria-current={item.path === chosen || undefined}
                onClick={() => onChoose(item.path)}
                className="block w-full text-left outline-none hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset aria-current:bg-muted"
              >
                <Row
                  title={`${groupName(groupOf(item.path))} › ${itemName(item)}`}
                  line={item.path}
                  end={<Reading value={item.value} meta={item.meta} path={item.path} />}
                />
              </button>
            </li>
          ))
        ) : (
          <Message title={fitting.length ? 'Nothing matches' : 'The boat reports nothing that fits'} />
        )}
      </ul>
    </>
  )
}
