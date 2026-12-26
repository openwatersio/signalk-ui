import type { RJSFSchema } from '@rjsf/utils'
import type { Device, Permission, SecurityConfig, User } from '@/server/types'
import { explain } from './schema'

export const PERMISSIONS: { value: Permission; title: string; line: string }[] = [
  { value: 'admin', title: 'Admin', line: 'Can change everything, including settings and plugins' },
  { value: 'readwrite', title: 'Read and write', line: 'Can see the boat’s data and change it, such as steering' },
  { value: 'readonly', title: 'Read only', line: 'Can see the boat’s data' }
]

export const permissionTitle = (value: string) => PERMISSIONS.find((p) => p.value === value)?.title ?? value

const permission: RJSFSchema = {
  type: 'string',
  title: 'Permission',
  default: 'readonly',
  oneOf: PERMISSIONS.map(({ value, title, line }) => ({ const: value, title, description: line }))
}

export const EXPIRATIONS = [
  { const: 'NEVER', title: 'Never' },
  { const: '1d', title: 'After a day' },
  { const: '7d', title: 'After a week' },
  { const: '30d', title: 'After 30 days' },
  { const: '1y', title: 'After a year' }
]

/**
 * Said in full, so the chosen one makes sense without its label. Any other value the server already has stays a choice,
 * so saving doesn't change it.
 */
const expirations = (current?: string) =>
  (current && !EXPIRATIONS.some((e) => e.const === current)
    ? [...EXPIRATIONS, { const: current, title: `After ${current}` }]
    : EXPIRATIONS
  ).map((e) => ({ ...e, title: e.const === 'NEVER' ? 'Never expires' : `Expires ${e.title.toLowerCase()}` }))

/* Users */

export const explainErrors = explain(
  { '.userId': 'Use a name other than “new”, without slashes' },
  { userId: 'Enter a username', password: 'Enter a password' }
)

export const newUserSchema: RJSFSchema = {
  type: 'object',
  required: ['userId', 'password', 'type'],
  properties: {
    // "new" is the address of the page that adds one.
    userId: { type: 'string', title: 'Username', pattern: '^(?![Nn][Ee][Ww]$)[^/\\\\]+$' },
    password: { type: 'string', title: 'Password', format: 'password' },
    type: permission
  }
}

export const userSchema = (canChangePermission: boolean): RJSFSchema => ({
  type: 'object',
  required: ['type'],
  properties: {
    type: { ...permission, readOnly: !canChangePermission },
    password: {
      type: 'string',
      title: 'New password',
      format: 'password',
      description: 'Leave it empty to keep the current one.'
    }
  }
})

const isAdmin = (u: User) => u.type === 'admin'

/**
 * Why a user can't be removed or lose admin, or nothing when they can. The server allows both, and signing everyone out of
 * admin can only be undone by editing its files.
 */
export function whyKeep(target: User, users: User[], me?: string): string | undefined {
  if (target.userId === me) return 'This is you. Sign in as another admin to change it.'
  if (isAdmin(target) && users.filter(isAdmin).length === 1)
    return 'This is the only admin. Make someone else an admin first.'
}

/* Devices */

export const deviceSchema: RJSFSchema = {
  type: 'object',
  required: ['permissions'],
  properties: {
    description: { type: 'string', title: 'Name' },
    permissions: { ...permission, title: 'Permission' }
  }
}

/** What a device calls itself. It can say anything when it asks for access, and the server keeps that unchecked. */
export const descriptionOf = ({ description }: Pick<Device, 'description'>) =>
  typeof description === 'string' ? description : undefined

export const deviceName = (d: Pick<Device, 'description' | 'clientId'>) => descriptionOf(d)?.trim() || d.clientId

export function accessUntil(tokenExpiry?: number, now = Date.now()) {
  if (!tokenExpiry) return 'Never expires'
  const date = new Date(tokenExpiry * 1000)
  const text = date.toLocaleDateString(undefined, { dateStyle: 'medium' })
  return date.getTime() < now ? `Expired ${text}` : `Expires ${text}`
}

/* Security settings */

export const securitySchema = (config: SecurityConfig): RJSFSchema => ({
  type: 'object',
  properties: {
    allow_readonly: {
      type: 'boolean',
      title: 'Allow anyone to view data',
      description: 'Without signing in. They can’t change anything.'
    },
    expiration: {
      type: 'string',
      title: 'Session expiration',
      description: 'How long people stay signed in. A device’s own expiration is set when its request is approved.',
      default: 'NEVER',
      oneOf: expirations(config.expiration)
    },
    allowNewUserRegistration: {
      type: 'boolean',
      title: 'Allow people to request accounts',
      description: 'Their requests show up in Notifications for an admin to answer.'
    },
    allowDeviceAccessRequests: {
      type: 'boolean',
      title: 'Allow devices to request access',
      description: 'Such as a display or phone app. Requests show up in Notifications.'
    },
    allowedCorsOrigins: {
      type: 'string',
      title: 'Allowed websites',
      description:
        'Other sites that may use Signal K, separated by commas, such as https://example.com. Takes effect after a restart.'
    }
  }
})

const SHOWN = [
  'allow_readonly',
  'expiration',
  'allowNewUserRegistration',
  'allowDeviceAccessRequests',
  'allowedCorsOrigins'
]
export const securityToForm = (config: SecurityConfig) =>
  Object.fromEntries(SHOWN.filter((key) => config[key] !== undefined).map((key) => [key, config[key]]))

/** The form only shows some of the settings. The server drops anything it isn't sent, so the rest go back as they were. */
export const securityToServer = (config: SecurityConfig, form: Record<string, unknown>): SecurityConfig => {
  const { immutableConfig: _, devices: _d, ...kept } = config
  return { ...kept, ...form }
}
