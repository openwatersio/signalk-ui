import { createSchemaUtils, deepEquals, type RJSFSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'

/** A plugin's schema, made usable as a form. Plugins often leave out that their settings are an object. */
export const asObject = (schema: RJSFSchema = {}): RJSFSchema => repaired({ ...schema, type: 'object' })

/**
 * Works around what would leave a form that nobody could save or that saves what nobody set:
 *
 * - a required setting that isn't described, and a list of choices with nothing in it, such as devices a plugin only
 *   finds once it's running
 * - a menu whose choices are constants and that has no type, as TypeBox writes one, which RJSF has no field for
 * - a default of null, which the standard admin UI takes as no default. Filled in, it would be saved for a heading, and
 *   would stop a number from being saved at all. A setting keeps it only where it is required and can be null, since
 *   nothing else could be put there.
 *
 * Only the schema is changed. What it holds as data, such as a default, stays as the plugin wrote it.
 */
function repaired<T>(node: T): T {
  if (Array.isArray(node)) return node.map(repaired) as T
  if (!isObject(node)) return node
  const result: Record<string, unknown> = Object.fromEntries(
    Object.entries(node)
      .filter(([key, value]) => !(CHOICES.has(key) && Array.isArray(value) && !value.length))
      .filter(([key, value]) => !(key === 'default' && value === null && !allowsNull(node)))
      .map(([key, value]) => [key, DATA.has(key) ? value : NAMED.has(key) ? named(value) : repaired(value)])
  )
  if (isObject(node.properties) && Array.isArray(node.required))
    result.required = node.required.filter((name) => describes(node, String(name)))
  if (isObject(result.properties)) {
    const required = requiredBy(result)
    result.properties = Object.fromEntries(
      Object.entries(result.properties).map(([name, setting]) => {
        if (!isObject(setting) || setting.default !== null) return [name, setting]
        if (required.includes(name) && allowsNull(setting)) return [name, setting]
        const { default: _, ...rest } = setting
        return [name, rest]
      })
    )
  }
  const type = result.type === undefined && constantsType(result.oneOf ?? result.anyOf)
  if (type) result.type = type
  return result as T
}

const CHOICES = new Set(['enum', 'oneOf', 'anyOf'])
/** Keywords that hold data, not a schema. */
const DATA = new Set(['default', 'const', 'examples', 'enum'])
/** Keywords that hold schemas by name, where a name can be the same as a keyword. */
const NAMED = new Set(['properties', 'patternProperties', 'definitions', '$defs', 'dependencies', 'dependentSchemas'])

const named = (schemas: unknown) =>
  isObject(schemas)
    ? Object.fromEntries(Object.entries(schemas).map(([name, schema]) => [name, repaired(schema)]))
    : repaired(schemas)

/** The settings a schema requires, in itself or in one of the alternatives and conditions it holds. */
function requiredBy(schema: Record<string, unknown>): unknown[] {
  const own = Array.isArray(schema.required) ? (schema.required as unknown[]) : []
  const held = BRANCHES.flatMap((key) => schema[key]).filter(isObject)
  return [...own, ...held.flatMap(requiredBy)]
}

const BRANCHES = ['allOf', 'anyOf', 'oneOf', 'if', 'then', 'else']

/** Whether null is a value the setting can have. One that says nothing about its type can have any. */
function allowsNull(schema: Record<string, unknown>): boolean {
  const { type, nullable, enum: values, anyOf, oneOf } = schema
  if ('const' in schema) return schema.const === null
  if (Array.isArray(values)) return values.includes(null)
  if (type !== undefined) return type === 'null' || nullable === true || (Array.isArray(type) && type.includes('null'))
  const choices = anyOf ?? oneOf
  return !Array.isArray(choices) || choices.some((choice) => !isObject(choice) || allowsNull(choice))
}

/** The one type that every choice's constant has. */
function constantsType(choices: unknown) {
  if (!Array.isArray(choices) || !choices.length || !choices.every((choice) => isObject(choice) && 'const' in choice))
    return undefined
  const types = new Set(choices.map((choice: { const: unknown }) => typeof choice.const))
  const [type] = types
  return types.size === 1 && (type === 'string' || type === 'number' || type === 'boolean') ? type : undefined
}

/** Looks everywhere below, because a setting can be described in one of several alternatives. */
const describes = (node: unknown, name: string): boolean =>
  !!node &&
  typeof node === 'object' &&
  ((isObject(node) && isObject(node.properties) && name in node.properties) ||
    Object.values(node).some((child) => describes(child, name)))

/**
 * How a form of our own fills in defaults: a menu of titled choices has none unless its schema gives one. RJSF would
 * take the first choice, which then gets saved though nobody chose it. A setting that can only ever be one value still
 * starts as that value. A plugin's form is left as RJSF has it, which is what the standard admin UI gives the plugin.
 */
const OWN_DEFAULTS = { constAsDefaults: 'skipOneOf' } as const
export const defaultsFor = (isPlugin: boolean) => (isPlugin ? undefined : OWN_DEFAULTS)

/** Far more than settings are nested. */
const MOST_PASSES = 10

/** The saved settings with the schema's defaults filled in. Settings the schema doesn't mention are kept. */
export function withDefaults(schema: RJSFSchema, configuration: unknown, isPlugin = false): Record<string, unknown> {
  const utils = createSchemaUtils(validator, schema, defaultsFor(isPlugin))
  // A default can bring up more settings with defaults of their own, and each pass goes one step further.
  let filled: unknown = configuration ?? {}
  for (let pass = 0; pass < MOST_PASSES; pass++) {
    const before = filled
    filled = utils.getDefaultFormState(schema, before)
    if (deepEquals(before, filled)) break
  }
  return (withLists(schema, filled) ?? {}) as Record<string, unknown>

  /** The standard admin UI gives plugins an empty list rather than nothing, and many would crash without it. */
  function withLists(given: RJSFSchema, value: unknown): unknown {
    const { type, properties, items } = utils.retrieveSchema(given, value)
    if (type === 'array') {
      if (value === undefined) return []
      if (!Array.isArray(value) || !items || typeof items !== 'object' || Array.isArray(items)) return value
      return value.map((item) => withLists(items, item))
    }
    if (!properties || (value !== undefined && !isObject(value))) return value
    const result = { ...value }
    for (const [name, property] of Object.entries(properties)) {
      if (typeof property !== 'object') continue
      const child = withLists(property, result[name])
      if (child !== undefined) result[name] = child
    }
    return value === undefined && !Object.keys(result).length ? undefined : result
  }
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value)

export function startingConfiguration(given?: RJSFSchema) {
  const schema = asObject(given)
  const configuration = withDefaults(schema, {}, true)
  return { configuration, isComplete: validator.isValid(schema, configuration, schema) }
}
