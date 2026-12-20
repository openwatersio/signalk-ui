import type { LogLine } from '@/server/types'
import type { Extension } from './model'

// oxlint-disable-next-line no-control-regex
const COLOR_CODES = /\u001b\[[0-9;]*m/g
export const plainText = (row: string) => row.replace(COLOR_CODES, '').trimEnd()

/** The server labels what a plugin logs with its package name or id. Some lines, such as the rest of a crash report, have no label. */
export function linesAbout(log: readonly LogLine[], e: Extension) {
  const labels = [e.id, e.installed?.plugin?.id]
    .filter((label) => label !== undefined)
    .map((label) => new RegExp(`(^|[^\\w/-])${escape(label)}($|[^\\w/-])`, 'i'))
  return log.filter(({ row }) => labels.some((label) => label.test(plainText(row))))
}

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\/-]/g, '\\$&')
