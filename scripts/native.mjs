// Keeps each native app's copy of the shared tokens, app names, built-in widgets and contract cases at the web commit
// the app matches.
//
//   node scripts/native.mjs pin ios [commit]   Move an app to a web commit, HEAD unless one is given.
//   node scripts/native.mjs check [ios]        Say whether each app's copy and parity list are right, or one app's.
import { execFileSync } from 'node:child_process'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { routesIn } from './routes.mjs'

const APPS = ['ios', 'android']
const WIDGETS = 'src/widgets/builtin'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const lockOf = (app) => path.join(root, app, 'upstream.lock.json')

/** The shared files as a commit has them, by the name each app keeps them under. */
function sharedAt(commit) {
  const listed = git('ls-tree', '-r', '--name-only', commit, 'test/contract').split('\n')
  const cases = listed.filter((file) => file.endsWith('.json'))
  if (!cases.length) throw new Error(`${commit} has no contract cases.`)
  // An app can be pinned to a commit that has the names in its older folder.
  const names = ['src/plugins/starter-set.md', 'src/addons/starter-set.md']
  const files = [
    'design/tokens.json',
    ...git('ls-tree', '--name-only', commit, ...names)
      .trim()
      .split('\n'),
    'src/data/abbreviations.json',
    ...cases
  ]
  if (files.includes('')) throw new Error(`${commit} has no names for plugins.`)
  // The built-in widgets, which a commit from before they were files doesn't have.
  const widgets = git('ls-tree', '--name-only', commit, `${WIDGETS}/`, 'src/widgets/widget.schema.json')
    .split('\n')
    .filter((file) => file.endsWith('.json'))
  // An app keeps them all in one folder, so a widget's file says what it is, and no two may share a name.
  const nameOf = (file) => (file.startsWith(`${WIDGETS}/`) ? `widget.${path.basename(file)}` : path.basename(file))
  const shared = [...files, ...widgets]
  if (new Set(shared.map(nameOf)).size < shared.length)
    throw new Error(`${commit} has two shared files with the same name.`)
  return new Map(shared.map((file) => [nameOf(file), git('show', `${commit}:${file}`)]))
}

function pin(app, commit) {
  const sha = git('rev-parse', '--verify', `${commit}^{commit}`).trim()
  const files = sharedAt(sha)
  const folder = path.join(root, app, 'contract')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder)
  for (const [name, text] of files) writeFileSync(path.join(folder, name), text)
  writeFileSync(lockOf(app), `${JSON.stringify({ commit: sha }, null, 2)}\n`)
  console.log(`${app} matches ${sha}. Run npm run tokens next.`)
}

function problemsWith(app) {
  const { commit } = JSON.parse(readFileSync(lockOf(app), 'utf8'))
  let shared
  try {
    shared = sharedAt(commit)
  } catch (error) {
    return [`${app}/upstream.lock.json names ${commit}, which can't be read: ${error.message.trim()}`]
  }
  const folder = path.join(root, app, 'contract')
  const stale = [...new Set([...shared.keys(), ...readdirSync(folder)])].filter((name) => {
    try {
      return readFileSync(path.join(folder, name), 'utf8') !== shared.get(name)
    } catch {
      return true
    }
  })
  const parity = readFileSync(path.join(root, app, 'parity.md'), 'utf8')
  const missing = [...routesIn(git('show', `${commit}:src/app/App.tsx`))].filter(
    (route) => !parity.includes(`\n| \`${route}\` |`)
  )
  return [
    ...stale.map((name) => `${app}/contract/${name} isn't what ${commit.slice(0, 7)} has.`),
    ...missing.map((route) => `${app}/parity.md has no row for \`${route}\`.`)
  ]
}

const [command, app, commit = 'HEAD'] = process.argv.slice(2)
if (command === 'pin' && APPS.includes(app)) pin(app, commit)
else if (command === 'check' && (!app || APPS.includes(app))) {
  const checked = app ? [app] : APPS
  const problems = checked.flatMap(problemsWith)
  for (const problem of problems) console.error(problem)
  if (problems.length) process.exitCode = 1
  else console.log(`${checked.join(' and ')}: same as the web commit.`)
} else {
  console.error('Usage: node scripts/native.mjs pin <ios|android> [commit], or check [ios|android]')
  process.exitCode = 2
}
