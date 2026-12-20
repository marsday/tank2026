import type { Dir, Input } from './types.ts'

export type PadAction = 'up' | 'down' | 'confirm' | 'back' | 'pause' | 'view' | 'swap'

// Standard Gamepad layout, in the same compass order as Dir.
const dpad = [12, 15, 13, 14]
const commands = [
  [9, 'pause'],
  [1, 'back'],
  [2, 'swap'],
  [3, 'view'],
  [0, 'confirm'],
] as const

function stickDirection(x: number, y: number, previous: Dir | null): Dir | null {
  const dx = Math.abs(x),
    dy = Math.abs(y)
  // Hysteresis both at rest and near the diagonal prevents jitter and menu repeats.
  if (Math.max(dx, dy) < (previous === null ? 0.4 : 0.26)) return null
  const horizontal = Math.abs(dx - dy) < 0.1 && previous !== null ? previous % 2 === 1 : dx > dy
  return horizontal ? (x > 0 ? 1 : 3) : y > 0 ? 2 : 0
}

class Controller {
  readonly index: number
  readonly id: string
  private buttons = 0
  private blocked = 0
  private stick: Dir | null = null
  private directions: Dir[] = []
  private dir: Dir | null = null
  private waitForCenter = false
  private fire = false
  private tap: Input = { dir: null, fire: false }

  constructor(pad: Gamepad) {
    this.index = pad.index
    this.id = pad.id
    this.sample(pad)
    this.reset()
  }

  reset() {
    // A held confirmation must never become a shot or confirm a second dialog.
    this.blocked = this.buttons
    this.waitForCenter = this.dir !== null || this.waitForCenter
    this.dir = null
    this.fire = false
    this.tap = { dir: null, fire: false }
  }

  sample(pad: Gamepad): PadAction | null {
    let buttons = 0
    for (let i = 0; i < 16; i++) {
      const button = pad.buttons[i]
      if (button?.pressed || button?.value > 0.5) buttons |= 1 << i
    }
    const pressed = buttons & ~this.buttons
    this.buttons = buttons
    this.blocked &= buttons
    this.fire = !!(buttons & ~this.blocked & ((1 << 0) | (1 << 7)))
    this.tap.fire ||= this.fire

    this.stick = stickDirection(pad.axes[0] ?? 0, pad.axes[1] ?? 0, this.stick)
    // The newest direction wins. For simultaneous presses, prefer north, east, south, west.
    this.directions = this.directions.filter((dir) => buttons & (1 << dpad[dir]))
    for (let i = dpad.length - 1; i >= 0; i--) {
      if (pressed & (1 << dpad[i])) this.directions.push(i as Dir)
    }
    const raw = this.directions.at(-1) ?? this.stick
    if (raw === null) this.waitForCenter = false
    const previous = this.dir
    this.dir = this.waitForCenter ? null : raw
    if (this.dir !== null) this.tap.dir = this.dir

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

  poll(pads: readonly (Gamepad | null)[], players = 2) {
    let action: PadAction | null = null,
      source = 0,
      changed = false
    const disconnected: number[] = []
    const available = pads.filter((pad): pad is Gamepad => !!pad?.connected && pad.mapping === 'standard')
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
      const command = controller.sample(available.splice(j, 1)[0])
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
    return { action, source, changed, disconnected }
  }
}
