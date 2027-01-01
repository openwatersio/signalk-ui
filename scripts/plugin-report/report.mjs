// Writes the plugin report: for each plugin plugins.json pins, whether the form handled its settings.
//
// usage: node scripts/plugin-report/report.mjs <work dir> [--fail]
//
// Reads <work dir>/status.json and schemas/ from schemas.mjs, cases/ from stored.mjs and results.json from the form's
// test. Prints the report as Markdown and writes <work dir>/report.json.
//
// With --fail it exits with 1 when a plugin is wrong or couldn't be checked, which is how the weekly run shows up as
// failed. The report is written either way.
import fs from 'node:fs'
import path from 'node:path'

const work = process.argv[2]
const failsOnFaults = process.argv.includes('--fail', 3)
const read = (name) => JSON.parse(fs.readFileSync(path.join(work, name), 'utf8'))
const maybe = (name) => (fs.existsSync(path.join(work, name)) ? read(name) : undefined)
const status = read('status.json')
const results = maybe('results.json') ?? []

/** What a case shows to be wrong, in the words of the report. */
function faults(result) {
  const found = []
  if (result.threw) found.push(`can't be drawn: ${result.threw}`)
  if (result.unsupported) found.push(`a setting isn't drawn: ${result.unsupported}`)
  if (result.missing?.length) found.push(`no title for ${result.missing.join(', ')}`)
  if (result.unnamed?.length) found.push(`a chosen item has no name: ${result.unnamed.join(', ')}`)
  if (result.unsavedOnOpen) found.push('opens with something to save')
  if (result.removed?.length) found.push(`saving drops ${result.removed.join(', ')}`)
  if (result.changed?.length) found.push(`saving alters ${result.changed.join(', ')}`)
  // Nothing stored is what a new plugin has. The app says whether its defaults are ready to save, and the form has to agree.
  if (result.refused && result.isReady && NEW.includes(result.stored))
    found.push(`refuses a new plugin's settings: ${result.refused.join('; ')}`)
  // Saving did nothing and said nothing.
  if (result.refused && !result.refused.length) found.push('not saved, with no reason shown')
  // The form adds a null only where the schema requires one, which is rare enough to look at each.
  if (result.nulls?.length) found.push(`saving adds null at ${result.nulls.join(', ')}`)
  return found
}

/** Settings can be described in an alternative or a reference as well as in `properties`. */
const ELSEWHERE = ['$ref', 'allOf', 'anyOf', 'oneOf', 'dependencies', 'if', 'additionalProperties', 'patternProperties']
const hasSettings = (schema) =>
  !!schema && (Object.keys(schema.properties ?? {}).length > 0 || ELSEWHERE.some((key) => key in schema))

/** The server's stand-in for a schema that the plugin failed to give. */
const isStandIn = (schema) => /^Error loading plugin configuration schema/.test(schema?.properties?.error?.title ?? '')

const NEW = ['never set up', 'empty']
const SETS = [...NEW, 'filled in', 'from an older version']

function row(entry) {
  if (entry.status !== 'read') return { ...entry, result: entry.status, notes: [entry.why ?? ''] }
  const file = `${entry.name.replace(/^@/, '').replace('/', '__')}.json`
  const given = maybe(path.join('schemas', file))
  if (!given) return { ...entry, result: 'not checked', notes: ['its schema was not written down'] }
  const { schema } = given
  if (isStandIn(schema)) return { ...entry, result: 'not checked', notes: ['the plugin failed to give its schema'] }
  if (!hasSettings(schema)) return { ...entry, result: 'no settings', notes: [] }
  const made = maybe(path.join('cases', file))
  if (!made || made.error)
    return { ...entry, result: 'not checked', notes: [`no stored settings: ${made?.error ?? 'none made'}`] }
  const cases = results.filter((result) => result.package === entry.name)
  const absent = SETS.filter((name) => !cases.some((result) => result.stored === name))
  if (absent.length) return { ...entry, result: 'not checked', notes: [`not run: ${absent.join(', ')}`] }
  // A case that was cut off has neither.
  const unfinished = cases.filter((result) => !result.threw && !result.refused && result.saved === undefined)
  if (unfinished.length)
    return {
      ...entry,
      result: 'not checked',
      notes: [`cut off: ${unfinished.map((result) => result.stored).join(', ')}`]
    }
  const notes = [...new Set(cases.flatMap((result) => faults(result).map((fault) => `${result.stored}: ${fault}`)))]
  if (notes.length) return { ...entry, result: 'wrong', notes }
  // A set the form refuses is never saved, so what saving would do to it goes unseen. The made-up settings can be ones
  // the schema rejects, so a refusal alone is no fault, and it is said.
  const refused = cases.filter((result) => result.refused)
  // The form's test says whether the schema accepts the settings as the form fills them in. Those it has to save. A
  // refusal the schema agrees with comes from the made-up settings or from the plugin's own defaults.
  const unjudged = refused.filter((result) => typeof result.accepts !== 'boolean')
  if (unjudged.length)
    return {
      ...entry,
      result: 'not checked',
      notes: [`no word on whether the schema accepts: ${unjudged.map((result) => result.stored).join(', ')}`]
    }
  const unexplained = refused.filter((result) => !NEW.includes(result.stored) && result.accepts)
  if (unexplained.length)
    return {
      ...entry,
      result: 'wrong',
      notes: unexplained.map(
        (result) => `${result.stored}: refuses settings the schema accepts: ${result.refused.join('; ')}`
      )
    }
  const said = refused.map((result) => `${result.stored} not saved: ${result.refused.join('; ')}`)
  const isWhole = !refused.some((result) => result.stored === 'filled in' || result.stored === 'from an older version')
  return { ...entry, result: isWhole ? 'fine' : 'checked in part', notes: said }
}

const rows = status.map(row)
fs.writeFileSync(path.join(work, 'report.json'), JSON.stringify(rows, null, 1))

/**
 * Results nobody has to look at. Anything else is a fault, so a result this list has never heard of is one too. A plugin
 * checked in part had made-up settings refused that its own schema doesn't accept either.
 */
const PASSES = ['fine', 'checked in part', 'no settings']
const kinds = ['wrong', 'not checked', 'checked in part', 'not loaded', 'not installed', 'fine', 'no settings']
const count = (result) => rows.filter((entry) => entry.result === result).length
const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ').slice(0, 600)
console.log(`## Plugin settings through the form\n`)
console.log(
  `${kinds
    .filter(count)
    .map((kind) => `${count(kind)} ${kind}`)
    .join(', ')}.\n`
)
const faulty = rows.filter((entry) => !PASSES.includes(entry.result))
if (faulty.length) {
  // First on the page, since it is what whoever chases a failed run reads.
  console.log('### Needs a look\n')
  for (const entry of faulty)
    console.log(
      `- ${entry.name} ${entry.version} is ${entry.result}: ${cell(entry.notes.join(' · ')) || 'no reason given'}`
    )
  console.log('')
}
console.log('| Plugin | Version | Result | What |\n| --- | --- | --- | --- |')
for (const entry of rows.toSorted((a, b) => kinds.indexOf(a.result) - kinds.indexOf(b.result)))
  console.log(`| ${entry.name} | ${entry.version} | ${entry.result} | ${cell(entry.notes.join(' · '))} |`)

if (failsOnFaults && faulty.length) {
  console.error(`${faulty.length} of ${rows.length} plugins need a look.`)
  process.exitCode = 1
}
// A report of nothing checked nothing.
if (failsOnFaults && !rows.length) {
  console.error('No plugin was reported on.')
  process.exitCode = 1
}
