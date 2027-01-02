export class ServerError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

/** What a request says when the answer is something other than what Signal K gives to it. */
export const NOT_AN_ANSWER = 'Signal K answered with something else.'

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
  /** Signal K answers this one with JSON, as it does every read. */
  answersJson?: boolean
  /** Whether this is what Signal K says when it did what was asked. */
  isAnswer?: (data: unknown) => boolean
}

/**
 * For a save that Signal K answers with a line of text. Each is the same in every version from 2.25 through 2.39 that has
 * the request.
 */
export const says = (line: string) => (data: unknown) => data === line

/** For a save that it answers with `"result": "ok"`. */
export const isOk = (data: unknown) => (data as { result?: unknown } | null)?.result === 'ok'

/** For a save that it answers with nothing, which a page sent in its place never is. */
export const isNothing = says('')

/** Every request to the server goes through here. `path` is absolute, such as `/skServer/plugins`. */
export async function request<T>(
  path: string,
  { method = 'GET', body, signal, answersJson = method === 'GET', isAnswer }: Options = {}
): Promise<T> {
  const response = await fetch(path, {
    method,
    signal,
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
  if (!response.ok)
    throw new ServerError(response.status, plainly(response.status, messageFrom(data) || response.statusText))
  // Signal K answers every read with JSON. Anything else came from something in between, such as a proxy with its
  // sign-in page. Not every save can be told apart by its label: Signal K answers some in plain text
  // (docs/server-issues.md), so those are known by what they say.
  if ((answersJson && !response.headers.get('Content-Type')?.includes('json')) || isAnswer?.(data) === false)
    throw new ServerError(response.status, NOT_AN_ANSWER)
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

/**
 * The server's words for turning a request away are for programs, and one of them is part of a web page. Most come with
 * status 401. Its newer APIs refuse a change with 403 and a word that reads as though nobody were signed in, which they
 * also say to someone who is (`Responses.unauthorised` in the server's `src/api/index.ts` and its Bluetooth API, read in
 * 2.39.0).
 */
export function plainly(status: number, message: string) {
  if (status === 403)
    return message === 'Unauthorised' || message === 'Unauthorized' ? 'You don’t have permission.' : message
  if (status !== 401) return message
  if (message === 'Unauthorized' || message === 'bad auth token') return 'You’re signed out.'
  if (message.startsWith('You do not have permission')) return 'You don’t have permission.'
  return message
}

/** Saves a plugin's whole options file. */
export const savePluginOptions = (id: string, options: unknown) =>
  request(`/skServer/plugins/${encodeURIComponent(id)}/config`, {
    method: 'POST',
    body: options,
    isAnswer: says(`Saved configuration for plugin ${id}`)
  })

/** A package name as the app store endpoints want it: the scope stays its own path segment. */
export const packagePath = (name: string) => name.split('/').map(encodeURIComponent).join('/')
