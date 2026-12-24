/* Makes the sounds, from tones rather than files, so a phone shows no media player for them. */
import { BUILD } from './ladder'
import type { Alarm, Chime } from './sound'

type Tone = readonly [at: number, seconds: number, pitch: number]

/** A square wave this low is rich in harmonics, which wakes far more sleepers than a high beep. */
const LOW = 520
/** Each repeats after `every` seconds. */
const ALARMS: Record<Alarm, { every: number; tones: readonly Tone[] }> = {
  alarm: { every: 3, tones: [0, 0.55, 1.1].map((at) => [at, 0.4, LOW] as const) },
  urgent: { every: 1.8, tones: [0, 0.45, 0.9].map((at) => [at, 0.35, LOW] as const) },
  emergency: {
    every: 1,
    tones: [
      [0, 0.5, LOW],
      [0.5, 0.5, 660]
    ]
  }
}
const CHIMES: Record<Chime, readonly Tone[]> = {
  alert: [[0, 1.2, 660]],
  warning: [
    [0, 0.9, 660],
    [0.6, 1.2, 550]
  ]
}
const CHIME_LEVEL = 0.5
/** An emergency only has the edge taken off its start. */
const EMERGENCY_FADE = 0.3
/** Tones are lined up this far ahead, since a page in the background is woken about once a second. */
const AHEAD = 3

/** Safari's, which decides whether the switch on the side of an iPhone counts. Other browsers have none. */
interface AudioSession {
  type: 'ambient' | 'playback'
}

interface Run {
  alarm: Alarm
  out: GainNode
  /** When the next round starts, by the context's clock. */
  next: number
  tones: Set<OscillatorNode>
}

export class Player {
  private context?: AudioContext
  private master?: GainNode
  private run?: Run
  private volume?: number

  constructor(private onChange: () => void) {}

  /** Whether the browser lets this page make sound now. */
  get canPlay() {
    return this.context?.state === 'running'
  }

  /** Whether it could, once someone has touched the page. */
  get isBlocked() {
    return !!this.context && !this.canPlay
  }

  open() {
    if (typeof AudioContext === 'undefined') return
    this.setSession('ambient')
    this.context = new AudioContext()
    this.volume = undefined
    this.context.onstatechange = this.onChange
    this.master = new GainNode(this.context, { gain: 0 })
    this.master.connect(this.context.destination)
  }

  close() {
    this.play(undefined)
    const { context } = this
    this.context = undefined
    if (!context) return
    context.onstatechange = null
    context.close().catch(() => {})
  }

  /** Works only after someone has touched the page, and in Safari only while they do. */
  resume() {
    if (this.isBlocked) this.context!.resume().catch(() => {})
  }

  /** From 0 to 1, as someone hears it. */
  setVolume(volume: number) {
    if (!this.context || volume === this.volume) return
    this.volume = volume
    this.master!.gain.setTargetAtTime(volume ** 2, this.context.currentTime, 0.02)
  }

  /** Plays an alarm until told otherwise, as loud as one that started `elapsed` seconds ago is by now. */
  play(alarm: Alarm | undefined, elapsed = 0) {
    if (this.run?.alarm !== alarm) {
      this.stop()
      if (alarm && this.context) this.start(this.context, alarm, elapsed)
      this.setSession(alarm ? 'playback' : 'ambient')
    }
    this.lineUp()
  }

  /** Says whether it could. */
  chime(chime: Chime) {
    const { context } = this
    if (!context || !this.canPlay) return false
    for (const [at, seconds, pitch] of CHIMES[chime]) {
      const start = context.currentTime + 0.05 + at
      const envelope = new GainNode(context, { gain: 0 })
      envelope.gain.setValueAtTime(0, start)
      envelope.gain.linearRampToValueAtTime(CHIME_LEVEL, start + 0.03)
      envelope.gain.exponentialRampToValueAtTime(0.001, start + seconds)
      this.tone(context, 'triangle', pitch, start, start + seconds, envelope, this.master!)
    }
    return true
  }

  private start(context: AudioContext, alarm: Alarm, elapsed: number) {
    const now = context.currentTime
    const out = new GainNode(context)
    const isEmergency = alarm === 'emergency'
    const share = Math.max(0, Math.min(1, elapsed / BUILD.seconds))
    out.gain.setValueAtTime(isEmergency ? 0 : BUILD.from + (1 - BUILD.from) * share, now)
    out.gain.linearRampToValueAtTime(1, now + (isEmergency ? EMERGENCY_FADE : BUILD.seconds * (1 - share)))
    out.connect(this.master!)
    this.run = { alarm, out, next: now + 0.05, tones: new Set() }
  }

  private stop() {
    const { run, context } = this
    this.run = undefined
    if (!run || !context) return
    // Through a second gain, since the first may be in the middle of building.
    const fade = new GainNode(context)
    run.out.disconnect()
    run.out.connect(fade).connect(this.master!)
    fade.gain.setTargetAtTime(0, context.currentTime, 0.02)
    for (const tone of run.tones) tone.stop(context.currentTime + 0.15)
  }

  private lineUp() {
    const { run, context } = this
    if (!run || !context) return
    const { every, tones } = ALARMS[run.alarm]
    // The page may have been asleep for longer than what was lined up.
    run.next = Math.max(run.next, context.currentTime)
    for (; run.next < context.currentTime + AHEAD; run.next += every)
      for (const [at, seconds, pitch] of tones) {
        const start = run.next + at
        const end = start + seconds
        const envelope = new GainNode(context, { gain: 0 })
        envelope.gain.setValueAtTime(0, start)
        envelope.gain.linearRampToValueAtTime(1, start + 0.04)
        envelope.gain.setValueAtTime(1, end - 0.04)
        envelope.gain.linearRampToValueAtTime(0, end)
        const tone = this.tone(context, 'square', pitch, start, end, envelope, run.out)
        run.tones.add(tone)
        tone.addEventListener('ended', () => run.tones.delete(tone))
      }
  }

  private tone(
    context: AudioContext,
    type: OscillatorType,
    frequency: number,
    start: number,
    end: number,
    envelope: GainNode,
    out: AudioNode
  ) {
    const tone = new OscillatorNode(context, { type, frequency })
    tone.connect(envelope).connect(out)
    tone.start(start)
    tone.stop(end)
    return tone
  }

  /** An iPhone switched to silent still sounds an alarm, and not a chime. */
  private setSession(type: AudioSession['type']) {
    const session = (navigator as { audioSession?: AudioSession }).audioSession
    if (session && session.type !== type) session.type = type
  }
}
