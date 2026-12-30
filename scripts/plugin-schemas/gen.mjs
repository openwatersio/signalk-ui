// Turns an extracted schema into a fixture: the schema, and settings a boat could have stored for it.
// usage: node gen.mjs <repo root, for its @rjsf packages> <schema.json> <fixture.json> [results of the standard admin UI's form]
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

const [repo, inFile, outFile, stockFile] = process.argv.slice(2)
const require = createRequire(path.resolve(repo, 'package.json'))
const validator = require('@rjsf/validator-ajv8').default

const extracted = JSON.parse(fs.readFileSync(inFile, 'utf8'))
const TEXT = new Set([
  'title',
  'description',
  'help',
  'ui:help',
  'ui:description',
  'ui:title',
  'ui:placeholder',
  'htmlDescription'
])
const assumed = []

/** Fills what could not be read: text gets a placeholder, anything else is dropped and written down. */
function settle(value, where, key) {
  if (Array.isArray(value)) {
    const kept = []
    value.forEach((v, i) => {
      if (v && typeof v === 'object' && '$unresolved' in v) assumed.push(`${where}[${i}] left out: ${v.$unresolved}`)
      else kept.push(settle(v, `${where}[${i}]`))
    })
    return kept
  }
  if (value && typeof value === 'object') {
    if ('$unresolved' in value) return undefined
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      if (v && typeof v === 'object' && '$unresolved' in v) {
        // A key that is one of a schema's own settings is not text, whatever it is called.
        if (TEXT.has(k) && key !== 'properties') out[k] = '(text set when the plugin runs)'
        else assumed.push(`${where}.${k} left out: ${v.$unresolved}`)
        continue
      }
      out[k] = settle(v, `${where}.${k}`, k)
    }
    return out
  }
  return value
}

const schema = settle(extracted.schema, '')
const uiSchema = extracted.uiSchema === undefined ? undefined : settle(extracted.uiSchema, 'uiSchema')
const structural = assumed.slice()

const isMap = (v) => !!v && typeof v === 'object' && !Array.isArray(v)
const deref = (s, seen = 0) => {
  if (!isMap(s) || typeof s.$ref !== 'string' || seen > 20) return s
  const target = s.$ref
    .replace(/^#\//, '')
    .split('/')
    .reduce((at, part) => (isMap(at) ? at[part.replace(/~1/g, '/').replace(/~0/g, '~')] : undefined), schema)
  const { $ref: _, ...rest } = s
  return isMap(target) ? deref({ ...target, ...rest }, seen + 1) : rest
}
const typeOf = (s) => {
  const t = Array.isArray(s.type) ? s.type.find((x) => x !== 'null') : s.type
  return t ?? (s.properties || s.additionalProperties ? 'object' : s.items ? 'array' : undefined)
}

function text(s, name) {
  if (Array.isArray(s.examples) && typeof s.examples[0] === 'string') return s.examples[0]
  let v
  switch (s.format) {
    case 'uri':
    case 'url':
    case 'uri-reference':
      v = 'http://192.168.1.10:8080/path'
      break
    case 'email':
      v = 'crew@example.com'
      break
    case 'ipv4':
      v = '192.168.1.10'
      break
    case 'hostname':
      v = 'boat.local'
      break
    case 'date-time':
      v = '2026-06-01T12:00:00Z'
      break
    case 'date':
      v = '2026-06-01'
      break
    case 'time':
      v = '12:00:00Z'
      break
    case 'color':
      v = '#336699'
      break
    default:
      v =
        typeof s.default === 'string' && s.default !== ''
          ? `${s.default}`
          : /path/i.test(name)
            ? 'navigation.speedOverGround'
            : `${name || 'value'} 1`
  }
  if (typeof s.pattern === 'string') {
    let re
    try {
      re = new RegExp(s.pattern, 'u')
    } catch {
      re = null
    }
    const tries = [
      v,
      typeof s.default === 'string' ? s.default : null,
      '0123456789abcdef0123456789abcdef',
      'bow1',
      'Bow',
      '1,2,3,4',
      '10,20',
      '12:00',
      '192.168.1.10',
      '42',
      'navigation.speedOverGround',
      'a',
      '#336699',
      'AA:BB:CC:DD:EE:FF'
    ]
    v = tries.find((t) => typeof t === 'string' && (!re || re.test(t))) ?? v
  }
  if (typeof s.maxLength === 'number') v = v.slice(0, s.maxLength)
  if (typeof s.minLength === 'number') v = v.padEnd(s.minLength, 'x')
  return v
}

function number(s, isInteger) {
  let v = typeof s.default === 'number' ? s.default + 1 : typeof s.minimum === 'number' ? s.minimum + 1 : 7
  if (typeof s.maximum === 'number' && v > s.maximum) v = s.maximum
  if (typeof s.exclusiveMaximum === 'number' && v >= s.exclusiveMaximum) v = s.exclusiveMaximum - 1
  if (typeof s.minimum === 'number' && v < s.minimum) v = s.minimum
  if (typeof s.multipleOf === 'number' && s.multipleOf > 0) v = Math.round(v / s.multipleOf) * s.multipleOf
  return isInteger ? Math.round(v) : v
}

/** A value for every setting, and not the default where another is possible. */
function fill(given, name = '', depth = 0) {
  let s = deref(given)
  if (!isMap(s) || depth > 12) return undefined
  if (Array.isArray(s.allOf))
    s = s.allOf
      .map((x) => deref(x))
      .reduce((a, b) => ({ ...a, ...b, properties: { ...a.properties, ...b?.properties } }), s)
  if ('const' in s) return s.const
  if (Array.isArray(s.enum) && s.enum.length)
    return s.enum.findLast((e) => JSON.stringify(e) !== JSON.stringify(s.default)) ?? s.enum[0]
  const options = (Array.isArray(s.oneOf) && s.oneOf) || (Array.isArray(s.anyOf) && s.anyOf)
  if (options?.length) {
    const option = deref(options[options.length - 1])
    if (isMap(option)) {
      const { oneOf: _, anyOf: __, ...base } = s
      return fill(
        {
          ...base,
          ...option,
          properties: base.properties || option.properties ? { ...base.properties, ...option.properties } : undefined,
          required: [...(base.required ?? []), ...(option.required ?? [])]
        },
        name,
        depth + 1
      )
    }
  }
  switch (typeOf(s)) {
    case 'object': {
      const out = {}
      for (const [key, child] of Object.entries(s.properties ?? {})) {
        const v = fill(child, key, depth + 1)
        if (v !== undefined) out[key] = v
      }
      for (const [key, dependency] of Object.entries(s.dependencies ?? {})) {
        if (!(key in out) || !isMap(dependency)) continue
        const branches = Array.isArray(dependency.oneOf) ? dependency.oneOf.map((b) => deref(b)) : [dependency]
        const branch = branches.find((b) => {
          const on = deref(b?.properties?.[key])
          return !on || ('const' in on ? on.const === out[key] : !Array.isArray(on.enum) || on.enum.includes(out[key]))
        })
        for (const [more, child] of Object.entries(branch?.properties ?? {})) {
          if (more in out) continue
          const v = fill(child, more, depth + 1)
          if (v !== undefined) out[more] = v
        }
      }
      if (isMap(s.additionalProperties)) {
        const v = fill(s.additionalProperties, 'extra', depth + 1)
        if (v !== undefined) out.extra1 = v
      }
      return out
    }
    case 'array': {
      if (Array.isArray(s.items)) return s.items.map((item, i) => fill(item, `${name}${i}`, depth + 1))
      const items = deref(s.items)
      if (!isMap(items)) return []
      if (Array.isArray(items.enum)) return items.enum.slice(0, Math.max(s.minItems ?? 0, Math.min(2, s.maxItems ?? 2)))
      const count = Math.max(s.minItems ?? 0, Math.min(2, s.maxItems ?? 2))
      const made = []
      for (let i = 0; i < count; i++) {
        let v = fill(items, name, depth + 1)
        if (typeof v === 'string' && i) v = `${v.replace(/ 1$/, '')} ${i + 1}`
        if (typeof v === 'number') v += i
        made.push(v)
      }
      return made
    }
    case 'string':
      return text(s, name)
    case 'number':
      return number(s, false)
    case 'integer':
      return number(s, true)
    case 'boolean':
      return s.default === true ? false : true
    case 'null':
      return null
    default:
      return 'default' in s ? s.default : text(s, name)
  }
}

/** The same settings as an older version of the plugin might have left them: some gone, and some the schema no longer has. */
function older(value, depth = 0) {
  if (Array.isArray(value)) return value.map((v) => older(v, depth + 1))
  if (!isMap(value)) return value
  const out = {}
  Object.entries(value).forEach(([k, v], i) => {
    if (i % 3 !== 2) out[k] = older(v, depth + 1)
  })
  if (depth < 2) out.removedSetting = 'kept from an older version'
  return out
}

const plain = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)))
const formSchema = isMap(schema) ? { ...schema, type: 'object' } : {}
const result = {
  package: extracted.package,
  version: extracted.version,
  license: extracted.license,
  source: extracted.schemaSource && `${extracted.schemaSource.file}:${extracted.schemaSource.line}`,
  notRead: structural,
  notes: extracted.schemaNotes ?? [],
  schema,
  ...(uiSchema !== undefined && { uiSchema }),
  stored: []
}
try {
  const valid = (configuration) => validator.isValid(formSchema, configuration, formSchema)
  const add = (name, configuration) =>
    result.stored.push({ name, ...(configuration !== undefined && { configuration, valid: valid(configuration) }) })
  add('never set up')
  add('empty', {})
  // What the standard admin UI stores when its form is saved untouched on a new plugin, where it lets that be saved.
  const stock =
    stockFile && fs.existsSync(stockFile)
      ? JSON.parse(fs.readFileSync(stockFile, 'utf8')).find(
          (r) => r.package === extracted.package && r.stored === 'never set up'
        )
      : undefined
  if (stock?.saved) add('saved untouched by the standard admin UI', stock.saved)
  const filled = plain(fill(formSchema))
  add('filled in', filled)
  add('from an older version', older(filled))
} catch (error) {
  result.error = String(error?.message ?? error)
}
fs.writeFileSync(outFile, JSON.stringify(result, null, 1))
console.log(
  `${result.package}: ${result.error ?? result.stored.map((s) => `${s.name}=${s.valid ?? '-'}`).join(' ')}${structural.length ? ` | ${structural.length} not read` : ''}`
)
