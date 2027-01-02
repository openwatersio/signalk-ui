import type { RJSFSchema } from '@rjsf/utils'
import type { Device, Permission, SecurityConfig, User } from '@/server/types'
import { asFile, restartFor, schemaFor, toForm, toServer } from './binding'
import securityFile from './forms/security.json'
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

/* Users */

export const USERNAME_RULE = 'Use a name other than “new”, without slashes'

export const explainErrors = explain(
  { '.userId': USERNAME_RULE },
  { userId: 'Enter a username', password: 'Enter a password' }
)

/** What the standard admin UI says about it. */
export const SETUP_CODE = {
  title: 'Setup code',
  description:
    'Enter the setup code the server printed to its console output (service or container log) when it started.'
}

/** "new" is the address of the page that adds one. Signal K drops the spaces around a name. */
export const USERNAME = '^(?!\\s*[Nn][Ee][Ww]\\s*$)[^/\\\\]+$'

export const username: RJSFSchema = {
  type: 'string',
  title: 'Username',
  pattern: USERNAME
}

export const newUserSchema: RJSFSchema = {
  type: 'object',
  required: ['userId', 'password', 'type'],
  properties: {
    userId: username,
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

const file = asFile(securityFile)

export const securitySchema = (config: SecurityConfig): RJSFSchema => schemaFor(file, config)

export const securityToForm = (config: SecurityConfig) => toForm(file, config)

/** The form only shows some of the settings. The server drops anything it isn't sent, so the rest go back as they were. */
export const securityToServer = (config: SecurityConfig, form: Record<string, unknown>) =>
  toServer(file, config, form) as SecurityConfig

/** The name a restart is asked for under, when what was saved waits for one. */
export const securityRestart = (config: SecurityConfig, form: Record<string, unknown>) => restartFor(file, config, form)

/** What it means that security is disabled, for an admin. */
export const NO_SECURITY = 'Anyone on the boat’s network can change anything. Enable security to have people sign in.'
