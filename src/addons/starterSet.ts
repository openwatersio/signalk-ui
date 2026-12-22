import source from '../../docs/starter-set.md?raw'

export interface StarterEntry {
  name: string
  line: string
  category: number
}

/** Names, short lines and categories we wrote. docs/starter-set.md is the only copy, so editing that table changes the UI. */
export function parseStarterSet(markdown: string) {
  const categories: string[] = []
  const entries = new Map<string, StarterEntry>()
  for (const row of markdown.split('\n')) {
    if (row.startsWith('## ')) categories.push(row.slice(3).trim())
    const cells = /^\| \[([^\]]+)\]\([^)]*\) \| (.+?) \| (.+?) \|$/.exec(row)
    if (cells) entries.set(cells[1]!, { name: cells[2]!, line: cells[3]!, category: categories.length - 1 })
  }
  return { categories, entries }
}

const starterSet = parseStarterSet(source)
export const CATEGORIES = starterSet.categories
export const STARTER_ENTRIES = starterSet.entries
