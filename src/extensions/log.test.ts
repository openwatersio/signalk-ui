import { expect, it } from 'vitest'
import { plugin } from '@/test/samples'
import { linesAbout } from './log'
import { buildExtensions } from './model'

it('finds lines labeled with the package or plugin, without catching longer names', () => {
  const [kip] = buildExtensions({ plugins: [plugin('@mxtommy/kip', { id: 'kip' })] })
  const rows = [
    '\u001b[32m@mxtommy/kip\u001b[0m started',
    'kip: ready',
    'skipper: hello',
    'signalk-kip-extras: hi',
    'GET /'
  ]
  expect(
    linesAbout(
      rows.map((row) => ({ ts: '', row })),
      kip!
    ).map((l) => l.row)
  ).toEqual(rows.slice(0, 2))
})
