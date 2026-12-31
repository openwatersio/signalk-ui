import type { Size } from '@/home/model'
import { saidOf, shareOf, type SlotData, type State } from './slots'

/**
 * A widget's body, as data: a tree of parts from a closed list, which each renderer draws its own way. See "A tree
 * of primitives" in docs/specs/widgets.md. A body read from a plugin or from storage can hold anything, so every
 * field is checked where it is used and a part this version doesn't know is drawn as an empty box.
 */
export interface Part {
  is: string
  /** The sizes this alternative is for, when a body is a list of them. */
  sizes?: Size[]
  /** How much of a stack's room it takes beside its siblings. Text takes what it needs by default. */
  grow?: number
  [field: string]: unknown
}

export type Body = Part | Part[]

/** Something a field can hold in place of a literal: a slot's text or value, an option, or one of a few sums. */
export type Operation = Record<string, unknown>

/** The color roles a widget can ask for. It never names a color itself. */
export const ROLES = ['text', 'muted', 'accent', 'nominal', 'alert', 'warn', 'alarm', 'emergency'] as const
export type Role = (typeof ROLES)[number]

export interface Scope {
  slots: Record<string, SlotData | undefined>
  options: Record<string, unknown>
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export const isPart = (value: unknown): value is Part => isRecord(value) && typeof value.is === 'string'

/** The alternative of a body that is drawn at a size: the first made for it, or the first made for every size. */
export function partFor(body: unknown, size: Size): Part | undefined {
  if (!Array.isArray(body)) return isPart(body) ? body : undefined
  return body.filter(isPart).find((part) => !Array.isArray(part.sizes) || part.sizes.includes(size))
}

const pair = (value: unknown): [number, number] | undefined =>
  Array.isArray(value) && value.length === 2 && value.every((each) => typeof each === 'number' && Number.isFinite(each))
    ? (value as [number, number])
    : undefined

const roleOf = (state: State): Role => (state === 'normal' ? 'text' : state)

/**
 * What a field comes to: a literal as it is, or the answer to an operation. There is no expression language, only
 * the operations in docs/specs/widgets.md. One that can't be answered, or isn't known, comes to nothing.
 */
export function resolve(field: unknown, scope: Scope): string | number | boolean | undefined {
  if (typeof field === 'string' || typeof field === 'number' || typeof field === 'boolean') return field
  if (!isRecord(field)) return undefined
  if ('when' in field) return resolve(resolve(field.when, scope) ? field.then : field.else, scope)
  if (Array.isArray(field.join)) return field.join.map((each) => resolve(each, scope) ?? '').join('')
  if (typeof field.option === 'string') {
    const value = scope.options[field.option]
    return typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' ? value : undefined
  }
  if (typeof field.slot !== 'string') return undefined
  const slot = scope.slots[field.slot]
  if (!slot) return undefined
  if (field.map === 'zone') return roleOf(slot.state)
  const { value } = slot
  for (const [test, passes] of [
    ['above', (limit: number) => value !== undefined && value > limit],
    ['below', (limit: number) => value !== undefined && value < limit],
    ['equals', (limit: number) => value === limit]
  ] as const)
    if (typeof field[test] === 'number') return passes(field[test])
  const to = pair(field.to)
  if (field.map === 'scale' && slot.scale && to) {
    const share = shareOf(slot)
    return share === undefined ? undefined : to[0] + share * (to[1] - to[0])
  }
  const from = pair(field.from)
  if (from && to) {
    if (value === undefined || from[1] === from[0]) return undefined
    // Held to the ends, so a value past its range never draws past the dial.
    const share = Math.max(0, Math.min(1, (value - from[0]) / (from[1] - from[0])))
    return to[0] + share * (to[1] - to[0])
  }
  if (field.raw === true) return value
  return value === undefined ? slot.text : saidOf(slot)
}

/** A field as words, for the parts that show them. */
export const textOf = (field: unknown, scope: Scope) => {
  const value = resolve(field, scope)
  return value === undefined || typeof value === 'boolean' ? '' : String(value)
}

/** A field as one of the color roles, or nothing when it names something else. */
export const roleFor = (field: unknown, scope: Scope): Role | undefined => {
  const value = resolve(field, scope)
  return ROLES.includes(value as Role) ? (value as Role) : undefined
}

/** Every slot a body draws from, so the host knows what to read for it. */
export function slotsIn(body: unknown): string[] {
  const found = new Set<string>()
  const walk = (value: unknown) => {
    if (Array.isArray(value)) return value.forEach(walk)
    if (!isRecord(value)) return
    // An operation names its slot in `slot`. A part names the slot it shows in `value`, and the whole it is of in `of`.
    if (typeof value.slot === 'string') found.add(value.slot)
    if (typeof value.is === 'string' && typeof value.value === 'string') found.add(value.value)
    if (typeof value.is === 'string' && typeof value.of === 'string') found.add(value.of)
    // A graph and its key name the slots of its further lines.
    if ((value.is === 'graph' || value.is === 'keys') && Array.isArray(value.lines))
      for (const line of value.lines) if (typeof line === 'string') found.add(line)
    Object.values(value).forEach(walk)
  }
  walk(body)
  return [...found]
}
