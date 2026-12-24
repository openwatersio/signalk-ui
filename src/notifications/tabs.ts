/* Agrees with the browser's other tabs on which one makes sound. Web Locks would do it, but needs HTTPS. */

const CHANNEL = 'signalk-ui.sound'
/** How long to wait for the other tabs to answer. */
export const ANSWER_MS = 300
/** A tab with something to play says so every second, so one that has said nothing for this long is closed or asleep. */
const LOST_MS = 3500

export interface Standing {
  /** How urgent what it has to play is, or 0 for nothing. A tab that lost the boat may not know of the most urgent. */
  wants: number
  /** When the alarm it has to play started on this device. */
  loudSince?: number
  canPlay: boolean
  isVisible: boolean
}

type Message =
  | { id: string; says: 'here'; asks: boolean; standing: Standing }
  | { id: string; says: 'chimed'; key: string }
  | { id: string; says: 'bye' }

const rank = ({ wants, canPlay, isVisible }: Standing) => (canPlay ? 1000 : 0) + wants * 2 + (isVisible ? 1 : 0)

export class Tabs {
  // Not a UUID, which a page only gets over HTTPS.
  private id = Math.random().toString(36).slice(2)
  private channel?: BroadcastChannel
  private others = new Map<string, { standing: Standing; at: number }>()
  private mine: Standing = { wants: 0, canPlay: false, isVisible: true }

  constructor(
    private onChange: () => void,
    /** Another tab chimed for the notification with this key. */
    private onChimed: (key: string) => void
  ) {}

  open() {
    this.channel = new BroadcastChannel(CHANNEL)
    this.channel.onmessage = ({ data }: MessageEvent<Message>) => {
      if (data.says === 'bye') this.others.delete(data.id)
      else if (data.says === 'chimed') this.onChimed(data.key)
      else {
        this.others.set(data.id, { standing: data.standing, at: performance.now() })
        if (data.asks) this.say(false)
      }
      this.onChange()
    }
    this.say(true)
  }

  close() {
    this.post({ id: this.id, says: 'bye' })
    this.channel?.close()
    this.channel = undefined
    this.others.clear()
  }

  /** Tells the others when it changes. */
  stand(standing: Standing) {
    const { wants } = this.mine
    if (JSON.stringify(standing) === JSON.stringify(this.mine)) return
    this.mine = standing
    this.say(standing.wants > 0 && !wants)
  }

  /** Tells the others where this one stands, and asks for the same back. */
  say(asks: boolean) {
    this.post({ id: this.id, says: 'here', asks, standing: this.mine })
  }

  /** The others keep the same chime to themselves, and count the next one from this. */
  chimed(key: string) {
    this.post({ id: this.id, says: 'chimed', key })
  }

  /**
   * Whether this tab is the one to make sound: one that can, then the one with the most urgent, and then the
   * one in view.
   */
  isFirst() {
    return !this.awake().some(({ id, standing }) => {
      if (!standing.wants) return false
      const ahead = rank(standing) - rank(this.mine)
      return ahead > 0 || (ahead === 0 && id < this.id)
    })
  }

  /** Whether another tab can make the sound this one would. One that doesn't know of the alarm can't. */
  canAnotherPlay = () => this.awake().some(({ standing }) => standing.canPlay && standing.wants >= this.mine.wants)

  /** When the first of them started the alarm, so one that takes over goes on as loud. */
  loudSince = () => Math.min(...this.awake().map(({ standing }) => standing.loudSince ?? Infinity))

  private awake() {
    const since = performance.now() - LOST_MS
    return [...this.others].filter(([, { at }]) => at > since).map(([id, { standing }]) => ({ id, standing }))
  }

  private post(message: Message) {
    this.channel?.postMessage(message)
  }
}
