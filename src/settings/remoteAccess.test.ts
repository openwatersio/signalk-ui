import { expect, it } from 'vitest'
import type { Connection } from '@/server/types'
import { toForm, toServer } from './connections'
import { answerOf, remoteOf } from './remoteAccess'

const connection: Connection = {
  id: 'openplotter',
  type: 'SignalK',
  options: { type: 'wss', host: 'openplotter.local', port: '3443', selfsignedcert: true, token: 'secret' }
}

it('asks only a server that takes a token', () => {
  const form = toForm(connection)
  expect(remoteOf(form)).toEqual({ host: 'openplotter.local', port: 3443, useTLS: true, selfsignedcert: true })
  expect(remoteOf({ ...form, kind: 'ws' })?.useTLS).toBe(false)
  expect(remoteOf({ ...form, kind: 'tcp' })).toBeUndefined()
  expect(remoteOf({ ...form, host: undefined })).toBeUndefined()
})

it('reads the answer, and gives up on one that has gone', () => {
  const asked = { id: 'a', at: 0 }
  const hour = 3_600_000
  expect(answerOf({ state: 'PENDING' }, asked, 2 * hour)).toEqual({ is: 'pending' })
  expect(answerOf({ state: 'ERROR' }, asked, hour)).toEqual({ is: 'pending' })
  expect(answerOf({ state: 'ERROR' }, asked, 2 * hour)).toEqual({ is: 'expired' })
  expect(answerOf({ state: 'COMPLETED', accessRequest: { permission: 'DENIED' } }, asked)).toEqual({ is: 'denied' })
  expect(answerOf({ state: 'COMPLETED', accessRequest: { permission: 'APPROVED', token: 't' } }, asked)).toEqual({
    is: 'approved',
    token: 't'
  })
  expect(answerOf({ state: 'COMPLETED', accessRequest: { permission: 'DENIED', token: 't' } }, asked).is).toBe('denied')
})

it('saves a token, clears it, and keeps it when only the protocol changes', () => {
  const save = (more: object) => toServer({ ...toForm(connection), ...more }, connection).options!.token
  expect(save({})).toBe('secret')
  expect(save({ token: 'another' })).toBe('another')
  // The server keeps what it has for anything left out.
  expect(save({ token: undefined })).toBe('')
  expect(save({ kind: 'ws' })).toBe('secret')
  // One that was cleared looks the same as one that never was.
  expect(toForm({ ...connection, options: { ...connection.options, token: '' } }).token).toBeUndefined()
  const without = { ...connection, options: { ...connection.options, token: undefined } }
  expect(toServer(toForm(without), without).options).not.toHaveProperty('token', '')
})
