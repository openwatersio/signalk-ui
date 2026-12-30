import { createSchemaUtils, deepEquals, type RJSFSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'

/** A plugin's schema, made usable as a form. Plugins often leave out that their settings are an object. */
export const asObject = (schema: RJSFSchema = {}): RJSFSchema => repaired({ ...schema, type: 'object' })

/**
 * Works around two mistakes that would leave a form nobody could ever save: requiring a setting that isn't described, and
 * a list of choices with nothing in it, such as devices a plugin only finds once it's running.
 */
function repaired<T>(node: T): T {
  if (Array.isArray(node)) return node.map(repaired) as T
  if (!isObject(node)) return node
  const result: Record<string, unknown> = Object.fromEntries(
    Object.entries(node)
      .filter(([key, value]) => !(CHOICES.has(key) && Array.isArray(value) && !value.length))
      .map(([key, value]) => [key, repaired(value)])
  )
  if (isObject(node.properties) && Array.isArray(node.required))
    result.required = node.required.filter((name) => describes(node, String(name)))
  return result as T
}

const CHOICES = new Set(['enum', 'oneOf', 'anyOf'])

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
