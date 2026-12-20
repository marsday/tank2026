import test from 'node:test'
import assert from 'node:assert/strict'
import { Gamepads } from '../src/gamepads.ts'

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
