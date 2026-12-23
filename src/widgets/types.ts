import type { Meta } from '@/data/model'
import type { Size } from '@/home/model'

/** What a slot measures, which narrows the paths offered for it. */
export type Kind = 'number' | 'ratio'

export interface SlotDef {
  /** What the settings call it. */
  title: string
  kind: Kind
  /** Without it the widget shows as not set up. */
  required?: boolean
  /** Paths offered first, where `*` stands for one part of a path. */
  suggest?: string | string[]
  /** Whether the widget draws the value against a range, and so needs one. */
  scaled?: boolean
}

/** The most decimal places a widget shows, in the settings and in what is read from them. */
export const MAX_DECIMALS = 3

/** One setting, in the part of JSON Schema the settings form understands. */
export interface OptionDef {
  type: 'string' | 'integer' | 'boolean'
  title: string
  minimum?: number
  maximum?: number
}

/**
 * What a kind of widget is: what it needs, what can be set, and the sizes it comes in. How it is drawn is in
 * `Widget.tsx` for the types built into this UI. See docs/specs/widgets.md for the whole format.
 */
export interface WidgetType {
  /** The version of the widget format it is written for. */
  widgets: 1
  id: string
  name: string
  description: string
  category: string
  sizes: Size[]
  defaultSize: Size
  slots: Record<string, SlotDef>
  options?: { type: 'object'; properties: Record<string, OptionDef> }
  /** A made-up value for each slot, which the type is drawn with where it is offered. */
  preview: Record<string, Sample>
}

/** What a slot could hold: a value in the unit it is stored in, and the metadata a boat would give it. */
export interface Sample {
  name: string
  value: number
  meta?: Meta
}
