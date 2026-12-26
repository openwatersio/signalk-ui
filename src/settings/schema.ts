import {
  getUiOptions,
  type ErrorTransformer,
  type RJSFSchema,
  type RJSFValidationError,
  type UiSchema
} from '@rjsf/utils'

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
    const flag = Object.entries(value).find(([key, v]) => typeof v === 'boolean' && /^(enabled?|active|on)$/i.test(key))
    if (flag && /^enable/i.test(flag[0])) return flag[1] ? 'Enabled' : 'Disabled'
    if (flag) return flag[1] ? 'On' : 'Off'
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
 * or text the schema doesn't list, which might be one. Without a name it is numbered, as what the schema calls each one.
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
  return `${schema.title || 'Item'} ${index + 1}`
}

export function hasErrors(errors: unknown): boolean {
  if (Array.isArray(errors)) return errors.length > 0
  return !!errors && typeof errors === 'object' && Object.values(errors).some(hasErrors)
}

/**
 * Says in words what is wrong with a setting: what its pattern asks for, by its property, such as ".mmsi", and what to
 * enter when it is empty, by its name alone.
 */
export const explain =
  (patterns: Record<string, string>, missing: Record<string, string> = {}): ErrorTransformer =>
  (errors) =>
    errors.map((error) => {
      const message =
        error.name === 'pattern'
          ? patterns[error.property ?? '']
          : error.name === 'required' && missing[String(error.params?.missingProperty)]
      return message ? { ...error, message } : error
    })

/** For a menu whose value isn't one of its choices. */
export const NOT_LISTED = 'Choose one from the list'

/** Where an error is, as ".antennas.0.source". An empty setting outside any group comes without the first dot. */
const dotted = (property = '') => (property && !property.startsWith('.') ? `.${property}` : property)

/**
 * Leaves only the errors someone can see and fix, and rewords what no form has its own words for. A plugin names its
 * own settings, so an empty one is only "Required": its name might not read well in a sentence.
 *
 * Where one choice brings up others, a form is checked against every choice, and all but the one made fail. Their errors
 * are about settings that aren't on the page, so they are left out wherever a choice is known by a fixed value, and so is
 * that the group as a whole has failed. Something always remains, since a form without errors is saved. This needs every
 * error, before any is left out as a duplicate.
 */
export const explainRest: ErrorTransformer = (errors) => {
  const others = errors.flatMap(({ name, property = '', schemaPath = '' }) => {
    const [, branch, key] =
      ((name === 'const' || name === 'enum') &&
        /^(.*\/dependencies\/([^/]+)\/oneOf\/\d+)\/properties\/\2\/(?:const|enum)$/.exec(schemaPath)) ||
      []
    return branch && property.endsWith(`.${key}`)
      ? [{ branch: `${branch}/`, within: property.slice(0, -key!.length) }]
      : []
  })
  const isElsewhere = ({ property = '', schemaPath = '' }: RJSFValidationError) =>
    others.some(({ branch, within }) => schemaPath.startsWith(branch) && `${dotted(property)}.`.startsWith(within))
  const here = errors.filter((error) => !isElsewhere(error))
  const exact = here.filter(({ schemaPath = '' }) => !/\/dependencies\/[^/]+\/oneOf$/.test(schemaPath))
  // A menu's value has to equal one of its choices, and fails once for each. Where a choice fails any other way, such as
  // a number that is too low, it isn't a menu.
  const menuOf = (path = '') => /^(.*\/properties\/[^/]+\/oneOf)\/\d+\/const$/.exec(path)?.[1]
  const isMenu = (path = '') => {
    const choices = exact.filter(({ schemaPath }) => schemaPath?.startsWith(`${path}/`))
    return choices.length > 0 && choices.every(({ schemaPath }) => menuOf(schemaPath) === path)
  }
  const seen = new Set<string>()
  return ([exact, here].find((some) => some.length) ?? errors)
    .filter(({ schemaPath }) => !isMenu(menuOf(schemaPath)))
    .map((error) => {
      if (error.name === 'required') return { ...error, message: 'Required' }
      return error.name === 'enum' || isMenu(error.schemaPath) ? { ...error, message: NOT_LISTED } : error
    })
    .filter(({ property, message }) => {
      const said = `${property} ${message}`
      return !seen.has(said) && seen.add(said)
    })
}
