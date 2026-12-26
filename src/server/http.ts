export class ServerError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

/** What a read says when the answer is something other than what was asked for. */
export const NOT_AN_ANSWER = 'Signal K answered with something else.'

/** What a page opens with, once any comments and XML declaration before it are out of the way. */
const OPENS_PAGE = /^<(!doctype|html|head|body|meta|title|script)[\s>]/i

/**
 * Whether text is a web page, going by how it starts. Signal K answers some requests in plain text, and none with a
 * page. The `Content-Type` can't tell them apart, since Signal K sends its plain text as `text/html`.
 */
function isPage(text: string) {
  let rest = text.trimStart()
  // Each comment or declaration is passed over once, so a long run of them takes no longer than its length.
  for (;;) {
    const end = rest.startsWith('<!--') ? '-->' : rest.startsWith('<?xml') ? '?>' : undefined
    const at = end ? rest.indexOf(end) : -1
    if (!end || at < 0) return OPENS_PAGE.test(rest)
    rest = rest.slice(at + end.length).trimStart()
  }
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  signal?: AbortSignal
}

/** Every request to the server goes through here. `path` is absolute, such as `/skServer/plugins`. */
export async function request<T>(path: string, { method = 'GET', body, signal }: Options = {}): Promise<T> {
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
  if (!response.ok) throw new ServerError(response.status, plainly(messageFrom(data) || response.statusText))
  // Something between here and Signal K answered in its place, such as a proxy with its sign-in page.
  // Only text that isn't JSON: a value Signal K has stored can be any text.
  if (data === text && isPage(text)) throw new ServerError(response.status, NOT_AN_ANSWER)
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
