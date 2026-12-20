import type { GameEvent } from './types.ts'

type Sound = GameEvent['type'] | 'select' | 'confirm' | 'win' | 'lose' | 'danger'
const MASTER = 0.55

// All effects share a noise buffer and a compressor. Short gain envelopes
// prevent clicks, and simultaneous identical impacts only trigger once.
export class AudioFX {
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

  play(name: Sound): void {
    const ctx = this.context,
      output = this.output,
      noise = this.noise
    if (this.muted || !ctx || !output || !noise || ctx.state !== 'running') return
    const now = ctx.currentTime
    if (now - (this.last.get(name) ?? -Infinity) < (name === 'danger' ? 0.65 : 0.025)) return
    this.last.set(name, now)

    const envelope = (start: number, duration: number, volume: number) => {
      const gain = ctx.createGain()
      gain.gain.setValueAtTime(0, start)
      gain.gain.linearRampToValueAtTime(volume, start + 0.005)
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration)
      gain.connect(output)
      return gain
    }
    const tone = (
      hz: number,
      end: number,
      duration: number,
      volume: number,
      delay = 0,
      wave: OscillatorType = 'sine',
    ) => {
      const start = now + delay
      const source = ctx.createOscillator()
      source.type = wave
      source.frequency.setValueAtTime(hz, start)
      source.frequency.exponentialRampToValueAtTime(end, start + duration * 0.65)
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
      filter.frequency.setValueAtTime(hz, start)
      filter.frequency.exponentialRampToValueAtTime(end, start + duration * 0.6)
      source.connect(filter).connect(envelope(start, duration, volume))
      source.start(start, Math.random() * 0.12, duration)
    }
    const notes = (frequencies: number[], spacing: number, length: number, volume: number) => {
      frequencies.forEach((hz, i) => tone(hz, hz, length, volume, spacing * i, 'triangle'))
    }

    switch (name) {
      case 'fire':
        tone(146, 42, 0.27, 0.4)
        burst(1550, 140, 0.17, 0.4)
        break
      case 'enemyFire':
        tone(204, 66, 0.19, 0.23, 0, 'triangle')
        burst(920, 290, 0.13, 0.26)
        break
      case 'brick':
        burst(1850, 430, 0.12, 0.38)
        burst(820, 260, 0.16, 0.29, 0.035)
        burst(1500, 710, 0.09, 0.2, 0.085)
        break
      case 'steel':
        burst(2500, 970, 0.08, 0.23)
        tone(776, 745, 0.31, 0.105)
        tone(1348, 1336, 0.21, 0.055)
        break
      case 'intercept':
        tone(1150, 320, 0.14, 0.105)
        burst(2850, 1200, 0.14, 0.29)
        break
      case 'hit':
        tone(315, 120, 0.15, 0.21, 0, 'triangle')
        burst(640, 300, 0.13, 0.43)
        break
      case 'kill':
      case 'death':
      case 'tower': {
        const length = name === 'kill' ? 0.47 : name === 'death' ? 0.65 : 0.85
        tone(117, 35, length, 0.46)
        burst(1740, 180, length * 0.45, 0.58)
        burst(440, 79, length, 0.8, 0.035)
        if (name !== 'kill') tone(270, 60, length, 0.18, 0.08, 'triangle')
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
