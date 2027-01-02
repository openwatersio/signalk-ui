// Writes the colors and corners in design/tokens.json as CSS, Swift and Kotlin. From src/plugins/starter-set.md it writes
// the names we gave apps, from src/data/metadata.json the defaults for metadata, and from src/data/abbreviations.json the
// short names of values, all as Swift and Kotlin. With --check it only says what is stale.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const LOOKS = ['light', 'dark', 'night']
const SELECTORS = { light: ':root', dark: "[data-theme='dark']", night: "[data-theme='night']" }
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

const text = (file) => readFileSync(path.join(root, file), 'utf8')

function tokensIn(file) {
  const tokens = JSON.parse(text(file))
  for (const [name, color] of Object.entries(tokens.colors))
    for (const look of LOOKS)
      if (!/^#[0-9a-f]{6}$/.test(color[look] ?? ''))
        throw new Error(`${file}: ${name} needs a ${look} color like #1a2b3c`)
  return tokens
}

const camel = (name) => name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase())
const generated = 'Generated from design/tokens.json by scripts/tokens.mjs. Change it there.'

function css({ colors, radius }) {
  const blocks = LOOKS.map((look) => {
    const lines = Object.entries(colors).flatMap(([name, color]) => [
      ...(look === 'light' && color.why ? [`  /* ${color.why} */`] : []),
      `  --${name}: ${color[look]};`
    ])
    if (look === 'light')
      lines.push(`  --radius: ${radius.control / 16}rem;`, `  --card-radius: ${radius.card / 16}rem;`)
    else lines.unshift('  color-scheme: dark;')
    return `${SELECTORS[look]} {\n${lines.join('\n')}\n}\n`
  })
  return `/* ${generated} */\n${blocks.join('')}`
}

function swift({ colors, radius }) {
  const names = Object.keys(colors)
  return `// ${generated}

public struct Palette: Sendable, Equatable {
${names.map((name) => `    public let ${camel(name)}: UInt32`).join('\n')}

${LOOKS.map(
  (look) => `    public static let ${look} = Palette(
${names.map((name) => `        ${camel(name)}: 0x${colors[name][look].slice(1).toUpperCase()}`).join(',\n')}
    )`
).join('\n\n')}
}

public enum Radius {
${Object.entries(radius)
  .map(([name, size]) => `    public static let ${camel(name)}: Double = ${size}`)
  .join('\n')}
}
`
}

function kotlin({ colors, radius }) {
  const names = Object.keys(colors)
  return `// ${generated}
package io.openwaters.signalk.core

/** Colors as 0xRRGGBB. */
data class Palette(
${names.map((name) => `    val ${camel(name)}: Int,`).join('\n')}
) {
    companion object {
${LOOKS.map(
  (look) => `        val ${look} = Palette(
${names.map((name) => `            ${camel(name)} = 0x${colors[name][look].slice(1).toUpperCase()},`).join('\n')}
        )`
).join('\n\n')}
    }
}

object Radius {
${Object.entries(radius)
  .map(([name, size]) => `    const val ${camel(name)} = ${size}`)
  .join('\n')}
}
`
}

/** Every row that starts with a link to a plugin, as its package name and the name we gave it. */
function namesIn(file) {
  const names = [...text(file).matchAll(/^\| \[([^\]]+)\]\([^)]*\) \| (.+?) \| .+ \|$/gm)].map((row) => [
    row[1],
    row[2]
  ])
  if (!names.length) throw new Error(`${file} names no plugins`)
  // Swift stops the app over a key that is there twice.
  const twice = names.find(([id], i) => names.findIndex(([other]) => other === id) < i)
  if (twice) throw new Error(`${file} lists ${twice[0]} twice`)
  return names
}

const generatedNames = 'Generated from src/plugins/starter-set.md by scripts/tokens.mjs. Change it there.'
const quoted = (name) => JSON.stringify(name).replaceAll('$', '\\$')

const swiftNames = (names) => `// ${generatedNames}

/// What we call the apps people are most likely to have, by package name.
let appNames: [String: String] = [
${names.map(([id, name]) => `    ${JSON.stringify(id)}: ${JSON.stringify(name)}`).join(',\n')}
]
`

const kotlinNames = (names) => `// ${generatedNames}
package io.openwaters.signalk.core

/** What we call the apps people are most likely to have, by package name. */
internal val appNames = mapOf(
${names.map(([id, name]) => `    ${quoted(id)} to ${quoted(name)},`).join('\n')}
)
`

/** What the web says about common values where Signal K says nothing, as the parts of it that the apps use. */
function defaultsIn(file) {
  return Object.entries(JSON.parse(text(file))).map(([path, { displayScale = {}, displayUnits = {} }]) => [
    path,
    Object.entries({
      lower: displayScale.lower,
      upper: displayScale.upper,
      zero: displayScale.zero,
      targetUnit: displayUnits.targetUnit,
      displayFormat: displayUnits.displayFormat
    }).filter(([, value]) => value !== undefined)
  ])
}

const generatedDefaults = 'Generated from src/data/metadata.json by scripts/tokens.mjs. Change it there.'
const aboutDefaults = 'By path. A `*` stands for one part of a path.'
// Kotlin takes 0 for a whole number, and not for one with decimals.
const literal = (value) => (Number.isInteger(value) ? `${value}.0` : quoted(value))

const swiftDefaults = (all) => `// ${generatedDefaults}

/// ${aboutDefaults}
let metaDefaults: [String: Defaults] = [
${all.map(([path, known]) => `    ${JSON.stringify(path)}: Defaults(${known.map(([name, value]) => `${name}: ${JSON.stringify(value)}`).join(', ')})`).join(',\n')}
]
`

const kotlinDefaults = (all) => `// ${generatedDefaults}
package io.openwaters.signalk.core

/** ${aboutDefaults} */
internal val metaDefaults = mapOf(
${all.map(([path, known]) => `    ${quoted(path)} to Defaults(${known.map(([name, value]) => `${name} = ${literal(value)}`).join(', ')}),`).join('\n')}
)
`

const shortNamesIn = (file) => Object.entries(JSON.parse(text(file)))
const generatedShort = 'Generated from src/data/abbreviations.json by scripts/tokens.mjs. Change it there.'
const aboutShort = 'What instruments call the common values, by path. A `*` stands for one part of a path.'

const swiftShort = (names) => `// ${generatedShort}

/// ${aboutShort}
let shortNames: [String: String] = [
${names.map(([path, short]) => `    ${JSON.stringify(path)}: ${JSON.stringify(short)}`).join(',\n')}
]
`

const kotlinShort = (names) => `// ${generatedShort}
package io.openwaters.signalk.core

/** ${aboutShort} */
internal val shortNames = mapOf(
${names.map(([path, short]) => `    ${quoted(path)} to ${quoted(short)},`).join('\n')}
)
`

/**
 * JSON as text in Swift, which reads `"` and `\` as its own when as many `#` follow as the text starts with, so it
 * starts with one more than the JSON has there. In Kotlin's, JSON never has the end.
 */
function swiftText(json) {
  const runs = [...json.matchAll(/["\\](#*)/g)].map(([, run]) => run.length)
  const marks = '#'.repeat(Math.max(0, ...runs) + 1)
  return `${marks}"${json}"${marks}`
}

/** The built-in widgets, in the order the web lists them. */
const widgetsIn = (file) =>
  JSON.parse(text(file)).map((id) => JSON.stringify(JSON.parse(text(file.replace('index.json', `${id}.json`)))))
const generatedWidgets = 'Generated from src/widgets/builtin by scripts/tokens.mjs. Change it there.'

const swiftWidgets = (widgets) => `// ${generatedWidgets}

/// The built-in widgets, each as its file has it.
let builtInWidgets: [String] = [
${widgets.map((widget) => `    ${swiftText(widget)}`).join(',\n')}
]
`

const kotlinWidgets = (widgets) => `// ${generatedWidgets}
package io.openwaters.signalk.core

/** The built-in widgets, each as its file has it. */
internal val builtInWidgets = listOf(
${widgets.map((widget) => `    """${widget.replaceAll('$', () => "${'$'}")}""",`).join('\n')}
)
`

/** The pages of settings that are files, by name, beside their cases. */
const formsIn = (file) =>
  readdirSync(path.dirname(path.join(root, file)))
    .filter((name) => name.endsWith('.json') && name !== path.basename(file))
    .sort()
    .map((name) => [name.replace('.json', ''), JSON.stringify(JSON.parse(text(`${path.dirname(file)}/${name}`)))])
const generatedForms = 'Generated from src/settings/forms by scripts/tokens.mjs. Change it there.'

const swiftForms = (forms) => `// ${generatedForms}

/// The pages of settings, each as its file has it.
let settingsFiles: [String: String] = [
${forms.map(([name, form]) => `    "${name}": ${swiftText(form)}`).join(',\n')}
]
`

const kotlinForms = (forms) => `// ${generatedForms}
package io.openwaters.signalk.core

/** The pages of settings, each as its file has it. */
internal val settingsFiles = mapOf(
${forms.map(([name, form]) => `    "${name}" to """${form.replaceAll('$', () => "${'$'}")}""",`).join('\n')}
)
`

/** What the form for a connection is made of. */
const connectionsIn = (file) => JSON.stringify(JSON.parse(text(file)))
const generatedConnections = 'Generated from src/settings/connection-kinds.json by scripts/tokens.mjs. Change it there.'

const swiftConnections = (kinds) => `// ${generatedConnections}

/// What the form for a connection is made of, as its file has it.
let connectionKinds = ${swiftText(kinds)}
`

const kotlinConnections = (kinds) => `// ${generatedConnections}
package io.openwaters.signalk.core

/** What the form for a connection is made of, as its file has it. */
internal val connectionKinds = """${kinds.replaceAll('$', () => "${'$'}")}"""
`

// Each app reads the copy from the web commit it matches, so a new color here doesn't change it until it catches up.
// The defaults for metadata come straight from the web's files, so that a value reads the same everywhere.
const outputs = [
  { from: 'design/tokens.json', to: 'src/styles/tokens.css', read: tokensIn, write: css },
  { from: 'ios/contract/tokens.json', to: 'ios/Core/Sources/SignalKCore/Tokens.swift', read: tokensIn, write: swift },
  {
    from: 'ios/contract/starter-set.md',
    to: 'ios/Core/Sources/SignalKCore/AppNames.swift',
    read: namesIn,
    write: swiftNames
  },
  {
    from: 'android/contract/tokens.json',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/Tokens.kt',
    read: tokensIn,
    write: kotlin
  },
  {
    from: 'android/contract/starter-set.md',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/AppNames.kt',
    read: namesIn,
    write: kotlinNames
  },
  {
    from: 'src/data/metadata.json',
    to: 'ios/Core/Sources/SignalKCore/MetaDefaults.swift',
    read: defaultsIn,
    write: swiftDefaults
  },
  {
    from: 'src/data/metadata.json',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/MetaDefaults.kt',
    read: defaultsIn,
    write: kotlinDefaults
  },
  {
    from: 'ios/contract/abbreviations.json',
    to: 'ios/Core/Sources/SignalKCore/ShortNames.swift',
    read: shortNamesIn,
    write: swiftShort
  },
  {
    from: 'ios/contract/widgets/index.json',
    to: 'ios/Core/Sources/SignalKCore/BuiltInWidgets.swift',
    read: widgetsIn,
    write: swiftWidgets
  },
  {
    from: 'android/contract/widgets/index.json',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/BuiltInWidgets.kt',
    read: widgetsIn,
    write: kotlinWidgets
  },
  {
    from: 'ios/contract/settings/cases.json',
    to: 'ios/Core/Sources/SignalKCore/SettingsFiles.swift',
    read: formsIn,
    write: swiftForms
  },
  {
    from: 'android/contract/settings/cases.json',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/SettingsFiles.kt',
    read: formsIn,
    write: kotlinForms
  },
  {
    from: 'ios/contract/connections/kinds.json',
    to: 'ios/Core/Sources/SignalKCore/ConnectionKinds.swift',
    read: connectionsIn,
    write: swiftConnections
  },
  {
    from: 'android/contract/connections/kinds.json',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/ConnectionKinds.kt',
    read: connectionsIn,
    write: kotlinConnections
  },
  {
    from: 'android/contract/abbreviations.json',
    to: 'android/core/src/main/kotlin/io/openwaters/signalk/core/ShortNames.kt',
    read: shortNamesIn,
    write: kotlinShort
  }
]

// Every file this writes starts so. One written by hand is never removed.
const isGenerated = (file) =>
  /^(\/\/|\/\*) Generated from \S+ by scripts\/tokens\.mjs\./.test(readFileSync(file, 'utf8'))

let isStale = false
for (const { from, to, read, write } of outputs) {
  const target = path.join(root, to)
  // An app pinned to a commit from before the web had the file has nothing to read, and its code can be from a newer pin.
  if (!existsSync(path.join(root, from))) {
    if (!existsSync(target) || !isGenerated(target)) continue
    if (process.argv.includes('--check')) {
      console.error(`${to} is left from a newer pin: there is no ${from}. Run npm run tokens.`)
      isStale = true
    } else {
      rmSync(target)
      console.log(`Removed ${to}`)
    }
    continue
  }
  const made = write(read(from))
  if (existsSync(target) && readFileSync(target, 'utf8') === made) continue
  if (process.argv.includes('--check')) {
    console.error(`${to} doesn't match ${from}. Run npm run tokens.`)
    isStale = true
  } else {
    mkdirSync(path.dirname(target), { recursive: true })
    writeFileSync(target, made)
    console.log(`Wrote ${to}`)
  }
}
if (isStale) process.exitCode = 1
