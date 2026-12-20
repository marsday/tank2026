import type { GameEvent } from './types.ts'
import { BattleMusic } from './music.ts'

type Sound = GameEvent['type'] | 'select' | 'confirm' | 'win' | 'lose' | 'danger'
const MASTER = 0.55

// All effects share a noise buffer and a compressor. Short gain envelopes
// prevent clicks, and simultaneous identical impacts only trigger once.
export class AudioFX {
  music?: BattleMusic
  private context?: AudioContext
  private output?: GainNode
  private noise?: AudioBuffer
  private muted = false
  private last = new Map<Sound, number>()

  unlock(): void {
    if (typeof AudioContext === 'undefined') return
    try {
      if (!this.context || this.context.state === 'closed') {
        const ctx = new AudioContext()
        const limiter = ctx.createDynamicsCompressor()
        limiter.threshold.value = -12
        limiter.knee.value = 8
        limiter.ratio.value = 8
        limiter.attack.value = 0.003
        limiter.release.value = 0.12
        const output = ctx.createGain()
        output.gain.value = this.muted ? 0 : MASTER
        output.connect(limiter).connect(ctx.destination)
        const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate)
        const samples = noise.getChannelData(0)
        for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1
        this.context = ctx
        this.output = output
        this.noise = noise
        this.last.clear()
        this.music = new BattleMusic(output)
      }
      if (this.context.state !== 'running') void this.context.resume().catch(() => {})
    } catch {
      // A device or browser can deny context creation. Gameplay stays silent.
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    if (!this.context || !this.output) return
    const now = this.context.currentTime
    this.output.gain.cancelScheduledValues(now)
    this.output.gain.setTargetAtTime(muted ? 0 : MASTER, now, 0.008)
  }

  play(name: Sound, x?: number): void {
    const ctx = this.context,
      output = this.output,
      noise = this.noise
    if (this.muted || !ctx || !output || !noise || ctx.state !== 'running') return
    const now = ctx.currentTime
    if (now - (this.last.get(name) ?? -Infinity) < (name === 'danger' ? 0.65 : 0.025)) return
    this.last.set(name, now)
    if (['fire', 'kill', 'death', 'tower', 'danger'].includes(name)) this.music?.duck()

    // Fast attack, a short body and a steeper tail leave room for the next hit.
    // Vary pitch a little per impact, keeping the harmonics of each shot together.
    const impact = [
      'fire',
      'enemyFire',
      'steel',
      'brick',
      'hit',
      'intercept',
      'kill',
      'death',
      'tower',
    ].includes(name)
    // A little stereo separation helps locate incoming shots without hard-panning.
    let destination: AudioNode = output
    if (impact && x !== undefined && ctx.createStereoPanner) {
      const pan = ctx.createStereoPanner()
      pan.pan.value = Math.max(-0.57, Math.min(0.57, (x - 7.5) / 13))
      pan.connect(output)
      destination = pan
    }
    const pitch = impact ? 0.97 + Math.random() * 0.06 : 1
    const envelope = (start: number, duration: number, volume: number) => {
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(volume, start + (impact ? 0.0018 : 0.005))
      if (impact) gain.gain.exponentialRampToValueAtTime(volume * 0.32, start + duration * 0.31)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      gain.connect(destination)
      return gain
    }
    const tone = (
      hz: number,
      end: number,
      duration: number,
      volume: number,
      delay = 0,
      wave: OscillatorType = 'sine',
      glide = duration * 0.65,
    ) => {
      const start = now + delay
      const source = ctx.createOscillator()
      source.type = wave
      source.frequency.setValueAtTime(hz * pitch, start)
      source.frequency.exponentialRampToValueAtTime(end * pitch, start + glide)
      source.connect(envelope(start, duration, volume))
      source.start(start)
      source.stop(start + duration)
    }
    const burst = (hz: number, end: number, duration: number, volume: number, delay = 0) => {
      const start = now + delay
      const source = ctx.createBufferSource()
      source.buffer = noise
      const filter = ctx.createBiquadFilter()
      filter.type = 'bandpass'
      filter.Q.value = 0.7
      filter.frequency.setValueAtTime(hz * pitch, start)
      filter.frequency.exponentialRampToValueAtTime(end * pitch, start + duration * 0.6)
      source.connect(filter).connect(envelope(start, duration, volume))
      source.start(start, Math.random() * 0.12, duration)
    }
    const notes = (frequencies: number[], spacing: number, length: number, volume: number) => {
      frequencies.forEach((hz, i) => tone(hz, hz, length, volume, spacing * i, 'triangle'))
    }

    switch (name) {
      case 'fire':
        // Muzzle crack, low pressure wave, barrel resonance and breech return.
        burst(3650, 1150, 0.048, 0.39)
        tone(186, 61, 0.31, 0.39, 0.002, 'sine', 0.045)
        tone(360, 122, 0.17, 0.14, 0.005, 'triangle', 0.039)
        burst(860, 135, 0.32, 0.48, 0.008)
        burst(1460, 460, 0.082, 0.18, 0.092)
        break
      case 'enemyFire':
        // A narrower, higher double report distinguishes incoming fire.
        burst(2230, 880, 0.076, 0.26)
        tone(264, 94, 0.21, 0.24, 0.004, 'triangle', 0.034)
        burst(1020, 290, 0.19, 0.35, 0.031)
        tone(176, 82, 0.17, 0.12, 0.034, 'sine', 0.032)
        break
      case 'brick':
        burst(3020, 520, 0.1, 0.43)
        tone(232, 93, 0.16, 0.19, 0.003, 'triangle', 0.027)
        burst(790, 270, 0.19, 0.45, 0.013)
        // Loose fragments land at slightly different times on successive hits.
        burst(2510, 1120, 0.061, 0.23, 0.043 + Math.random() * 0.014)
        burst(1490, 630, 0.084, 0.17, 0.092 + Math.random() * 0.023)
        break
      case 'steel':
        // Two inharmonic plate modes under the falling ricochet whistle.
        burst(3420, 940, 0.077, 0.33)
        tone(315, 163, 0.12, 0.15, 0, 'sine', 0.016)
        tone(706, 684, 0.35, 0.087, 0.003)
        tone(1517, 1488, 0.24, 0.05, 0.001)
        tone(1950, 680, 0.23, 0.046, 0.027, 'sine', 0.112)
        break
      case 'intercept':
        burst(4120, 1300, 0.11, 0.31)
        tone(399, 110, 0.14, 0.21, 0.002, 'sine', 0.021)
        tone(805, 1510, 0.115, 0.074, 0.01, 'sine', 0.055)
        burst(1520, 420, 0.18, 0.23, 0.023)
        break
      case 'hit':
        burst(2300, 630, 0.071, 0.4)
        tone(490, 185, 0.15, 0.18, 0.002, 'triangle', 0.019)
        tone(154, 76, 0.23, 0.26, 0.01, 'sine', 0.046)
        burst(750, 170, 0.23, 0.47, 0.011)
        tone(946, 760, 0.11, 0.062, 0.033)
        break
      case 'kill':
      case 'death':
      case 'tower': {
        const length = name === 'kill' ? 0.46 : name === 'death' ? 0.6 : 0.78
        const bass = name === 'kill' ? 56 : name === 'death' ? 47 : 39
        burst(2830, 490, 0.096, 0.46)
        tone(bass * 3.3, bass, length, 0.32, 0.008, 'sine', 0.075)
        burst(1280, 174, length * 0.73, 0.54, 0.014)
        burst(415, 85, length, 0.68, 0.055)
        tone(201, 74, length * 0.61, 0.13, 0.063, 'triangle', 0.065)
        burst(2160, 620, 0.19, 0.21, 0.128)
        if (name !== 'kill') {
          const delay = name === 'death' ? 0.15 : 0.236
          burst(1120, 123, 0.41, 0.49, delay)
          tone(125, 40, 0.47, 0.2, delay, 'sine', 0.078)
        }
        break
      }
      case 'pickup':
        notes([660, 880, 1109], 0.06, 0.23, 0.13)
        break
      case 'warning':
        notes([394, 526], 0.1, 0.22, 0.11)
        break
      case 'danger':
        tone(370, 610, 0.29, 0.19, 0, 'triangle')
        tone(370, 610, 0.29, 0.21, 0.22, 'triangle')
        break
      case 'spawn':
        burst(380, 780, 0.16, 0.2)
        tone(118, 187, 0.2, 0.15)
        break
      case 'select':
        tone(575, 495, 0.075, 0.09)
        break
      case 'confirm':
        notes([523, 784], 0.065, 0.19, 0.12)
        break
      case 'win':
        notes([392, 494, 587, 784, 988], 0.105, 0.52, 0.19)
        break
      case 'lose':
        notes([349, 294, 233, 175], 0.16, 0.63, 0.18)
        break
    }
  }
}
