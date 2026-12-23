import { getUiOptions, type ErrorTransformer, type RJSFSchema, type UiSchema } from '@rjsf/utils'

const asSchema = (s: unknown) => (s && typeof s === 'object' ? (s as RJSFSchema) : {})
const typeOf = (schema: RJSFSchema) =>
  Array.isArray(schema.type) ? schema.type.find((t) => t !== 'null') : schema.type

/** A group of settings rather than a single one. A list of choices to tick is a single setting. */
export function isGroup(schema: RJSFSchema) {
  const type = typeOf(schema) ?? (schema.properties ? 'object' : undefined)
  return type === 'object' || (type === 'array' && !(schema.uniqueItems && asSchema(schema.items).enum))
}

/** How many single settings a form has, counting a list's item once. */
export function countFields(schema: RJSFSchema): number {
  if (schema.properties)
    return Object.values(schema.properties).reduce((sum, child) => sum + countFields(asSchema(child)), 0)
  if (schema.items && !Array.isArray(schema.items)) return countFields(asSchema(schema.items))
  return 1
}

export const titleOf = (name: string, schema: RJSFSchema, uiSchema?: UiSchema) =>
  getUiOptions(uiSchema).title ?? schema.title ?? name

/** Whether a setting, or anything inside it, mentions every word. */
export function mentions(name: string, schema: RJSFSchema, find: string) {
  const text = textOf(name, schema).toLowerCase()
  return find
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word))
}

function textOf(name: string, schema: RJSFSchema): string {
  const children = Object.entries(schema.properties ?? {}).map(([key, child]) => textOf(key, asSchema(child)))
  const items = schema.items && !Array.isArray(schema.items) ? [textOf('', asSchema(schema.items))] : []
  return [name, schema.title, schema.description, ...children, ...items].join(' ')
}

/** A word or two about a closed group, so you can tell whether to open it. */
export function summaryOf(value: unknown): string {
  if (Array.isArray(value)) return value.length ? String(value.length) : 'None'
  if (value && typeof value === 'object') {
    const isOn = Object.entries(value).find(([key, v]) => typeof v === 'boolean' && /^(enabled?|active|on)$/i.test(key))
    if (isOn) return isOn[1] ? 'On' : 'Off'
  }
  return ''
}

const isSecret = (key: string, schemas: RJSFSchema[], uiSchema?: UiSchema) =>
  schemas.some((schema) => schema.format === 'password') ||
  getUiOptions(uiSchema).widget === 'password' ||
  /passw|passphrase|secret|token|api_?key/i.test(key)

/** Everything a schema says about one of its properties, including in the forms it can choose between. */
const listingsOf = (key: string, schema: RJSFSchema): RJSFSchema[] => [
  ...(schema.properties && key in schema.properties ? [asSchema(schema.properties[key])] : []),
  ...[...(schema.oneOf ?? []), ...(schema.anyOf ?? [])].flatMap((option) => listingsOf(key, asSchema(option)))
]

/**
 * What to call one item of a list: its own name if it has one, or the first text in it. A default says nothing about which
 * item it is, so it isn't used. Nor is a secret, which would show in a heading what its own field hides,
 * or text the schema doesn't list, which might be one.
 */
export function itemName(value: unknown, index: number, schema: RJSFSchema = {}, uiSchema: UiSchema = {}): string {
  if (value && typeof value === 'object') {
    const entries = Object.entries(value).filter((entry): entry is [string, string] => {
      const [key, text] = entry
      const listings = listingsOf(key, schema)
      return (
        typeof text === 'string' &&
        text.trim() !== '' &&
        listings.length > 0 &&
        listings.every((listing) => listing.default !== text) &&
        !isSecret(key, listings, uiSchema[key] as UiSchema | undefined)
      )
    })
    const named = entries.find(([key]) => /name|title|label/i.test(key)) ?? entries[0]
    if (named) return named[1]
  }
  return `Item ${index + 1}`
}

export function hasErrors(errors: unknown): boolean {
  if (Array.isArray(errors)) return errors.length > 0
  return !!errors && typeof errors === 'object' && Object.values(errors).some(hasErrors)
}

/** Says in words what a setting's pattern asks for, by the setting's property, such as ".mmsi". */
export const explainPatterns =
  (messages: Record<string, string>): ErrorTransformer =>
  (errors) =>
    errors.map((error) => {
      const message = error.name === 'pattern' && messages[error.property ?? '']
      return message ? { ...error, message } : error
    })
