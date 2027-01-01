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

it('lists every research note in the index', () => {
  const index = `${RESEARCH}/README.md`
  const listed = new Set(linksIn(index).map((link) => path.posix.join(RESEARCH, link.split('#')[0])))
  expect(research().filter((file) => isPage(file) && file !== index && !listed.has(file))).toEqual([])
})
