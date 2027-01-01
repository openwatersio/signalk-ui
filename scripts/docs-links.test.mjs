import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const RESEARCH = 'docs/research'

/** Every file in a folder, named from the root. */
const filesIn = (folder) =>
  readdirSync(path.join(root, folder), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)).split(path.sep).join('/'))

/** What git ignores there isn't ours to name. */
const research = () => filesIn(RESEARCH).filter((file) => !file.includes('/local/'))

const isPage = (file) => file.endsWith('.md')
const pages = ['README.md', 'CONTRIBUTING.md', ...filesIn('docs').filter(isPage)]

/** A page without its comments and blocks of code, where a # isn't a heading and a link isn't one. */
const textOf = (file) =>
  readFileSync(path.join(root, file), 'utf8')
    .replaceAll('\r\n', '\n')
    .replace(/<!--[^]*?-->/g, '')
    .replace(/^ *(```+|~~~+)[^]*?^ *\1/gm, '')

/** What GitHub calls each heading in an address. One used again gets a number. */
function headingsIn(file) {
  const used = new Map()
  return new Set(
    [...textOf(file).matchAll(/^#{1,6} +(.+?) *$/gm)].map(([, heading]) => {
      const slug = heading
        .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M} _-]/gu, '')
        .replaceAll(' ', '-')
      const before = used.get(slug) ?? 0
      used.set(slug, before + 1)
      return before ? `${slug}-${before}` : slug
    })
  )
}

/** The links in a page to another file or heading here, leaving out the ones in inline code. */
const linksIn = (file) =>
  [
    ...textOf(file)
      .replace(/`[^`\n]*`/g, '')
      .matchAll(/\]\((?:<([^>\n]+)>|([^)\s]+))|\b(?:src|href)="([^"]+)"|^\[[^\]]+\]: +(\S+)/gm)
  ]
    .map(([, ...found]) => found.find(Boolean))
    .filter((link) => !/^([a-z][a-z+.-]*:|\/\/)/i.test(link))

it('has no broken links between docs', () => {
  const broken = pages.flatMap((page) =>
    linksIn(page)
      .filter((link) => {
        const [file, heading] = link.split('#').map(decodeURIComponent)
        const target = file ? path.posix.join(file.startsWith('/') ? '' : path.posix.dirname(page), file) : page
        if (!existsSync(path.join(root, target))) return true
        return !!heading && isPage(target) && !headingsIn(target).has(heading)
      })
      .map((link) => `${page}: ${link}`)
  )
  expect(broken).toEqual([])
})

it('names no research after the order it was done in', () => {
  expect(research().filter((file) => /\/\d/.test(file))).toEqual([])
})

const index = `${RESEARCH}/README.md`
const notes = research().filter((file) => isPage(file) && file !== index)

it('lists every research note in the index', () => {
  const listed = new Set(linksIn(index).map((link) => path.posix.join(RESEARCH, link.split('#')[0])))
  expect(notes.filter((note) => !listed.has(note))).toEqual([])
})

/** A note's title, its question, and the three lines under it. */
const HEADER = /^# \S.*\n\n(?!- )\S[^]*?\n\n- \*\*Examined:\*\* (\S.*)\n- \*\*Versions:\*\* \S.*\n- \*\*Informs:\*\* \S/
const headerOf = (note) => HEADER.exec(textOf(note).split(/^## /m)[0])

it('starts every research note with its question, what was examined, at which versions, and what it informs', () => {
  expect(notes.filter((note) => !headerOf(note))).toEqual([])
})

/** The first and last day a text names. */
function daysIn(text = '') {
  const days = (text.match(/\d{4}-\d{2}-\d{2}/g) ?? []).sort()
  return [days[0], days.at(-1)].join()
}

it('dates each research note, the same in the index as in the note', () => {
  const rows = textOf(index).split('\n')
  const differ = notes.filter((note) => {
    const row = rows.find((row) => row.includes(`(${path.posix.relative(RESEARCH, note)})`))
    const examined = daysIn(headerOf(note)?.[1])
    return examined === ',' || examined !== daysIn(row)
  })
  expect(differ).toEqual([])
})
