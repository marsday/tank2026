// Original score, “Breakwater”. 32 bars in E minor, 4/4 at 150 BPM.
// Mix short reusable instrument samples into a stereo loop once. Playback then
// runs entirely on the audio clock, independent of the WebGL frame rate.
export const RATE = 32000
const SIXTEENTH = (RATE * 60) / (150 * 4)
const BAR = 16 * SIXTEENTH
export const LENGTH = 32 * BAR
const TAU = 2 * Math.PI
const { sin, exp } = Math

// Each chord has a bass root and a close voicing for the syncopated stabs.
const chords = [
  [40, 59, 64, 67], // Em
  [36, 60, 64, 67], // C
  [43, 59, 62, 67], // G
  [38, 57, 62, 66], // D
  [33, 60, 64, 69], // Am
  [35, 59, 63, 66], // B
]
// prettier-ignore
const harmony = [
  0, 1, 2, 3, 0, 1, 4, 5,
  0, 1, 2, 3, 0, 1, 4, 5,
  4, 1, 0, 3, 4, 1, 3, 5,
  0, 1, 2, 3, 0, 1, 4, 5,
]
// Sixteenth, MIDI pitch, length in sixteenths. Leave gaps for the delay answers.
// prettier-ignore
const hook = [
  [[0, 76, 3], [3, 71, 1], [6, 74, 2], [8, 76, 3], [12, 79, 2]],
  [[0, 76, 4], [6, 72, 2], [10, 71, 2], [12, 67, 3]],
  [[0, 71, 3], [3, 74, 1], [6, 79, 3], [10, 78, 2], [12, 74, 2]],
  [[2, 69, 2], [4, 74, 4], [10, 78, 2], [13, 74, 2]],
  [[0, 76, 3], [3, 71, 1], [6, 74, 2], [8, 76, 2], [11, 79, 2], [14, 83, 2]],
  [[0, 81, 3], [4, 79, 2], [7, 76, 4], [13, 72, 2]],
  [[0, 69, 3], [4, 72, 2], [6, 76, 3], [10, 79, 2], [12, 81, 3]],
  [[0, 78, 4], [6, 75, 2], [8, 71, 3], [12, 75, 2], [14, 78, 1]],
]

function sample(seconds: number, synth: (time: number) => number) {
  const data = new Float32Array(Math.round(seconds * RATE))
  for (let i = 0; i < data.length; i++) {
    const t = i / RATE
    data[i] = synth(t) * Math.min(1, t * 1000, (seconds - t) * 125)
  }
  return data
}

export async function renderScore(left: Float32Array, right: Float32Array) {
  let seed = 2026
  const noise = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2147483648 - 1
  const kick = sample(0.32, (t) => {
    const phase = TAU * (51 * t + 2.8 * (1 - exp(-57 * t)))
    return Math.tanh(1.8 * sin(phase)) * exp(-13 * t) + noise() * 0.27 * exp(-280 * t)
  })
  const snare = sample(
    0.23,
    (t) =>
      sin(TAU * (178 * t + 0.44 * (1 - exp(-68 * t)))) * exp(-32 * t) +
      noise() * (0.78 + 0.22 * sin(330 * t)) * exp(-18 * t),
  )
  function cymbal(length: number) {
    let last = 0
    return sample(length, (t) => {
      const n = noise()
      const high = n - last
      last = n
      return (high + 0.24 * sin(TAU * 6133 * t)) * exp((-4.6 * t) / length)
    })
  }
  const hat = cymbal(0.062),
    open = cymbal(0.22),
    crash = cymbal(0.98)
  const cache = new Map<string, Float32Array>()
  function note(voice: 'bass' | 'chord' | 'lead', midi: number, steps: number) {
    const key = `${voice}/${midi}/${steps}`
    const saved = cache.get(key)
    if (saved) return saved
    const hz = 440 * 2 ** ((midi - 69) / 12)
    const length = (steps * SIXTEENTH) / RATE
    const data = sample(length, (t) => {
      const p = TAU * hz * t
      const u = t / length
      if (voice === 'bass') {
        const bite = 0.22 + 0.25 * exp(-27 * t)
        return Math.tanh(1.2 * sin(p) + bite * (sin(2 * p) + 0.7 * sin(3 * p))) * (1 - u ** 4)
      }
      if (voice === 'chord') {
        return (sin(p) + 0.65 * sin(p * 1.006) + 0.34 * sin(2 * p)) * exp(-3.5 * u)
      }
      const phase = p + 0.45 * u * sin(TAU * 5.4 * t)
      return (
        (sin(phase) + 0.43 * sin(phase * 0.995) + 0.29 * sin(3 * phase) + 0.23 * sin(2 * phase)) *
        Math.min(1, t * 155) *
        (1 - 0.4 * u - 0.6 * u ** 5)
      )
    })
    cache.set(key, data)
    return data
  }

  let bar = 0
  function mix(step: number, sound: Float32Array, level: number, pan = 0) {
    const l = 0.75 * level * Math.sqrt(1 - pan),
      r = 0.75 * level * Math.sqrt(1 + pan)
    let offset = (bar * BAR + Math.round(step * SIXTEENTH)) % LENGTH
    for (let i = 0; i < sound.length; i++) {
      left[offset] += l * sound[i]
      right[offset] += r * sound[i]
      // Spill cymbal tails and the last echoes over the loop boundary.
      if (++offset === LENGTH) offset = 0
    }
  }

  for (; bar < harmony.length; bar++) {
    if (bar % 4 === 0) await new Promise<void>((resolve) => setTimeout(resolve, 0))
    const [bass, ...chord] = chords[harmony[bar]]
    const bridge = bar >= 16 && bar < 20
    const lift = bar >= 20 && bar < 24
    const ending = bar % 8 === 7
    const chorus = (bar >= 8 && bar < 16) || bar >= 24
    if (bar % 8 === 0) mix(0, crash, 0.093, -0.3)
    const kicks = bridge ? [0, 6, 10] : bar % 2 ? [0, 4, 7, 10, 14] : [0, 3, 6, 8, 10]
    for (const beat of kicks) mix(beat, kick, beat % 4 === 0 ? 0.43 : 0.33)
    for (const beat of bridge ? [8] : [4, 12]) mix(beat, snare, 0.31)
    if (ending) {
      for (const beat of [10, 13, 14, 15]) mix(beat, snare, 0.12 + (beat - 10) * 0.025, 0.24)
    } else if (bar % 2) mix(9, snare, 0.08, 0.22)
    for (let i = 0; i < 16; i += chorus || lift ? 1 : 2) {
      const accent = i % 4 === 2
      mix(i, accent && !bridge ? open : hat, accent ? 0.081 : i % 2 ? 0.033 : 0.055, i % 2 ? -0.4 : 0.31)
    }
    for (const i of bridge ? [0, 6, 10] : [0, 2, 3, 6, 8, 10, 11, 14]) {
      const pitch = bass + (i === 11 || i === 3 ? 12 : i === 14 ? 7 : 0)
      mix(
        i,
        note('bass', pitch, bridge ? 3.5 : i === 2 || i === 10 ? 0.85 : 1.76),
        kicks.includes(i) ? 0.14 : 0.225,
      )
    }
    for (const i of bridge ? [0, 8] : [2, 7, 10, 14]) {
      chord.forEach((pitch, k) => mix(i, note('chord', pitch, bridge ? 7 : 2.6), 0.05, (k - 1) * 0.62))
    }
    if (chorus || bar < 4) {
      for (const [i, pitch, length] of hook[bar % 8]) {
        const tone = note('lead', pitch, length)
        mix(i, tone, 0.095, -0.1)
        mix(i + 3, tone, 0.025, 0.64)
        mix(i + 6, tone, 0.012, -0.64)
      }
    }
    if (bar >= 4 && (!chorus || bar >= 24)) {
      const arp = [0, 1, 2, 1, 2, 3, 2, 1]
      for (let i = 0; i < 16; i += lift ? 1 : 2) {
        const index = arp[(lift ? i : i / 2) % 8]
        const pitch = index === 3 ? chord[0] + 12 : chord[index]
        mix(i, note('chord', pitch + 12, 1.9), chorus ? 0.032 : 0.065, i % 4 ? 0.54 : -0.54)
      }
    }
  }
}

// The music bus feeds the same master compressor as the effects. Keep its
// fade, impact ducking and intermission filter independent of one another.
export class BattleMusic {
  private buffer?: AudioBuffer
  private source?: AudioBufferSourceNode
  private filter: BiquadFilterNode
  private level: GainNode
  private ducking: GainNode
  private playing = false
  private startedAt = 0
  private offset = 0

  constructor(output: AudioNode) {
    const ctx = output.context
    this.filter = ctx.createBiquadFilter()
    this.filter.frequency.value = 14000
    this.level = ctx.createGain()
    this.level.gain.value = 0
    this.ducking = ctx.createGain()
    this.filter.connect(this.ducking).connect(this.level).connect(output)
    const buffer = ctx.createBuffer(2, LENGTH, RATE)
    void renderScore(buffer.getChannelData(0), buffer.getChannelData(1)).then(() => {
      this.buffer = buffer
      if (this.playing && ctx.state !== 'closed') this.play()
    })
  }

  startStage(stage: number) {
    // Enter on a different downbeat in each harbor.
    const openings = [0, 8, 24, 4, 20, 12, 28]
    this.offset = (openings[stage % openings.length] * BAR) / RATE
    this.intermission(false)
  }

  intermission(quiet: boolean) {
    this.filter.frequency.setTargetAtTime(
      quiet ? 680 : 14000,
      this.filter.context.currentTime,
      quiet ? 0.26 : 0.075,
    )
  }

  duck() {
    if (!this.source) return
    const now = this.ducking.context.currentTime
    const gain = this.ducking.gain
    gain.cancelScheduledValues(now)
    gain.setTargetAtTime(0.48, now, 0.006)
    gain.setTargetAtTime(1, now + 0.065, 0.083)
  }

  setPlaying(playing: boolean) {
    if (playing === this.playing) return
    this.playing = playing
    if (playing) this.play()
    else if (this.source) {
      const now = this.source.context.currentTime
      this.offset = (this.offset + now - this.startedAt) % (LENGTH / RATE)
      this.level.gain.setTargetAtTime(0, now, 0.012)
      this.source.stop(now + 0.07)
      this.source = undefined
    }
  }

  private play() {
    if (this.source || !this.buffer) return
    const ctx = this.level.context
    const source = ctx.createBufferSource()
    source.buffer = this.buffer
    source.loop = true
    source.connect(this.filter)
    this.startedAt = ctx.currentTime
    source.start(this.startedAt, this.offset)
    this.level.gain.setTargetAtTime(0.46, this.startedAt, 0.032)
    this.source = source
  }
}
