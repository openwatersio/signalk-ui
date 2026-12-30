// Writes the fixtures that can be checked in: plugins with settings whose license allows copying the schema, with the
// notices those licenses ask for.
// usage: node publish.mjs <schemas dir> <fixtures dir> <packages dir> <out dir> <results of this UI>
import fs from 'node:fs'
const [finalDir, fixturesDir, pkgsDir, outDir, resultsFile] = process.argv.slice(2)
const refused = new Set(
  JSON.parse(fs.readFileSync(resultsFile, 'utf8'))
    .filter((r) => r.refused)
    .map((r) => `${r.package}|${r.stored}`)
)
fs.mkdirSync(outDir, { recursive: true })
// The whole folder is written, LICENSES.md included, so every plugin that has a fixture must be among the schemas.
const has = (dir, name) => fs.existsSync(`${dir}/${name}`)
const json = (dir) => fs.readdirSync(dir).filter((name) => name.endsWith('.json'))
const gone = [...new Set([...json(outDir), ...json(fixturesDir)])].filter((name) => !has(finalDir, name))
if (gone.length) {
  console.error(`Nothing written. These fixtures have no schema in ${finalDir}: ${gone.join(', ')}`)
  process.exit(1)
}
for (const name of fs.readdirSync(outDir))
  if (name.endsWith('.json') || name === 'LICENSES.md') fs.rmSync(`${outDir}/${name}`)
const permissive = (l) =>
  typeof l !== 'string'
    ? null
    : /^mit$/i.test(l)
      ? 'MIT'
      : /^isc$/i.test(l)
        ? 'ISC'
        : /^apache[- ]?v?2(\.?0)?$/i.test(l)
          ? 'Apache-2.0'
          : /^bsd-3-clause$/i.test(l)
            ? 'BSD-3-Clause'
            : null
const MARK = {
  MIT: /Permission is hereby granted, free of charge/,
  ISC: /Permission to use, copy, modify, and\/or distribute/,
  'Apache-2.0': /Apache License/,
  'BSD-3-Clause': /Redistribution and use in source and binary forms/
}
const kept = [],
  left = [],
  notices = []
for (const file of fs.readdirSync(finalDir).sort()) {
  const x = JSON.parse(fs.readFileSync(`${finalDir}/${file}`, 'utf8'))
  const f = JSON.parse(fs.readFileSync(`${fixturesDir}/${file}`, 'utf8'))
  const id = file.replace('.json', '')
  if (!Object.keys(x.schema?.properties ?? {}).length) continue
  let license = permissive(x.license)
  if (!license) {
    left.push(`${x.package} (${typeof x.license === 'string' ? x.license : 'none stated'})`)
    continue
  }
  if (x.package === 'signalk-to-nmea2000') {
    left.push(`${x.package} (too large)`)
    continue
  }
  const dir = `${pkgsDir}/${id}/package`
  const read = (pattern) => {
    const name = fs.readdirSync(dir).find((n) => pattern.test(n))
    return name && fs.lstatSync(`${dir}/${name}`).isFile()
      ? fs.readFileSync(`${dir}/${name}`, 'utf8').replace(/\r/g, '').trim()
      : undefined
  }
  const text = read(/^(licen[cs]e|copying)(\.|$)/i)
  const notice = read(/^notice(\.|$)/i)
  // Some packages name one license in package.json and ship the text of Apache-2.0. Both allow the copy, and both are kept.
  let stated
  if (text && license !== 'Apache-2.0' && MARK['Apache-2.0'].test(text) && !MARK[license].test(text)) {
    stated = license
    license = 'Apache-2.0'
  }
  if (text && !MARK[license].test(text)) {
    left.push(`${x.package} (license file is not ${license})`)
    continue
  }
  if (license === 'BSD-3-Clause' && !text) {
    left.push(`${x.package} (no license text)`)
    continue
  }
  const manifest = JSON.parse(fs.readFileSync(`${dir}/package.json`, 'utf8'))
  const author =
    typeof manifest.author === 'string'
      ? manifest.author.replace(/\s*[<(].*$/, '')
      : typeof manifest.author?.name === 'string'
        ? manifest.author.name
        : undefined
  let copyright
  if (text) {
    const line = text
      .split('\n')
      .map((l) => l.trim())
      .find((l) => /^copyright\b.*\d{4}/i.test(l) && !/\[yyyy\]|\{yyyy\}|<year>/i.test(l))
    if (line) copyright = line.slice(0, 200)
  }
  notices.push({ name: x.package, version: x.version, license, stated, text, notice, copyright, author })
  const out = {
    package: x.package,
    version: x.version,
    license,
    ...(copyright && { copyright }),
    source: f.source,
    ...((x.assumed?.length || x.verdict === 'wrong') && {
      assumed: [
        ...(x.verdict === 'wrong'
          ? ['The schema is put together as the plugin runs. A reviewer wrote it out from the source.']
          : []),
        ...(x.assumed ?? [])
      ]
    }),
    ...(x.runtime && x.verdict === 'runtime' && { incomplete: x.runtime }),
    schema: f.schema,
    ...(f.uiSchema !== undefined && { uiSchema: f.uiSchema }),
    stored: f.stored.map(({ name, configuration }) => ({
      name,
      configuration,
      ...(refused.has(`${x.package}|${name}`) && { saves: false })
    }))
  }
  fs.writeFileSync(`${outDir}/${id}.json`, JSON.stringify(out, null, 2) + '\n')
  kept.push(x.package)
}
const fence = '```'
const STANDARD = {
  MIT: `Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.`,
  ISC: `Permission to use, copy, modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORT, ARISING FROM, OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.`
}
const who = (n) =>
  `- ${n.name} ${n.version}${n.copyright ? `. ${n.copyright}` : n.author && !n.author.includes('@') ? `, by ${n.author}` : ''}`
const apache = notices.filter((n) => n.license === 'Apache-2.0')
const bare = (license) => notices.filter((n) => (n.license === license && !n.text) || n.stated === license)
const parts = [
  `# Licenses of the plugin settings schemas

Each schema in this folder is copied from the npm package its file names, under that package's license. This file keeps what each license asks to go with a copy.

## Apache-2.0

The [LICENSE](../../LICENSE) at the top of this repository is the text of the license these packages are under:

${apache.map((n) => `${who(n)}${n.stated ? `. Its \`package.json\` says ${n.stated}` : ''}${n.notice ? '. Its NOTICE follows.' : ''}`).join('\n')}`
]
for (const n of apache.filter((n) => n.notice))
  parts.push(`### NOTICE of ${n.name}\n\n${fence}text\n${n.notice}\n${fence}`)
for (const license of ['MIT', 'ISC']) {
  if (!bare(license).length) continue
  parts.push(`## ${license}, stated in package.json only

These packages name ${license} as their license in \`package.json\` and have no license file with its text. The text of ${license} follows the list.

${bare(license).map(who).join('\n')}

${fence}text
${STANDARD[license]}
${fence}`)
}
for (const n of notices.filter((n) => n.license !== 'Apache-2.0' && n.text))
  parts.push(
    `## ${n.name} ${n.version}\n\n${n.license}, from the package's license file:\n\n${fence}text\n${n.text}\n${fence}`
  )
fs.writeFileSync(`${outDir}/LICENSES.md`, parts.join('\n\n') + '\n')
console.log('kept', kept.length, 'left out', left.length, left.join(', '))
// These come from what this UI's form did, so each needs a look: is it a set the plugin's schema really rejects?
if (refused.size)
  console.log(
    `marked saves: false, to check by hand:\n${[...refused].map((r) => `  ${r.replace('|', ': ')}`).join('\n')}`
  )
