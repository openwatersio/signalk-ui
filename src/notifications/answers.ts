import { useMutation } from '@tanstack/react-query'
import { connection } from '@/server/connection'
import { request, ServerError } from '@/server/http'

/** A notification to answer, as it was when someone chose to. */
export interface Answered {
  id: string
  acknowledgedAt?: string
}

async function clearNotification({ id, acknowledgedAt }: Answered) {
  const path = `/signalk/v2/api/notifications/${encodeURIComponent(id)}`
  // The server clears one at any level, whether or not it was acknowledged. This device may have missed that it got
  // worse, and that someone acknowledged that too, which has a time of its own.
  let now
  try {
    now = await request<{ value?: { state?: string; status?: Record<string, unknown> } }>(path)
  } catch (error) {
    if (error instanceof ServerError && error.status === 404) return
    throw error
  }
  const { state, status } = now.value ?? {}
  // It has ended, which is what was asked for.
  if (state === 'normal') return
  // The connection can have said otherwise while that answer was on its way, and the server keeps the time of the last
  // acknowledgement on one that got worse.
  // What was heard last says nothing of now while the connection is down.
  const shown = connection.state === 'open' ? connection.notifications.find((n) => n.id === id) : undefined
  const isSame = status?.acknowledged === true && shown?.canClear === true
  if (!isSame || [status, shown].some((it) => it?.acknowledgedAt !== acknowledgedAt))
    throw new ServerError(400, 'It has changed since it was acknowledged')
  await request(path, { method: 'DELETE', answersJson: true })
}

/** Silences, acknowledges or clears a notification for every device. The change comes back through the connection. */
export const useAnswer = (
  answer: 'silence' | 'acknowledge' | 'clear',
  // Not given with each answer, since someone can leave the page before the server has answered.
  { onError, onSettled }: { onError: (error: Error) => void; onSettled: () => void }
) =>
  useMutation({
    onError,
    onSettled,
    mutationFn: async (it: Answered) => {
      const path = `/signalk/v2/api/notifications/${encodeURIComponent(it.id)}`
      return answer === 'clear'
        ? clearNotification(it)
        : request(`${path}/${answer}`, { method: 'POST', answersJson: true })
    }
  })

/** Clears each of them, and tells how many it couldn't and why. The server can only be asked for one at a time. */
export const useClearAll = ({ onFailed, onSettled }: { onFailed: (errors: Error[]) => void; onSettled: () => void }) =>
  useMutation({
    onSettled,
    onSuccess: (errors) => {
      if (errors.length > 0) onFailed(errors)
    },
    mutationFn: async (all: Answered[]) =>
      (await Promise.allSettled(all.map(clearNotification))).flatMap((it) =>
        it.status === 'rejected' ? [it.reason as Error] : []
      )
  })
