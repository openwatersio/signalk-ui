import type { Meta } from '@/data/model'
import type { Size } from '@/home/model'
import type { Field } from './fields'
import type { Body } from './tree'

/** What a slot measures, which narrows the paths offered for it. */
export type Kind = 'number' | 'ratio' | 'boolean'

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
  /** Whether it draws the value on a dial, where an angle's zero can be at the top or the bottom. */
  dial?: boolean
  /** The slot's path below the widget's device, such as `capacity.stateOfCharge`. Someone picks the device and the slots follow. */
  under?: string
  /** Set for a line of a graph: how far back the graph goes, in seconds, unless someone chooses. */
  span?: number
  /** For a line of a graph, the aggregate it draws unless someone chooses. */
  method?: Method
  /** For a further line of a graph, the slot of its first line, whose axis and unit it shares. */
  with?: string
}

/** The History API's aggregates a line of a graph can draw: what each stretch of time comes to. */
export const METHODS = ['average', 'min', 'max'] as const
export type Method = (typeof METHODS)[number]

/** How far back a graph can go, in seconds: an hour, six, a day and a week. */
export const SPANS = [3600, 21_600, 86_400, 604_800] as const

/** What a widget about one device is about: where such devices are found, and what one is called. */
export interface DeviceDef {
  /** What the settings call it. */
  title: string
  /** Where they are, with `*` for each part of the path that tells one from another. */
  each: string
  /** What one is, said after its own name: "House battery". */
  noun: string
  /** A made-up one's name, which the type is drawn with where it is offered. */
  sample: string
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
 * What a kind of widget is: what it needs, what can be set, the sizes it comes in and how it is drawn. See
 * docs/specs/widgets.md for the whole format.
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
  /** Set for a widget about one device, whose slots are paths under it. */
  device?: DeviceDef
  slots: Record<string, SlotDef>
  /** What it shows, for the host to lay out at each size. */
  fields?: Field[]
  /** How it is drawn, as a tree of parts, for a type that isn't made of fields. */
  body?: Body
  options?: { type: 'object'; properties: Record<string, OptionDef> }
  /** A made-up value for each slot, which the type is drawn with where it is offered. */
  preview: Record<string, Sample>
}

/** What a slot could hold: a value in the unit it is stored in, and the metadata a boat would give it. */
export interface Sample {
  name: string
  value: number | boolean
  meta?: Meta
  /** A made-up past for a graph, oldest first and ending at the value. */
  history?: number[]
}
