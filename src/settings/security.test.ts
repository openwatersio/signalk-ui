import { describe, expect, it } from 'vitest'
import { accessUntil, securityToForm, securityToServer, whyKeep } from './security'

const admin = { userId: 'admin', type: 'admin' }
const crew = { userId: 'crew', type: 'readwrite' }

describe('whyKeep', () => {
  it('keeps you from removing yourself', () => {
    expect(whyKeep(admin, [admin, { userId: 'b', type: 'admin' }], 'admin')).toMatch(/This is you/)
  })

  it('keeps the only admin', () => {
    expect(whyKeep(admin, [admin, crew], 'crew')).toMatch(/only admin/)
  })

  it('lets anyone else go', () => {
    expect(whyKeep(crew, [admin, crew], 'admin')).toBeUndefined()
    expect(whyKeep(admin, [admin, { userId: 'b', type: 'admin' }], 'b')).toBeUndefined()
  })
})

describe('accessUntil', () => {
  const now = Date.UTC(2026, 5, 1)
  it('says when access ends, or ended', () => {
    expect(accessUntil(undefined, now)).toBe('Never expires')
    expect(accessUntil(now / 1000 + 86_400 * 30, now)).toMatch(/^Until /)
    expect(accessUntil(now / 1000 - 60, now)).toMatch(/^Expired /)
  })
})

describe('security settings', () => {
  const config = {
    allow_readonly: false,
    expiration: 'NEVER',
    acls: [{ context: 'vessels.self', resources: [] }],
    oidc: { enabled: false },
    devices: [{ clientId: 'x' }],
    immutableConfig: false
  }

  it('shows only what the form edits', () => {
    expect(securityToForm(config)).toEqual({ allow_readonly: false, expiration: 'NEVER' })
  })

  it('sends back what the form doesn’t show, because the server drops anything it isn’t sent', () => {
    const sent = securityToServer(config, { allow_readonly: true, expiration: '7d' })
    expect(sent).toMatchObject({ allow_readonly: true, expiration: '7d', acls: config.acls, oidc: config.oidc })
    expect(sent).not.toHaveProperty('devices')
    expect(sent).not.toHaveProperty('immutableConfig')
  })
})
