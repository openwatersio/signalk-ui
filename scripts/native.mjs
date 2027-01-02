// Keeps each native app's copy of the shared tokens, app names, built-in widgets, settings pages, connection form and
// contract cases at the web commit the app matches.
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
const WIDGET_SCHEMA = 'src/widgets/widget.schema.json'
const WIDGET_CASES = 'test/contract/widgets.json'
const FORMS = 'src/settings/forms'
const FORM_CASES = 'test/contract/settings-forms.json'
const CONNECTIONS = 'src/settings/connection-kinds.json'
const CONNECTION_CASES = 'test/contract/connection-settings.json'
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const lockOf = (app) => path.join(root, app, 'upstream.lock.json')

/** The shared files as a commit has them, by the name each app keeps them under. */
function sharedAt(commit) {
  // These go with what they are about, below.
  const apart = [WIDGET_CASES, FORM_CASES, CONNECTION_CASES]
  const listed = git('ls-tree', '--name-only', commit, 'test/contract/').split('\n')
  const cases = listed.filter((file) => file.endsWith('.json') && !apart.includes(file))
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
  // An app keeps them all in one folder, so one would overwrite the other.
  if (new Set(files.map((file) => path.basename(file))).size < files.length)
    throw new Error(`${commit} has two shared files with the same name.`)
  // The built-in widgets, their schema and their cases have a folder of their own: an app's tests run every case in
  // the folder above, and an app runs these only once it draws widgets from them. A commit from before the widgets
  // were files has none.
  const widgets = git('ls-tree', '--name-only', commit, `${WIDGETS}/`, WIDGET_SCHEMA, WIDGET_CASES)
    .split('\n')
    .filter((file) => file.endsWith('.json'))
  const nameOf = (file) =>
    file === WIDGET_CASES ? 'cases.json' : file === WIDGET_SCHEMA ? 'schema.json' : path.basename(file)
  if (new Set(widgets.map(nameOf)).size < widgets.length)
    throw new Error(`${commit} has two widget files with the same name.`)
  // The pages of settings that are files, and their cases, have a folder of their own for the same reason.
  const forms = git('ls-tree', '--name-only', commit, `${FORMS}/`, FORM_CASES)
    .split('\n')
    .filter((file) => file.endsWith('.json'))
  const formName = (file) => (file === FORM_CASES ? 'cases.json' : path.basename(file))
  if (new Set(forms.map(formName)).size < forms.length)
    throw new Error(`${commit} has two settings files with the same name.`)
  // So do what the form for a connection is made of, and its cases. A commit from before it was a file has neither.
  const connections = git('ls-tree', '--name-only', commit, CONNECTIONS, CONNECTION_CASES)
    .split('\n')
    .filter((file) => file.endsWith('.json'))
  const show = (file) => git('show', `${commit}:${file}`)
  return new Map([
    ...files.map((file) => [path.basename(file), show(file)]),
    ...widgets.map((file) => [`widgets/${nameOf(file)}`, show(file)]),
    ...forms.map((file) => [`settings/${formName(file)}`, show(file)]),
    ...connections.map((file) => [`connections/${file === CONNECTIONS ? 'kinds.json' : 'cases.json'}`, show(file)])
  ])
}

function pin(app, commit) {
  const sha = git('rev-parse', '--verify', `${commit}^{commit}`).trim()
  const files = sharedAt(sha)
  const folder = path.join(root, app, 'contract')
  rmSync(folder, { recursive: true, force: true })
  mkdirSync(folder)
  for (const [name, text] of files) {
    mkdirSync(path.dirname(path.join(folder, name)), { recursive: true })
    writeFileSync(path.join(folder, name), text)
  }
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
  const kept = readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    // Named as git names them, whatever the computer's own separator is.
    .map((entry) =>
      path
        .relative(folder, path.join(entry.parentPath ?? entry.path, entry.name))
        .split(path.sep)
        .join('/')
    )
  const stale = [...new Set([...shared.keys(), ...kept])].filter((name) => {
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
