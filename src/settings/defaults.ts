import { createSchemaUtils, type RJSFSchema } from '@rjsf/utils'
import validator from '@rjsf/validator-ajv8'

/** Plugins often leave out that their settings are an object. */
export const asObject = (schema: RJSFSchema = {}): RJSFSchema => ({ ...schema, type: 'object' })

/** The saved settings with the schema's defaults filled in. Settings the schema doesn't mention are kept. */
export function withDefaults(schema: RJSFSchema, configuration: unknown): Record<string, unknown> {
  return (createSchemaUtils(validator, schema).getDefaultFormState(schema, configuration ?? {}) ?? {}) as Record<
    string,
    unknown
  >
}

export function startingConfiguration(given?: RJSFSchema) {
  const schema = asObject(given)
  const configuration = withDefaults(schema, {})
  return { configuration, isComplete: validator.isValid(schema, configuration, schema) }
}
