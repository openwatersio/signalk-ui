// Joins the logs of a suite that CI splits over machines into those of one run, in test-logs/<suite>. See log.mjs.
//
//   node scripts/test-logs/join.mjs browser 3     from test-logs/parts/<any name>-1 to -3
import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { sum } from './usage.mjs'

const linesOf = (file) =>
  existsSync(file)
    ? readFileSync(file, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : []

/** The worst first. A run has the worst result of its parts. */
const RESULTS = ['unfinished', 'interrupted', 'timedout', 'failed', 'passed']

/** One run from its parts, each a run.json. A part that left none is undefined, and then the run is unfinished. */
export function together(parts) {
  const found = parts.filter(Boolean)
  if (!found.length) return undefined
  const isMissing = found.length < parts.length
  const all = (field, combine) => {
    const kinds = new Set(found.flatMap((part) => Object.keys(part[field] ?? {})))
    if (!kinds.size) return undefined
    return Object.fromEntries([...kinds].map((kind) => [kind, combine(found.map((part) => part[field]?.[kind] ?? 0))]))
  }
  const most = (numbers) => Math.max(...numbers)
  const seconds = found.map((part) => part.seconds)
  return {
    ...found[0],
    began: found.map(({ began }) => began).toSorted()[0],
    parts: parts.length,
    result: isMissing ? 'unfinished' : RESULTS.find((each) => found.some(({ result }) => result === each)),
    // The slowest machine's, which is how long someone waits for the tests.
    seconds: isMissing || !seconds.every(Boolean) ? undefined : most(seconds),
    machine: { ...found[0].machine, processor: [...new Set(found.map(({ machine }) => machine.processor))].join(', ') },
    tests: sum(found.map(({ tests }) => tests ?? 0)),
    cpu: all('cpu', sum),
    peakMemory: all('peakMemory', most)
  }
}

function join(suite, count) {
  const folders = Array.from({ length: count }, (_, index) => globSync(`test-logs/parts/*-${index + 1}`)[0])
  const parts = folders.map(
    (folder) => folder && existsSync(`${folder}/run.json`) && JSON.parse(readFileSync(`${folder}/run.json`, 'utf8'))
  )
  const run = together(parts)
  if (!run) return console.log('No part left a log.')
  mkdirSync(`test-logs/${suite}`, { recursive: true })
  writeFileSync(`test-logs/${suite}/run.json`, `${JSON.stringify(run, null, 2)}\n`)
  for (const file of ['tests.jsonl', 'resources.jsonl']) {
    const lines = folders.flatMap((folder, index) =>
      folder ? linesOf(`${folder}/${file}`).map((line) => JSON.stringify({ ...line, part: index + 1 })) : []
    )
    writeFileSync(`test-logs/${suite}/${file}`, lines.map((line) => `${line}\n`).join(''))
  }
  console.log(`${run.result}, with ${run.tests} tests from ${parts.filter(Boolean).length} of ${count} parts`)
}

if (process.argv[1] === fileURLToPath(import.meta.url)) join(process.argv[2], Number(process.argv[3]))
