// Builds src/data/catalog.json from a saved /skServer/appstore/available response and the starter set.
// Usage: npm run data -- path/to/available.json
import fs from 'node:fs'

const { available } = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'))
const icons = new Set(fs.readdirSync('src/icons'))

const overrides = new Map()
const categories = []
for (const line of fs.readFileSync('../../docs/starter-set.md', 'utf8').split('\n')) {
  if (line.startsWith('## ')) categories.push(line.slice(3))
  const m = line.match(/^\| \[([^\]]+)\]\([^)]*\) \| (.+?) \| (.+?) \|$/)
  if (m) overrides.set(m[1], { name: m[2], line: m[3], cat: categories.length - 1 })
}

// Only the catalog's specific categories map to one of ours. "Utility" says nothing useful.
const FROM = { 'Chart Plotters': 0, 'Plotter Extensions': 0, AIS: 2, Weather: 3, Instruments: 4, Cloud: 7, Notifications: 8, 'Digital Switching': 8, 'NMEA 2000': 9, 'NMEA 0183': 9, 'Database & History': 9 }
const BUNDLED = new Set(['@mxtommy/kip', '@signalk/app-dock', '@signalk/course-provider', '@signalk/freeboard-sk', '@signalk/instrumentpanel', '@signalk/resources-provider', '@signalk/set-system-time', '@signalk/signalk-to-nmea0183', '@signalk/udp-nmea-plugin', 'signalk-n2kais-to-nmea0183', 'signalk-to-nmea2000'])

const recommended = {}
for (const p of available) for (const r of p.recommends ?? []) recommended[r] = (recommended[r] ?? 0) + 1
const signals = p => [p.indicators?.rawMetrics?.downloadsPerWeek ?? 0, p.indicators?.rawMetrics?.stars ?? 0, recommended[p.name] ?? 0].map(n => Math.log2(1 + n))
const rest = available.filter(p => !BUNDLED.has(p.name)).map(signals)
const max = [0, 1, 2].map(i => Math.max(...rest.map(s => s[i])))

const tidy = s => s.replace(/^signal ?k[- ]+(?=[A-Z0-9])/i, '').replace(/\s+/g, ' ').trim()
const fromPackage = n => {
  const s = n.replace(/^@[^/]+\//, '').replace(/^signalk-/, '').replace(/-(plugin|signalk)$/, '').replace(/[-_]+/g, ' ')
  return s.charAt(0).toUpperCase() + s.slice(1)
}
// "Signal K plugin that logs trips" becomes "logs trips". Anything that doesn't read as a sentence afterwards is left alone.
const firstLine = s => {
  const text = (s ?? '').replace(/\s+/g, ' ').trim()
  const cut = text.replace(/^(an? |the )?(signal ?k )?(node )?(server )?(plugin|webapp)( (that|to|which))[:\s-]+/i, '')
  return tidy(cut)
}
const cap = s => s.charAt(0).toUpperCase() + s.slice(1)

const catalog = available.map(p => {
  const o = overrides.get(p.name)
  const file = `${p.name.replace(/^@/, '').replaceAll('/', '-')}.webp`
  const ok = id => p.indicators?.checks?.find(c => c.id === id)?.status
  return {
    id: p.name,
    name: o?.name ?? (p.displayName ? tidy(p.displayName) : fromPackage(p.name)),
    line: o?.line ?? cap(firstLine(p.description)),
    cat: o?.cat ?? p.categories.map(c => FROM[c]).find(c => c !== undefined),
    picked: !!o,
    icon: icons.has(file) ? file : undefined,
    bundled: BUNDLED.has(p.name) || undefined,
    rank: +signals(p).reduce((t, s, i) => t + Math.min(1, s / max[i]), 0).toFixed(3),
    updated: p.updated.slice(0, 10),
    version: p.version,
    by: (p.author || p.githubUrl?.split('/')[3] || '').replace(/\s*[<(].*$/, ''),
    about: p.description,
    keywords: p.keywords.filter(k => !/^signalk-/.test(k)).join(' '),
    shots: p.screenshots?.slice(0, 6),
    url: p.githubUrl || p.npmUrl,
    starts: ['compatible', 'loads', 'activates'].every(c => ok(c) === 'ok') ? true : ['compatible', 'loads', 'activates'].some(c => ok(c) === 'fail') ? false : undefined,
  }
})
fs.writeFileSync('src/data/catalog.json', JSON.stringify({ taken: '2026-12-20', categories, catalog }))
console.log(`${catalog.length} extensions, ${overrides.size} picked`)
console.log(catalog.filter(e => !e.bundled).sort((a, b) => b.rank - a.rank).slice(0, 12).map(e => `${e.rank} ${e.name} (${e.id})${e.picked ? '' : ' NOT PICKED'}`).join('\n'))
