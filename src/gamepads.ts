import type { Dir, Input } from './types.ts'

export type PadAction = 'up' | 'down' | 'confirm' | 'back' | 'pause' | 'view' | 'swap'

// Standard Gamepad layout, in the same compass order as Dir.
const dpad = [12, 15, 13, 14]
const REVERSE_CONFIRM_MS = 55
const CENTER_SETTLE_MS = 120
const STICK_TOLERANCE = 0.1
const commands = [
  [9, 'pause'],
  [1, 'back'],
  [2, 'swap'],
  [3, 'view'],
  [0, 'confirm'],
] as const

// Edge on macOS exposes the Xiaomi Bluetooth Gamepad as raw HID. Translate
// only this layout, before applying the usual press, hold and reset rules.
const xiaomiId = /\bVendor:\s*2717\s+Product:\s*3144\b/i
const xiaomiButtons = [
  [0, 0], // A
  [1, 1], // B
  [3, 2], // X
  [4, 3], // Y
  [9, 7], // RT
  [11, 9], // Start
] as const
const [up, right, down, left] = dpad.map((i) => 1 << i)
const hatDirections = [up, up | right, right, right | down, down, down | left, left, left | up]

function buttonMask(pad: Gamepad) {
  let mask = 0
  for (let i = 0; i < 16; i++) {
    const button = pad.buttons[i]
    if (button?.pressed || button?.value > 0.5) mask |= 1 << i
  }
  if (pad.mapping === 'standard') return mask

  let mapped = 0
  for (const [raw, standard] of xiaomiButtons) if (mask & (1 << raw)) mapped |= 1 << standard
  // Eight clockwise positions from -1 to +1. Zero at startup and >1 on release are neutral.
  const hat = pad.axes[9]
  if (hat && Math.abs(hat) <= 1) mapped |= hatDirections[Math.round(((hat + 1) * 7) / 2)]
  return mapped
}

function stickDirection(x: number, y: number, previous: Dir | null): Dir | null {
  const dx = Math.abs(x),
    dy = Math.abs(y)
  // Near a diagonal, keep the previous axis. Only the same signed direction
  // can use the lower release threshold, never a rebound across the center.
  const horizontal = Math.abs(dx - dy) < 0.1 && previous !== null ? previous % 2 === 1 : dx > dy
  const dir = horizontal ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0
  return (horizontal ? dx : dy) >= (dir === previous ? 0.26 : 0.4) ? dir : null
}

class Controller {
  readonly index: number
  readonly id: string
  private buttons = 0
  private blocked = 0
  private stick: Dir | null = null
  private lastDir: Dir | null = null
  private centeredSince: number | null = null
  private reversal: { since: number; peak: number } | null = null
  private directions: Dir[] = []
  private dir: Dir | null = null
  private waitForCenter = false
  private fire = false
  private tap: Input = { dir: null, fire: false }

  constructor(pad: Gamepad) {
    this.index = pad.index
    this.id = pad.id
    this.sample(pad, 0)
    this.reset()
  }

  reset() {
    // A held confirmation must never become a shot or confirm a second dialog.
    this.blocked = this.buttons
    this.waitForCenter = this.dir !== null || this.reversal !== null || this.waitForCenter
    this.dir = null
    this.lastDir = null
    this.centeredSince = null
    this.reversal = null
    this.fire = false
    this.tap = { dir: null, fire: false }
  }

  private direction(pad: Gamepad, now: number): Dir | null {
    // A stick masked by the D-pad must cross the start threshold again.
    const digital = this.directions.at(-1)
    const x = pad.axes[0] ?? 0,
      y = pad.axes[1] ?? 0
    this.stick = digital === undefined ? stickDirection(x, y, this.stick) : null
    const dir = digital ?? this.stick
    if (dir === null) {
      this.waitForCenter = false
      this.centeredSince ??= now
      this.reversal = null
      return null
    }
    if (this.waitForCenter) return null

    // A spring can cross neutral several times and even report full travel.
    // Only a settled center makes the next push a fresh start.
    if (this.centeredSince !== null && now - this.centeredSince >= CENTER_SETTLE_MS) this.lastDir = null
    this.centeredSince = null
    if (digital === undefined && this.lastDir !== null && Math.abs(dir - this.lastDir) === 2) {
      const strength = Math.abs(dir % 2 ? x : y)
      // A decaying rebound must not count as a sustained push in reverse.
      if (!this.reversal || strength < this.reversal.peak - STICK_TOLERANCE) {
        this.reversal = { since: now, peak: strength }
      }
      this.reversal.peak = Math.max(this.reversal.peak, strength)
      if (now - this.reversal.since < REVERSE_CONFIRM_MS) {
        this.stick = null
        return null
      }
    }
    this.reversal = null
    this.lastDir = dir
    return dir
  }

  sample(pad: Gamepad, now: number): PadAction | null {
    const buttons = buttonMask(pad)
    const pressed = buttons & ~this.buttons
    this.buttons = buttons
    this.blocked &= buttons
    this.fire = !!(buttons & ~this.blocked & ((1 << 0) | (1 << 7)))
    this.tap.fire ||= this.fire

    // The newest direction wins. For simultaneous presses, prefer north, east, south, west.
    this.directions = this.directions.filter((dir) => buttons & (1 << dpad[dir]))
    for (let i = dpad.length - 1; i >= 0; i--) {
      if (pressed & (1 << dpad[i])) this.directions.push(i as Dir)
    }
    const previous = this.dir
    this.dir = this.direction(pad, now)
    // Buffer new taps only. Repeated samples of a held stick must not move
    // the tank an extra tick when it is released between simulation ticks.
    if (this.dir !== null && this.dir !== previous) this.tap.dir = this.dir

    for (const [index, command] of commands) if (pressed & (1 << index)) return command
    if (this.dir !== previous && this.dir === 0) return 'up'
    if (this.dir !== previous && this.dir === 2) return 'down'
    return null
  }

  read(): Input {
    // A display frame may contain zero, one or several simulation ticks.
    const input = { dir: this.dir ?? this.tap.dir, fire: this.fire || this.tap.fire }
    this.tap.dir = null
    this.tap.fire = false
    return input
  }
}

export class Gamepads {
  private slots: (Controller | null)[] = [null, null]

  get assigned() {
    return this.slots.map(Boolean)
  }

  get numbers() {
    return this.slots.map((pad) => (pad ? pad.index + 1 : null))
  }

  swap() {
    this.slots.reverse()
    this.reset()
  }

  reset() {
    for (const pad of this.slots) pad?.reset()
  }

  read(player: number): Input {
    return this.slots[player]?.read() ?? { dir: null, fire: false }
  }

  poll(pads: readonly (Gamepad | null)[], players = 2, now = performance.now()) {
    let action: PadAction | null = null,
      source = 0,
      changed = false
    const disconnected: number[] = []
    const available: Gamepad[] = []
    let unsupported = false
    for (const pad of pads) {
      if (!pad?.connected) continue
      if (pad.mapping === 'standard' || (pad.mapping === '' && xiaomiId.test(pad.id))) available.push(pad)
      else unsupported = true
    }
    // Keep existing assignments even when a browser reuses a lower device index.
    for (const [i, controller] of this.slots.entries()) {
      if (!controller) continue
      const j = available.findIndex((p) => p.index === controller.index && p.id === controller.id)
      if (j < 0 || i >= players) {
        this.slots[i] = null
        if (i < players) disconnected.push(i + 1)
        changed = true
        continue
      }
      const command = controller.sample(available.splice(j, 1)[0], now)
      if (command && (!action || command === 'pause')) {
        action = command
        source = i
      }
    }
    for (let i = 0; i < players && available.length; i++) {
      if (this.slots[i]) continue
      this.slots[i] = new Controller(available.shift()!)
      changed = true
    }
    return { action, source, changed, disconnected, unsupported }
  }
}
