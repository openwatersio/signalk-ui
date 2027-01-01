import { describe, expect, it } from 'vitest'
import validator from '@rjsf/validator-ajv8'
import contract from '../../test/contract/connections.json'
import type { Connection, Status } from '@/server/types'
import {
  connectionSchema,
  describeFound,
  foundForm,
  healthOf,
  notAdded,
  toForm,
  toServer,
  typeTitle
} from './connections'

const nmea: Connection = {
  id: 'plotter',
  type: 'NMEA0183',
  enabled: true,
  logging: false,
  editable: true,
  options: { type: 'tcp', host: '10.0.0.5', port: 10110, talkerGroups: { gps: ['GP'] }, validateChecksum: true }
}

describe('connections', () => {
  it.each(contract.titles)('says that $type with $kind is $expected', ({ type, kind, expected }) => {
    expect(typeTitle({ type, options: kind ? { type: kind } : undefined })).toBe(expected)
  })

  it.each(contract.health)('$name', ({ connection, statuses, rate, expected }) => {
    expect(healthOf(connection as Connection, statuses as Status[] | undefined, rate)).toEqual(expected)
  })

  it('reads ports and speeds that were saved as text', () => {
    const typed = { ...nmea, options: { ...nmea.options, port: '10110', baudrate: '' } }
    expect(toForm(typed)).toMatchObject({ port: 10110, baudrate: undefined })
  })

  it('offers what needs canboat only with canboat, unless it is what the connection uses', () => {
    const canboat: Connection = { id: 'n2k', type: 'NMEA2000', options: { type: 'canbus', interface: 'can0' } }
    const offers = (...args: Parameters<typeof connectionSchema>) =>
      ['ngt-1', 'canbus'].filter((kind) => JSON.stringify(connectionSchema(...args)).includes(`"const":"${kind}"`))
    expect(offers([])).toEqual([])
    expect(offers([], undefined, true)).toEqual(['ngt-1', 'canbus'])
    expect(offers([], canboat)).toEqual(['canbus'])
    expect(offers([], { ...canboat, options: { type: 'mystery' } })).toEqual([])
    const file: Connection = { id: 'f', type: 'FileStream', options: { dataType: 'NMEA2000', filename: '/x.log' } }
    const readsFiles = (...args: Parameters<typeof connectionSchema>) =>
      JSON.stringify(connectionSchema(...args)).includes('"title":"NMEA 2000, read by canboat"')
    expect([readsFiles([]), readsFiles([], undefined, true), readsFiles([], file)]).toEqual([false, true, true])
    // Its fields show, where a way of connecting this doesn't know has none.
    expect(toServer({ ...toForm(canboat), interface: 'can1' }, canboat).options!.interface).toBe('can1')
  })

  it('clears a password, which the server keeps when it is left out', () => {
    const gateway: Connection = {
      id: 'ipg',
      type: 'NMEA2000',
      options: { type: 'maretron-ipg-canboatjs', host: 'ipg100', port: 6543, password: 'secret' }
    }
    const save = (password?: string) => toServer({ ...toForm(gateway), password }, gateway).options!.password
    expect(save()).toBe('')
    expect(save('other')).toBe('other')
    // One the form doesn't show stays.
    const other = { ...gateway, options: { type: 'mystery', password: 'secret' } }
    expect(toServer(toForm(other), other).options!.password).toBe('secret')
    expect(toServer({ id: 'new', type: 'NMEA2000', kind: 'maretron-ipg-canboatjs' }).options).toEqual({
      type: 'maretron-ipg-canboatjs',
      host: 'ipg100',
      port: 6543,
      useCanName: true
    })
  })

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

  describe('settings that aren’t on the form', () => {
    const gateway: Connection = {
      id: 'n2k',
      type: 'NMEA2000',
      options: { type: 'ydwg02-canboatjs', host: '10.0.0.5', port: 1457 }
    }
    const withOptions = (options: Record<string, unknown>) => ({
      ...gateway,
      options: { ...gateway.options, ...options }
    })
    const save = (changes: Record<string, unknown>, original: Connection) =>
      toServer({ ...toForm(original), ...changes }, original).options

    it.each([
      ['NMEA2000', { kind: 'ngt-1-canboatjs' }, { useCanName: true }],
      ['NMEA2000', { kind: 'ydwg02-canboatjs' }, { useCanName: true, createDevice: true }],
      ['NMEA0183', { kind: 'tcp' }, { mxpgnBusOrder: false }],
      ['FileStream', {}, { useCanName: true }]
    ])('sets them on a new %s connection: %o', (type, form, options) => {
      expect(toServer({ id: 'new', type, ...form }).options).toMatchObject(options)
    })

    it('leaves a saved connection without them as it is', () => {
      expect(save({ host: '10.0.0.6' }, gateway)).toEqual({ ...gateway.options, host: '10.0.0.6' })
    })

    it('leaves them as they are when it connects a different way', () => {
      const usb = { kind: 'ydwg02-usb-canboatjs', device: '/dev/ttyUSB0' }
      expect(save(usb, gateway)).toEqual({ type: 'ydwg02-usb-canboatjs', device: '/dev/ttyUSB0' })
      expect(save(usb, withOptions({ useCanName: true, createDevice: false }))).toEqual({
        type: 'ydwg02-usb-canboatjs',
        device: '/dev/ttyUSB0',
        useCanName: true,
        createDevice: false
      })
    })

    it('sets one that its old way of connecting never had', () => {
      const actisense = { ...gateway, options: { type: 'ngt-1-canboatjs', device: '/dev/ttyUSB0' } }
      expect(save({ kind: 'ydwg02-canboatjs', host: 'a', port: 1457 }, actisense)).toEqual({
        type: 'ydwg02-canboatjs',
        host: 'a',
        port: 1457,
        createDevice: true
      })
    })

    it('keeps a byte order saved under its older name', () => {
      const older = { ...nmea, options: { ...nmea.options, littleEndianMXPGN: true } }
      expect(save({ kind: 'udp', port: 10110 }, older)).toEqual({ type: 'udp', port: 10110, littleEndianMXPGN: true })
    })

    it('drops one that only its old way of connecting had', () => {
      const options = save({ kind: 'navlink2-tcp-canboatjs' }, withOptions({ useCanName: true, createDevice: true }))
      expect(options).toEqual({ type: 'navlink2-tcp-canboatjs', host: '10.0.0.5', port: 1457, useCanName: true })
    })

    it('starts them over when the connection becomes another type', () => {
      expect(save({ type: 'NMEA2000', kind: 'canbus-canboatjs', interface: 'can0' }, nmea)).toEqual({
        type: 'canbus-canboatjs',
        interface: 'can0',
        useCanName: true
      })
    })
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
    expect(connectionSchema([], named).properties!.id).not.toHaveProperty('pattern')
    expect(connectionSchema([], nmea).properties!.id).toHaveProperty('pattern')
  })

  it('reads a playback file', () => {
    const file: Connection = { id: 'f', type: 'FileStream', options: { dataType: 'NMEA0183', filename: '/x.log' } }
    expect(toServer(toForm(file), file).options).toEqual({ dataType: 'NMEA0183', filename: '/x.log' })
  })
})

describe('what Signal K found on the network', () => {
  const signalK = (type: string, port: number): Connection => ({
    id: `${type}-openplotter.local:${port} (10.0.0.9)`,
    type: 'SignalK',
    enabled: false,
    options: { type, host: 'openplotter.local', port, address: '10.0.0.9' }
  })
  const zeus: Connection = {
    id: 'Zeus (12345)',
    type: 'NMEA0183',
    enabled: true,
    options: { type: 'tcp', host: '10.0.0.5', port: 10110 }
  }

  it('is listed by name and type, and by how it connects when two are alike', () => {
    const lines = (...found: Connection[]) => describeFound(found).map(({ name, line }) => [name, line])
    expect(lines(zeus, signalK('ws', 3000))).toEqual([
      ['Zeus (12345)', 'NMEA 0183'],
      ['openplotter.local', 'Signal K']
    ])
    expect(lines(signalK('ws', 3000), signalK('wss', 3443))).toEqual([
      ['openplotter.local', 'Signal K · WebSocket'],
      ['openplotter.local', 'Signal K · Secure WebSocket']
    ])
  })

  it('starts as Signal K offers it, with a name that can be used', () => {
    const named = (id: string, existing: string[] = []) =>
      foundForm(
        { ...zeus, id },
        existing.map((each) => ({ ...zeus, id: each }))
      ).id
    expect(named('Zeus (12345)')).toBe('Zeus-12345')
    expect(named('Maretron-IPG-10.0.0.5')).toBe('Maretron-IPG-10-0-0-5')
    expect(named('New.local')).toBe('New-2')
    expect(named('WLN10', ['WLN10', 'WLN10-2'])).toBe('WLN10-3')
    expect(foundForm({ ...zeus, enabled: true }, []).enabled).toBe(true)
    expect(foundForm({ ...zeus, enabled: undefined }, []).enabled).toBe(true)
    expect(foundForm({ ...signalK('ws', 3000), enabled: undefined }, []).enabled).toBe(false)
    expect(foundForm({ ...signalK('ws', 3000), enabled: false }, [])).toMatchObject({
      id: 'openplotter',
      enabled: false,
      kind: 'ws',
      port: 3000
    })
  })

  it('leaves out what is already a connection', () => {
    const wlan: Connection = { id: 'WLN10', type: 'NMEA0183', options: { type: 'udp', port: '2000' } }
    const saved = (c: Connection, options: object) => ({ ...c, id: 'mine', options: { ...c.options, ...options } })
    const found = [wlan, zeus, signalK('ws', 3000)]
    expect(notAdded(found, [])).toEqual(found)
    expect(notAdded(found, [saved(wlan, { port: 2000 }), saved(signalK('ws', 3000), { host: '10.0.0.9' })])).toEqual([
      zeus
    ])
    expect(notAdded([zeus], [saved(zeus, { host: '10.0.0.6' })])).toEqual([zeus])
  })

  it('only listens to a gateway without an address, and keeps asking for one that was set', () => {
    const gateway: Connection = {
      id: 'YDGW',
      type: 'NMEA2000',
      options: { type: 'ydwg02-udp-canboatjs', port: '2002' }
    }
    const form = foundForm(gateway, [])
    expect(toServer(form).options).toMatchObject({ useCanName: true, port: 2002 })
    expect(toServer(form).options).not.toHaveProperty('createDevice')
    expect(toServer({ ...form, host: '10.0.0.7' }).options!.createDevice).toBe(true)
    // One that got its address later sends too.
    const listening = { ...gateway, options: toServer(form).options }
    expect(toServer({ ...toForm(listening), host: '10.0.0.7' }, listening).options!.createDevice).toBe(true)
    expect(toServer(toForm(listening), listening).options).not.toHaveProperty('createDevice')
    const isValid = (form: object, current?: Connection) => {
      const schema = connectionSchema([], current)
      return validator.isValid(schema, form, schema)
    }
    expect(isValid(form)).toBe(true)
    expect(isValid(form, { ...gateway, options: { ...gateway.options, host: '10.0.0.7' } })).toBe(false)
  })
})
