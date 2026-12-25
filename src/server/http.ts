export class ServerError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

interface Options {
  method?: 'GET' | 'HEAD' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  /** Sent to the end even if the page is left meanwhile. Browsers take no more than 64 KB this way. */
  keepalive?: boolean
}

/** Every request to the server goes through here. `path` is absolute, such as `/skServer/plugins`. */
export async function request<T>(path: string, { method = 'GET', body, signal, keepalive }: Options = {}): Promise<T> {
  const response = await fetch(path, {
    method,
    signal,
    keepalive,
    credentials: 'same-origin',
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body)
  }).catch((error: unknown) => {
    if (signal?.aborted) throw error
    throw new ServerError(0, 'Can’t reach the server.')
  })
  const text = await response.text()
  let data: unknown = text
  try {
    data = JSON.parse(text)
  } catch {
    // Some endpoints answer in plain text.
  }
  if (!response.ok) throw new ServerError(response.status, plainly(messageFrom(data) || response.statusText))
  return data as T
}

/**
 * Whether the server has a page for a frame to show. `none` is no answer at all. One that leads elsewhere, or that can't
 * be asked about without being read, is there.
 */
export async function hasPage(path: string, signal?: AbortSignal): Promise<'yes' | 'no' | 'none'> {
  const response = await fetch(path, { method: 'HEAD', signal, credentials: 'same-origin', redirect: 'manual' }).catch(
    () => undefined
  )
  if (!response) return 'none'
  return response.ok || response.type === 'opaqueredirect' || [405, 501].includes(response.status) ? 'yes' : 'no'
}

function messageFrom(data: unknown): string {
  if (typeof data === 'string') return data.startsWith('<') ? '' : data
  if (data && typeof data === 'object') {
    const { message, error } = data as { message?: unknown; error?: unknown }
    if (typeof message === 'string') return message
    if (typeof error === 'string') return error
  }
  return ''
}

/** The server's words for turning a request away are for programs, and one of them is part of a web page. */
export function plainly(message: string) {
  if (message === 'Unauthorized' || message === 'bad auth token') return 'You’re signed out.'
  if (message.startsWith('You do not have permission')) return 'You don’t have permission.'
  return message
}

/** A package name as the app store endpoints want it: the scope stays its own path segment. */
export const packagePath = (name: string) => name.split('/').map(encodeURIComponent).join('/')
