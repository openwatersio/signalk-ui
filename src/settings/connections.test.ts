import { describe, expect, it } from 'vitest'
import type { Connection } from '@/server/types'
import { connectionSchema, toForm, toServer, typeTitle } from './connections'

const nmea: Connection = {
  id: 'plotter',
  type: 'NMEA0183',
  enabled: true,
  logging: false,
  editable: true,
  options: { type: 'tcp', host: '10.0.0.5', port: 10110, talkerGroups: { gps: ['GP'] }, validateChecksum: true }
}

describe('connections', () => {
  it('names the type and how it connects', () => {
    expect(typeTitle(nmea)).toBe('NMEA 0183 · TCP, from another device')
    expect(typeTitle({ type: 'FileStream' })).toBe('Playback from a file')
  })

  it('sends back settings the form doesn’t show, which the server would drop', () => {
    const form = { ...toForm(nmea), host: '10.0.0.6' }
    expect(toServer(form, nmea)).toEqual({
      id: 'plotter',
      enabled: true,
      logging: false,
      type: 'NMEA0183',
      options: { type: 'tcp', host: '10.0.0.6', port: 10110, talkerGroups: { gps: ['GP'] }, validateChecksum: true },
      originalId: 'plotter'
    })
  })

  it('starts over when it connects a different way', () => {
    const form = { ...toForm(nmea), kind: 'serial', device: '/dev/ttyUSB0', host: '10.0.0.5' }
    expect(toServer(form, nmea).options).toEqual({ type: 'serial', device: '/dev/ttyUSB0', baudrate: 4800 })
  })

  it('keeps a way of connecting it doesn’t know as a choice', () => {
    const odd = { ...nmea, options: { type: 'mystery' } }
    expect(JSON.stringify(connectionSchema([], odd))).toContain('"const":"mystery"')
  })

  it('keeps a self handling it doesn’t offer as a choice', () => {
    const remote: Connection = { id: 'other', type: 'SignalK', options: { type: 'ws', selfHandling: 'manualSelf' } }
    expect(JSON.stringify(connectionSchema([], remote))).toContain('"const":"manualSelf"')
  })

  it('keeps the boat set by hand when it connects a different way', () => {
    const remote: Connection = {
      id: 'other',
      type: 'SignalK',
      options: { type: 'ws', host: 'a', selfHandling: 'manualSelf', remoteSelf: 'vessels.urn:x' }
    }
    expect(toServer({ ...toForm(remote), kind: 'tcp' }, remote).options).toMatchObject({
      type: 'tcp',
      selfHandling: 'manualSelf',
      remoteSelf: 'vessels.urn:x'
    })
  })

  it('lets a connection named elsewhere keep its name', () => {
    const named = { ...nmea, id: 'nav.plotter' }
    expect(JSON.stringify(connectionSchema([], named))).not.toContain('pattern')
    expect(JSON.stringify(connectionSchema([], nmea))).toContain('pattern')
  })

  it('reads a playback file', () => {
    const file: Connection = { id: 'f', type: 'FileStream', options: { dataType: 'NMEA0183', filename: '/x.log' } }
    expect(toServer(toForm(file), file).options).toEqual({ dataType: 'NMEA0183', filename: '/x.log' })
  })
})
