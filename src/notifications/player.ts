/* Makes the sounds, from tones rather than files, so a phone shows no media player for them. */
import type { Alarm, Chime } from './sound'

const PITCHES = {
  F3: 174.61,
  G3: 196,
  A3: 220,
  C4: 261.63,
  G4: 392,
  A4: 440,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.26,
  F5: 698.46,
  G5: 783.99,
  A5: 880,
  B5: 987.77,
  C6: 1046.5
}

/** How hard each part is struck. */
const PARTS = { lead: 1, low: 0.8, run: 0.45, top: 0.7 }

/** What each part plays, a note or a rest at every step. */
type Bar = Partial<Record<keyof typeof PARTS, string>>

interface Section {
  /** Seconds a step lasts. */
  pace: number
  loudness: number
  bars: readonly Bar[]
}

/*
 * One tune at every level. An alert is its first two notes, a warning leaves a third hanging, and an alarm completes
 * it. From there it builds as music does, with an answer, a low part, harmony and a quicker pace, more than by getting
 * louder. It is never harsh or hurried, since whoever hears it may have enough to deal with.
 */
const CHIMES: Record<Chime, Section> = {
  alert: { pace: 0.2, loudness: 0.35, bars: [{ lead: 'G4 C5' }] },
  warning: { pace: 0.22, loudness: 0.5, bars: [{ lead: 'G4 C5 . D5' }] }
}

/** How an alarm builds, by the seconds it has gone on for. */
const ALARM: readonly (Section & { from: number })[] = [
  // The tune, and time to think.
  { from: 0, pace: 0.2, loudness: 0.7, bars: [{ lead: 'G4 C5 E5 . . . . . . . . . . . . .' }] },
  // It is answered.
  { from: 9, pace: 0.2, loudness: 0.75, bars: [{ lead: 'G4 C5 E5 . . . C5 E5 G5 . . . . . . .' }] },
  // A low part walks under it.
  {
    from: 22,
    pace: 0.19,
    loudness: 0.8,
    bars: [
      { lead: 'G4 C5 E5 . . . C5 E5 G5 . . . . . . .', low: 'C4 . . . . . . . C4 . . . G3 . . .' },
      { lead: 'A4 C5 E5 . . . C5 E5 A5 . . . G5 . . .', low: 'A3 . . . . . . . A3 . . . G3 . . .' }
    ]
  },
  // The rests fill in.
  {
    from: 40,
    pace: 0.175,
    loudness: 0.85,
    bars: [
      { lead: 'G4 C5 E5 . C5 E5 G5 . E5 G5 . . E5 . . .', low: 'C4 . . . C4 . . . C4 . . . G3 . . .' },
      { lead: 'A4 C5 E5 . C5 E5 A5 . E5 A5 . . G5 . . .', low: 'A3 . . . A3 . . . A3 . . . G3 . . .' }
    ]
  },
  // Nobody has answered for a minute: it moves without a rest.
  {
    from: 60,
    pace: 0.16,
    loudness: 0.85,
    bars: [
      {
        lead: 'G4 C5 E5 . C5 E5 G5 . E5 G5 . . E5 . G5 .',
        low: 'C4 . . . C4 . . . C4 . . . G3 . . .',
        run: '. . . G4 . . . C5 . . C5 G4 . G4 . C5'
      },
      {
        lead: 'A4 C5 F5 . C5 F5 A5 . F5 A5 . . G5 . F5 .',
        low: 'F3 . . . F3 . . . F3 . . . G3 . . .',
        run: '. . . A4 . . . C5 . . C5 A4 . B4 . B4'
      }
    ]
  },
  // Everything, with the tune an octave up on top.
  {
    from: 90,
    pace: 0.15,
    loudness: 0.85,
    bars: [
      {
        lead: 'G4 C5 E5 C5 G4 C5 E5 C5 G4 C5 E5 C5 G4 C5 E5 C5',
        low: 'C4 . . . C4 . . . C4 . . . G3 . . .',
        top: 'G5 . . . C6 . . . . . G5 . E5 . . .'
      },
      {
        lead: 'A4 C5 E5 C5 A4 C5 E5 C5 A4 C5 E5 C5 A4 C5 E5 C5',
        low: 'A3 . . . A3 . . . A3 . . . G3 . . .',
        top: 'A5 . . . C6 . . . . . A5 . E5 . . .'
      },
      {
        lead: 'A4 C5 F5 C5 A4 C5 F5 C5 A4 C5 F5 C5 A4 C5 F5 C5',
        low: 'F3 . . . F3 . . . F3 . . . F3 . . .',
        top: 'A5 . . . C6 . . . . . A5 . F5 . . .'
      },
      {
        lead: 'G4 B4 D5 B4 G4 B4 D5 B4 G4 B4 D5 B4 G4 B4 D5 B4',
        low: 'G3 . . . G3 . . . G3 . . . G3 . . .',
        top: 'G5 . . . B5 . . . . . G5 . D5 . . .'
      }
    ]
  }
]
/** Where one that nobody has answered for a minute picks it up. Others, such as a warning's, never build this far. */
const URGENT_FROM = 60

/** All of it from the first note: a steady beat that climbs, and never rests. */
const EMERGENCY: Section = {
  pace: 0.13,
  loudness: 0.95,
  bars: [
    {
      lead: 'C5 G4 E5 G4 C5 G4 E5 G4 C5 G4 E5 G4 C5 G4 E5 G4',
      low: 'C4 . . . C4 . . . C4 . . . C4 . . .',
      top: 'G5 . . . G5 . . . G5 . . . E5 . G5 .'
    },
    {
      lead: 'C5 A4 F5 A4 C5 A4 F5 A4 C5 A4 F5 A4 C5 A4 F5 A4',
      low: 'F3 . . . F3 . . . F3 . . . F3 . . .',
      top: 'A5 . . . A5 . . . A5 . . . F5 . A5 .'
    },
    {
      lead: 'D5 B4 G5 B4 D5 B4 G5 B4 D5 B4 G5 B4 D5 B4 G5 B4',
      low: 'G3 . . . G3 . . . G3 . . . G3 . . .',
      top: 'B5 . . . B5 . . . B5 . . . G5 . B5 .'
    },
    {
      lead: 'E5 C5 G5 C5 E5 C5 G5 C5 E5 C5 G5 C5 E5 C5 G5 C5',
      low: 'C4 . . . C4 . . . C4 . . . G3 . . .',
      top: 'C6 . . . C6 . . . C6 . . . G5 . C6 .'
    }
  ]
}

/** A marimba: the tones a struck bar rings with, the higher ones gone almost at once. */
const WOOD = [
  { ratio: 1, level: 0.62, seconds: 0.9 },
  { ratio: 3.93, level: 0.17, seconds: 0.16 },
  { ratio: 9.2, level: 0.04, seconds: 0.05 }
]
const STRIKE = 0.004
/** Leaves room for an emergency's notes to ring over each other at full volume without distorting. */
const HEADROOM = 0.52
/** How much of the room is heard around a note, and for how long. */
const ROOM = { level: 0.16, seconds: 1.1 }
/** Tones are lined up this far ahead, since a page in the background is woken about once a second. */
const AHEAD = 3

/** Safari's, which decides whether the switch on the side of an iPhone counts. Other browsers have none. */
interface AudioSession {
  type: 'ambient' | 'playback'
}

interface Run {
  alarm: Alarm
  out: GainNode
  /** When it began and when its next bar starts, by the context's clock. */
  began: number
  next: number
  /** The section it is in, and how many of its bars have been lined up. */
  section?: Section
  bars: number
  tones: Set<OscillatorNode>
}

export class Player {
  private context?: AudioContext
  private master?: GainNode
  /** Where notes go to be heard with some room around them. */
  private room?: AudioNode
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
    this.room = roomInto(this.master)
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
    this.master!.gain.setTargetAtTime(HEADROOM * volume ** 2, this.context.currentTime, 0.02)
  }

  /** Plays an alarm until told otherwise, built up as far as one that started `elapsed` seconds ago is by now. */
  play(alarm: Alarm | undefined, elapsed = 0) {
    // One that nobody answers goes on building from where it is.
    if (this.run && this.run.alarm === 'alarm' && alarm === 'urgent') this.run.alarm = alarm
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
    const section = CHIMES[chime]
    this.playBar(context, section, section.bars[0]!, context.currentTime + 0.05, this.room!)
    return true
  }

  private start(context: AudioContext, alarm: Alarm, elapsed: number) {
    const now = context.currentTime
    const out = new GainNode(context)
    out.connect(this.room!)
    this.run = { alarm, out, began: now - elapsed, next: now + 0.05, bars: 0, tones: new Set() }
  }

  private stop() {
    const { run, context } = this
    this.run = undefined
    if (!run || !context) return
    // Through a second gain, since the first may be in the middle of building.
    const fade = new GainNode(context)
    run.out.disconnect()
    run.out.connect(fade).connect(this.room!)
    fade.gain.setTargetAtTime(0, context.currentTime, 0.04)
    for (const tone of run.tones) tone.stop(context.currentTime + 0.3)
  }

  private lineUp() {
    const { run, context } = this
    if (!run || !context) return
    // The page may have been asleep for longer than what was lined up.
    run.next = Math.max(run.next, context.currentTime)
    while (run.next < context.currentTime + AHEAD) {
      const section = sectionAt(run.alarm, run.next - run.began)
      if (section !== run.section) run.bars = 0
      run.section = section
      const bar = section.bars[run.bars++ % section.bars.length]!
      for (const tone of this.playBar(context, section, bar, run.next, run.out)) {
        run.tones.add(tone)
        tone.addEventListener('ended', () => run.tones.delete(tone))
      }
      run.next += section.pace * stepsIn(bar)
    }
  }

  private playBar(context: AudioContext, { pace, loudness }: Section, bar: Bar, start: number, out: AudioNode) {
    return notesIn(bar).flatMap(({ step, pitch, force }) =>
      strike(context, pitch, loudness * force, start + step * pace, out)
    )
  }

  /** An iPhone switched to silent still sounds an alarm, and not a chime. */
  private setSession(type: AudioSession['type']) {
    const session = (navigator as { audioSession?: AudioSession }).audioSession
    if (session && session.type !== type) session.type = type
  }
}

/** What an alarm plays, `seconds` after it began. */
export function sectionAt(alarm: Alarm, seconds: number): Section {
  if (alarm === 'emergency') return EMERGENCY
  const position = alarm === 'urgent' ? Math.max(seconds, URGENT_FROM) : Math.min(seconds, URGENT_FROM - 1)
  return ALARM.findLast(({ from }) => position >= from) ?? ALARM[0]!
}

const stepsIn = (bar: Bar) => Math.max(...Object.values(bar).map((part) => part.split(' ').length))

export const notesIn = (bar: Bar) =>
  Object.entries(bar).flatMap(([part, notes]) =>
    notes.split(' ').flatMap((note, step) => {
      if (note === '.') return []
      return { step, pitch: PITCHES[note as keyof typeof PITCHES], force: PARTS[part as keyof typeof PARTS] }
    })
  )

/** Strikes one bar of the marimba. */
function strike(context: AudioContext, pitch: number, force: number, at: number, out: AudioNode) {
  return WOOD.map(({ ratio, level, seconds }) => {
    const end = at + STRIKE + seconds
    const envelope = new GainNode(context, { gain: 0 })
    envelope.gain.setValueAtTime(0, at)
    envelope.gain.linearRampToValueAtTime(force * level, at + STRIKE)
    envelope.gain.exponentialRampToValueAtTime(0.0004, end)
    const tone = new OscillatorNode(context, { type: 'sine', frequency: pitch * ratio })
    tone.connect(envelope).connect(out)
    tone.start(at)
    tone.stop(end)
    return tone
  })
}

/** Noise that dies away, which is what a small room does to a sound. */
function roomInto(out: AudioNode) {
  const { context } = out
  const length = Math.floor(context.sampleRate * ROOM.seconds)
  const buffer = new AudioBuffer({ numberOfChannels: 2, length, sampleRate: context.sampleRate })
  for (const channel of [0, 1]) {
    const samples = buffer.getChannelData(channel)
    for (let i = 0; i < length; i++) samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2
  }
  const room = new GainNode(context)
  const around = new GainNode(context, { gain: ROOM.level })
  room.connect(out)
  room.connect(new ConvolverNode(context, { buffer })).connect(around).connect(out)
  return room
}
