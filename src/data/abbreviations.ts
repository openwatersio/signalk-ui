import { pathName } from '@/lib/names'
import abbreviations from './abbreviations.json'
import type { Item } from './model'

/**
 * What instruments call the common values, by path, where `*` stands for one part of it. Only names a sailor knows
 * on sight are here: a code nobody recognizes says less than a name cut short. The server names these only in the
 * prose of a description.
 */
const ABBREVIATIONS: Record<string, string> = abbreviations

const PATTERNS = Object.entries(ABBREVIATIONS)
  .filter(([path]) => path.includes('*'))
  .map(([path, short]) => [new RegExp(`^${path.replaceAll('.', '\\.').replaceAll('*', '([^.]+)')}$`), short] as const)

/** Which of several the value belongs to goes with its short name, so two engines aren't both "RPM". */
function ofInstance(path: string) {
  for (const [pattern, short] of PATTERNS) {
    const instance = pattern.exec(path)?.[1]
    if (instance) return `${pathName(instance)} ${short}`
  }
}

/** A value's short name: the one set for it, then the usual one for its path, then one its description gives. */
export function shortName(item: Pick<Item, 'path' | 'meta'>): string | undefined {
  return (
    item.meta?.shortName ||
    ABBREVIATIONS[item.path] ||
    ofInstance(item.path) ||
    item.meta?.description?.match(/Commonly abbreviated ([A-Z]{2,5})\b/)?.[1]
  )
}
