import { createSchemaUtils, type RJSFSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'

/** Plugins often leave out that their settings are an object. */
export const asObject = (schema: RJSFSchema = {}): RJSFSchema => ({ ...schema, type: 'object' })

/** The saved settings with the schema's defaults filled in. Settings the schema doesn't mention are kept. */
export function withDefaults(schema: RJSFSchema, configuration: unknown): Record<string, unknown> {
  const utils = createSchemaUtils(validator, schema)
  const filled: unknown = utils.getDefaultFormState(schema, configuration ?? {})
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
  const configuration = withDefaults(schema, {})
  return { configuration, isComplete: validator.isValid(schema, configuration, schema) }
}
