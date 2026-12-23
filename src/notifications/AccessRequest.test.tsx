import { expect, it } from 'vitest'
import type { AccessRequest } from '@/server/types'
import { requestTitle } from './AccessRequest'

it('names a device by its id when what it says of itself isn’t words', () => {
  const from = (accessDescription: unknown) =>
    requestTitle({ requestId: '1', accessIdentifier: 'mast', accessDescription } as AccessRequest)
  expect(from(' Mast display ')).toBe('Mast display wants access')
  for (const said of [7, { a: 1 }, ' ', null, undefined]) expect(from(said)).toBe('mast wants access')
})
