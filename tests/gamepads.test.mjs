import test from 'node:test'
import assert from 'node:assert/strict'
import { Gamepads } from '../src/gamepads.ts'
import { createGame, step } from '../src/game.ts'
import { DX, DZ } from '../src/types.ts'

const idle = { dir: null, fire: false }

// Each poll receives a fresh snapshot, including holes left by disconnected pads.
function pad(index, buttons = [], x = 0, y = 0) {
  return {
    index,
    id: `Controller ${index}`,
    connected: true,
    mapping: 'standard',
    axes: [x, y, 0, 0],
    buttons: Array.from({ length: 17 }, (_, i) => {
      const pressed = buttons.includes(i)
      return { pressed, touched: pressed, value: Number(pressed) }
    }),
  }
}

// Edge on macOS reports the Xiaomi D-pad as a hat on axis 9.
function xiaomi(buttons = [], hat = 0, x = 0, y = 0) {
  const raw = pad(1, buttons)
  return {
    ...raw,
    id: '小米蓝牙手柄 (Vendor: 2717 Product: 3144)',
    mapping: '',
    buttons: raw.buttons.slice(0, 16),
    axes: [x, y, 0, 0, 0, 0, 0, -1, 0, hat, 0, 0],
  }
}

test('Gamepads · a raw Xiaomi pad and a standard Pro Controller use independent layouts', () => {
  const input = new Gamepads()
  const pro = (buttons) => ({ ...pad(0, buttons), id: 'Pro Controller' })
  assert.equal(input.poll([pro(), xiaomi()]).unsupported, false)
  assert.deepEqual(input.numbers, [1, 2])
  for (const [button, action] of [
    [0, 'confirm'],
    [1, 'back'],
    [3, 'swap'],
    [4, 'view'],
    [11, 'pause'],
  ]) {
    input.poll([pro(), xiaomi()])
    const result = input.poll([pro(), xiaomi([button])])
    assert.equal(result.source, 1)
    assert.equal(result.action, action)
    assert.equal(input.read(1).fire, button === 0)
  }
  assert.equal(input.poll([pro([7, 14]), xiaomi([9], 0, 1)]).action, null)
  assert.deepEqual(input.read(0), { dir: 3, fire: true })
  assert.deepEqual(input.read(1), { dir: 1, fire: true })
  input.poll([pro(), xiaomi([7])])
  assert.deepEqual(input.read(1), idle)
})

test('Gamepads · Xiaomi hat overrides the stick and returns to neutral on release', () => {
  const input = new Gamepads()
  input.poll([null, xiaomi()])
  for (const [hat, dir] of [[-1, 0], [-3 / 7, 1], [1 / 7, 2], [5 / 7, 3], [1, 0]]) {
    input.poll([null, xiaomi([], hat, 0, 1)])
    assert.equal(input.read(0).dir, dir)
  }
  input.poll([null, xiaomi([], 3.2857)])
  assert.deepEqual(input.read(0), idle)
})

test('Gamepads · standard Xiaomi mapping takes precedence and unknown raw pads stay unassigned', () => {
  const input = new Gamepads()
  const standard = (buttons) => ({ ...pad(0, buttons), id: xiaomi().id })
  const unknown = { ...xiaomi(), id: 'Unknown (Vendor: 1234 Product: 5678)' }
  assert.equal(input.poll([standard(), unknown]).unsupported, true)
  assert.deepEqual(input.numbers, [1, null])
  assert.equal(input.poll([standard([9]), unknown]).action, 'pause')
  assert.deepEqual(input.read(0), idle)
})

test('Gamepads · menu buttons generate one action per press, never on connection', () => {
  const input = new Gamepads()
  assert.equal(input.poll([pad(0, [0])]).action, null)
  for (const [button, action] of [
    [0, 'confirm'],
    [1, 'back'],
    [2, 'swap'],
    [3, 'view'],
    [9, 'pause'],
    [12, 'up'],
    [13, 'down'],
  ]) {
    input.poll([pad(0)])
    assert.equal(input.poll([pad(0, [button])]).action, action)
    assert.equal(input.poll([pad(0, [button])]).action, null)
  }
})

test('Gamepads · analog drift is neutral, the dominant axis wins and D-pad takes priority', () => {
  const input = new Gamepads()
  input.poll([pad(0)])
  for (const [x, y, buttons, dir] of [
    [0.08, -0.08, [], null],
    [0.5, -0.95, [], 0],
    [0.95, 0.5, [], 1],
    [0, 1, [], 2],
    [-1, 0, [], 3],
    [1, 0, [14], 3],
    [0, -1, [15], 1],
  ]) {
    input.poll([pad(0, buttons, x, y)])
    assert.deepEqual(input.read(0), { dir, fire: false })
  }
})

test('Gamepads · a stick bouncing back on the next firing tick cannot reverse the shell', () => {
  for (const button of [0, 7]) {
    const game = createGame()
    const input = new Gamepads()
    input.poll([pad(0)])
    function advance(y) {
      input.poll([pad(0, [button], 0, y)])
      step(game, [input.read(0)])
    }
    for (let tick = 0; tick < 24; tick++) advance(-1)
    const tank = game.tanks[0]
    const z = tank.z
    advance(0.3)
    assert.equal(game.events.find((e) => e.type === 'fire')?.dir, 0)
    assert.equal(tank.dir, 0)
    assert.equal(tank.z, z)
    const shell = game.shells.find((s) => s.owner === tank.id)
    assert.equal(shell.dir, 0)
    assert.ok(shell.z < tank.z)
  }
})

test('Gamepads · a brief opposite deflection between ticks never becomes a buffered turn', () => {
  for (const dir of [0, 1, 2, 3]) {
    const input = new Gamepads()
    let now = 0
    const move = (amount, buttons = []) =>
      input.poll([pad(0, buttons, DX[dir] * amount, DZ[dir] * amount)], 1, (now += 5))
    move(0)
    move(1)
    assert.equal(input.read(0).dir, dir)
    move(0.3)
    assert.equal(input.read(0).dir, dir)
    move(-0.32, [7])
    move(0)
    assert.deepEqual(input.read(0), { dir: null, fire: true })
    assert.deepEqual(input.read(0), idle)
    move(1)
    assert.equal(input.read(0).dir, dir)
    move(1)
    move(-1, [0])
    move(0)
    assert.deepEqual(input.read(0), { dir: null, fire: true })
    assert.deepEqual(input.read(0), idle)
  }
})

test('Gamepads · releasing after two seconds of driving stops without turning in all four directions', () => {
  const lanes = [
    [0.5, 10.5],
    [0.5, 7.5],
    [0.5, 0.5],
    [14.5, 7.5],
  ]
  for (const [dir, [x, z]] of lanes.entries()) {
    for (const rebound of [
      [-1],
      [0, -0.94, -0.77, -0.64, -0.5, -0.43],
      [-0.9, 0, -1, -0.92, 0, -0.6],
      [0, 0, 0, 0, -0.57],
    ]) {
      const game = createGame()
      game.warnings = []
      game.spawnCooldown = 10000
      const tank = game.tanks[0]
      tank.x = x
      tank.z = z
      const input = new Gamepads()
      input.poll([pad(0)], 1, 0)
      const drive = (amount) => {
        const controller = pad(0, [], DX[dir] * amount, DZ[dir] * amount)
        const { action } = input.poll([controller], 1, ((game.tick + 1) * 1000) / 60)
        step(game, [input.read(0)])
        return action
      }
      for (let i = 0; i < 120; i++) drive(1)
      assert.equal(tank.moving, true)
      assert.equal(tank.dir, dir)
      const stop = [tank.x, tank.z]
      for (const amount of [...rebound, 0, 0]) {
        assert.equal(drive(amount), null)
        assert.equal(tank.dir, dir)
        assert.equal(tank.moving, false)
        assert.deepEqual([tank.x, tank.z], stop)
      }
    }
  }
})

test('Gamepads · the D-pad masks a drifting stick without transferring its direction on release', () => {
  const input = new Gamepads()
  input.poll([pad(0), pad(1)])
  input.poll([pad(0, [12], 0, 0.9), pad(1)])
  assert.equal(input.read(0).dir, 0)
  input.poll([pad(0, [7], 0, 0.32), pad(1, [0], 0, 0.9)])
  assert.deepEqual(input.read(0), { dir: null, fire: true })
  assert.deepEqual(input.read(1), { dir: 2, fire: true })
  input.poll([pad(0, [13, 7], 0, -1), pad(1)])
  assert.deepEqual(input.read(0), { dir: 2, fire: true })
})

test('Gamepads · stick reversals need a steady push, right-angle turns and fresh starts are immediate', () => {
  const input = new Gamepads()
  const sample = (time, y, x = 0, buttons = []) => {
    input.poll([pad(0, buttons, x, y)], 1, time)
    return input.read(0)
  }
  sample(0, 0)
  assert.equal(sample(5, -1).dir, 0)
  assert.equal(sample(17, 0).dir, null)
  assert.deepEqual(sample(25, 0.48, 0, [7]), { dir: null, fire: true })
  assert.equal(sample(70, 0.48).dir, null)
  assert.equal(sample(80, 0.48).dir, 2)
  assert.deepEqual(sample(90, -0.9, 0, [0]), { dir: null, fire: true })
  assert.deepEqual(sample(145, -1, 0, [0]), { dir: 0, fire: true })
  assert.equal(sample(155, 0, 0.45).dir, 1)
  assert.equal(sample(165, 0).dir, null)
  assert.equal(sample(300, 0, -1).dir, 3)
})

test('Gamepads · pending reversals are independent for each player and cleared on reset', () => {
  const input = new Gamepads()
  const sample = (time, y, x) => {
    input.poll([pad(0, [], 0, y), pad(1, [], x)], 2, time)
    return [input.read(0).dir, input.read(1).dir]
  }
  sample(0, 0, 0)
  assert.deepEqual(sample(20, -1, 1), [0, 1])
  assert.deepEqual(sample(60, 1, -1), [null, null])
  assert.deepEqual(sample(90, 0, -1), [null, null])
  assert.deepEqual(sample(120, 1, -1), [null, 3])
  input.reset()
  assert.deepEqual(sample(200, 1, -1), [null, null])
  assert.deepEqual(sample(220, 0, 0), [null, null])
  assert.deepEqual(sample(240, 1, -1), [2, 3])
})

test('Gamepads · a tap between ticks fires once, held trigger keeps firing', () => {
  const input = new Gamepads()
  input.poll([pad(0)])
  input.poll([pad(0, [0])])
  input.poll([pad(0)])
  assert.equal(input.read(0).fire, true)
  assert.deepEqual(input.read(0), idle)
  input.poll([pad(0, [7])])
  assert.equal(input.read(0).fire, true)
  assert.equal(input.read(0).fire, true)
})

test('Gamepads · resetting screens blocks held input until release', () => {
  const input = new Gamepads()
  input.poll([pad(0)])
  input.poll([pad(0, [0])])
  input.reset()
  assert.equal(input.poll([pad(0, [0])]).action, null)
  assert.deepEqual(input.read(0), idle)
  input.poll([pad(0)])
  assert.equal(input.poll([pad(0, [0])]).action, 'confirm')
  assert.equal(input.read(0).fire, true)
})

test('Gamepads · disconnecting P1 never moves P2 into the vacated slot', () => {
  const input = new Gamepads()
  assert.equal(input.poll([null, pad(1), null, pad(3)]).changed, true)
  assert.deepEqual(input.assigned, [true, true])
  input.poll([null, pad(1, [15]), null, pad(3, [14, 7])])
  assert.deepEqual(input.read(0), { dir: 1, fire: false })
  assert.deepEqual(input.read(1), { dir: 3, fire: true })
  const remaining = [null, null, null, pad(3, [14, 7])]
  assert.deepEqual(input.poll(remaining).disconnected, [1])
  assert.deepEqual(input.assigned, [false, true])
  assert.deepEqual(input.read(0), idle)
  assert.deepEqual(input.read(1), { dir: 3, fire: true })
  assert.deepEqual(input.poll(remaining).disconnected, [])
})

test('Gamepads · swapping routes a single controller to the keyboard partner', () => {
  const input = new Gamepads()
  input.poll([pad(0)])
  input.swap()
  input.poll([pad(0)])
  assert.deepEqual(input.assigned, [false, true])
  input.poll([pad(0, [13, 7])])
  assert.deepEqual(input.read(0), idle)
  assert.deepEqual(input.read(1), { dir: 2, fire: true })
})

test('Gamepads · solo sessions ignore button presses and loss of an extra pad', () => {
  const input = new Gamepads()
  input.poll([pad(0), pad(1)], 1)
  assert.equal(input.poll([pad(0), pad(1, [9])], 1).action, null)
  assert.deepEqual(input.poll([pad(0), null], 1).disconnected, [])
})

test('Gamepads · a replacement at the same index must release its buttons before taking control', () => {
  const input = new Gamepads()
  input.poll([
    { ...pad(0), mapping: '' },
    { ...pad(1), connected: false },
  ])
  assert.deepEqual(input.assigned, [false, false])
  input.poll([pad(0)])
  const replacement = { ...pad(0, [0, 12]), id: 'Replacement' }
  assert.deepEqual(input.poll([replacement]).disconnected, [1])
  assert.equal(input.poll([replacement]).action, null)
  assert.deepEqual(input.read(0), idle)
  input.poll([{ ...pad(0), id: replacement.id }])
  input.poll([replacement])
  assert.deepEqual(input.read(0), { dir: 0, fire: true })
})

test('Gamepads · the latest D-pad direction wins and letting go restores the previous one', () => {
  const input = new Gamepads()
  input.poll([pad(0)])
  for (const [buttons, dir] of [
    [[12, 15], 0],
    [[12, 15, 14], 3],
    [[12, 15], 0],
    [[15], 1],
    [[], null],
  ]) {
    input.poll([pad(0, buttons)])
    assert.equal(input.read(0).dir, dir)
  }
})

test('Gamepads · a pause from either player takes priority over a simultaneous shot', () => {
  const input = new Gamepads()
  input.poll([pad(0), pad(1)])
  assert.equal(input.poll([pad(0, [0]), pad(1, [9])]).action, 'pause')
  input.reset()
  assert.equal(input.poll([pad(0, [0]), pad(1, [9])]).action, null)
  assert.deepEqual(input.read(0), idle)
})
