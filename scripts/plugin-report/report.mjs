// Writes the plugin report: for each plugin plugins.json pins, whether the form handled its settings.
//
// usage: node scripts/plugin-report/report.mjs <work dir>
//
// Reads <work dir>/status.json from schemas.mjs and <work dir>/results.json from the form's test, prints the report as
// Markdown, and writes <work dir>/report.json.
import fs from 'node:fs'
import path from 'node:path'

const work = process.argv[2]
const read = (name) => JSON.parse(fs.readFileSync(path.join(work, name), 'utf8'))
const status = read('status.json')
const results = read('results.json')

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
  // A heading or an empty setting saved as null is something nobody set.
  const nulls = (result.added ?? []).filter((added) => added.endsWith('=null'))
  if (nulls.length) found.push(`saving adds ${nulls.join(', ')}`)
  // Settings the schema itself rejects are rightly refused.
  if (result.refused && result.valid) found.push(`refuses settings the schema allows: ${result.refused.join('; ')}`)
  return found
}

const cell = (text) => String(text).replaceAll('|', '\\|').replaceAll('\n', ' ').slice(0, 400)
const rows = status.map((entry) => {
  if (entry.status !== 'read') return { ...entry, result: entry.status, notes: [entry.why ?? ''] }
  const file = `${entry.name.replace(/^@/, '').replace('/', '__')}.json`
  const { schema } = read(path.join('schemas', file))
  if (!Object.keys(schema?.properties ?? {}).length) return { ...entry, result: 'no settings', notes: [] }
  const cases = results.filter((result) => result.package === entry.name)
  const notes = [...new Set(cases.flatMap((result) => faults(result).map((fault) => `${result.stored}: ${fault}`)))]
  return { ...entry, result: notes.length ? 'wrong' : 'fine', notes }
})
fs.writeFileSync(path.join(work, 'report.json'), JSON.stringify(rows, null, 1))

const count = (result) => rows.filter((row) => row.result === result).length
const kinds = ['fine', 'wrong', 'no settings', 'not loaded', 'not installed']
console.log(`## Plugin settings through the form\n`)
console.log(`${kinds.map((kind) => `${count(kind)} ${kind}`).join(', ')}.\n`)
console.log('| Plugin | Version | Result | What |\n| --- | --- | --- | --- |')
for (const row of rows
  .toSorted((a, b) => kinds.indexOf(a.result) - kinds.indexOf(b.result))
  .toSorted((a, b) => (b.result === 'wrong') - (a.result === 'wrong')))
  console.log(`| ${row.name} | ${row.version} | ${row.result} | ${cell(row.notes.join(' · '))} |`)
