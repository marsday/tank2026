import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, step } from '../src/game.ts'
import { canPlace, firstTarget } from '../src/physics.ts'

const idle = { dir: null, fire: false }
const fire = { dir: null, fire: true }
const north = { dir: 0, fire: false }
const enemies = (game) => game.tanks.filter((t) => !t.player)
const player = (game, number = 1) => game.tanks.find((t) => t.player === number)

function run(game, ticks, p1 = idle, p2 = idle) {
  for (let i = 0; i < ticks; i++) step(game, [p1, p2])
}

// Keep the actual map and simulation, delaying reinforcements for isolated cases.
function range(lives = [3], stage = 0) {
  const game = createGame(stage, lives)
  game.warnings = []
  game.spawnCooldown = 10_000
  return game
}

function addEnemy(game, kind, x, z) {
  const tank = { ...player(game), kind, id: game.nextId++, player: 0, shield: 0, x, z }
  game.tanks.push(tank)
  return tank
}

function shell(x, z, dir, friendly) {
  return { x, z, dir, friendly, owner: friendly ? 1 : 3 }
}

function hit(game, tank) {
  game.shells.push(shell(tank.x, tank.z, 0, !tank.player))
}

test('A01 · a warning reserves one vehicle without reducing the remaining count', () => {
  const game = createGame()
  assert.equal(game.players[0].lives, 3)
  assert.equal(game.score, 0)
  assert.equal(game.remaining, 12)
  assert.equal(game.warnings[0].spawn.gate, 'A')
  const p1 = player(game)
  assert.deepEqual([p1.x, p1.z, p1.dir], [5.5, 9.5, 0])
  run(game, 59)
  assert.equal(enemies(game).length, 0)
  run(game, 1)
  assert.equal(enemies(game).length, 1)
  assert.equal(game.remaining, 12)
})

test('A02 · turning and firing in one tick uses the new heading, even at a wall', () => {
  const game = range()
  const tank = player(game)
  Object.assign(tank, { x: 5.6, z: 4.5 }) // touching the left steel pier
  step(game, [{ dir: 1, fire: true }])
  assert.deepEqual([tank.x, tank.z, tank.dir], [5.6, 4.5, 1])
  assert.ok(game.events.some((e) => e.type === 'fire' && e.tankId === tank.id && e.dir === 1))
  assert.ok(game.events.some((e) => e.type === 'steel' && e.dir === 1))
  assert.equal(game.shells.length, 0)
})

test('Impact feedback follows the incoming shell at the surface and the final blast at the tank center', () => {
  const game = range()
  Object.assign(player(game), { x: 2.5, z: 7.5 })
  const target = addEnemy(game, 'heavy', 4.5, 7.5)
  target.hp = 2
  for (const type of ['hit', 'kill']) {
    game.shells.push(shell(4, 7.5, 1, true))
    step(game, [idle])
    const impact = game.events.find((event) => event.type === type)
    assert.equal(impact.tankId, target.id)
    assert.equal(impact.dir, 1)
    assert.ok(Math.abs(impact.x - (type === 'hit' ? target.x - 0.45 : target.x)) < 1e-6)
    assert.equal(impact.z, type === 'hit' ? 7.5 : target.z)
  }
})

test('A03 · snap only when turning within tolerance, never on straight travel', () => {
  function approach(x, dir) {
    const game = range()
    game.bricks[4][7] = 0
    const tank = Object.assign(player(game), { x, z: 5.5, dir })
    run(game, 20, north)
    return tank
  }
  assert.equal(approach(7.58, 1).x, 7.5)
  assert.equal(approach(7.58, 0).x, 7.58)
  const blocked = approach(7.68, 1)
  assert.equal(blocked.x, 7.68)
  assert.ok(blocked.z >= 5.4 - 1e-8)
})

test('A04 · a half-width breach admits a shell but blocks the whole tank', () => {
  const game = range()
  const tank = Object.assign(player(game), { x: 7.25, z: 6.5 })
  run(game, 24, fire)
  assert.equal(game.bricks[4][7], 0b1011)
  run(game, 24, fire)
  assert.equal(game.bricks[4][7], 0b1010)
  assert.equal(canPlace(game, 7.25, 4.5, tank.id), false)
  run(game, 15, fire)
  assert.ok(game.shells.some((s) => s.z < 4))
  assert.equal(game.bricks[4][7], 0b1010)
  run(game, 30)
  tank.x = 7.75
  run(game, 48, fire)
  assert.equal(game.bricks[4][7], 0)
  tank.x = 7.5
  run(game, 60, north)
  assert.ok(tank.z < 4)
})

test('A05 · the center seam takes four hits, one quadrant per shot', () => {
  const game = range()
  Object.assign(player(game), { x: 7.5, z: 6.5 })
  for (const expected of [0b1011, 0b0011, 0b0010, 0]) {
    run(game, 24, fire)
    assert.equal(game.bricks[4][7], expected)
  }
})

test('A05 · water blocks movement but leaves the firing lane open', () => {
  const game = range()
  const tank = Object.assign(player(game), { x: 4.5, z: 6.5 })
  step(game, [fire])
  run(game, 21, north)
  assert.ok(tank.z >= 6.4 - 1e-8)
  assert.ok(game.shells[0].z < 3)
})

test('A06 · opposing shots intercept head-on and at a crossing, allies pass through', () => {
  for (const [x, z, dir, friendly, survivors] of [
    [4.14, 7.5, 3, false, 0], // both end positions would miss
    [4.06, 7.4, 2, false, 0],
    [4.14, 7.5, 3, true, 2],
  ]) {
    const game = range()
    game.shells.push(shell(4, 7.5, 1, true), shell(x, z, dir, friendly))
    step(game, [idle])
    assert.equal(game.shells.length, survivors)
    assert.equal(
      game.events.some((e) => e.type === 'intercept'),
      !friendly,
    )
  }
})

test('A07 · holding fire respects both flight limit and cooldown', () => {
  const game = range()
  Object.assign(player(game), { x: 1.5, z: 7.5, dir: 1 })
  run(game, 40, fire)
  assert.equal(game.shells.length, 1)
  const close = range()
  Object.assign(player(close), { x: 7.5, z: 5.4 })
  run(close, 24, fire)
  assert.equal(close.bricks[4][7], 0b1011)
  step(close, [fire])
  assert.equal(close.bricks[4][7], 0b0011)
})

test('A08 · shield pickup precedes damage, refreshes and expires without stacking', () => {
  const game = range()
  const tank = player(game)
  tank.shield = 0
  const pickup = { x: tank.x, z: tank.z, kind: 'shield', ticks: 600 }
  game.pickups.push({ ...pickup }, { ...pickup, x: 1.5 })
  hit(game, tank)
  step(game, [idle])
  assert.equal(game.players[0].lives, 3)
  assert.equal(tank.shield, 300)
  run(game, 20)
  game.pickups.push({ ...pickup })
  step(game, [idle])
  assert.equal(tank.shield, 300)
  run(game, 300)
  assert.equal(tank.shield, 0)
  assert.equal(game.pickups.length, 1)
  run(game, 279)
  assert.equal(game.pickups.length, 0)
})

test('A08 · boost allows two shots 15 ticks apart and expiry preserves both', () => {
  const game = range()
  const tank = Object.assign(player(game), { x: 1.5, z: 7.5, dir: 1 })
  game.pickups.push({ x: tank.x, z: tank.z, kind: 'boost', ticks: 600 })
  step(game, [fire])
  assert.equal(tank.boost, 480)
  run(game, 14, fire)
  assert.equal(game.shells.length, 1)
  step(game, [fire])
  assert.equal(game.shells.length, 2)
  run(game, 17, fire)
  assert.equal(game.shells.length, 2)
  tank.boost = 1
  step(game, [fire])
  assert.equal(tank.boost, 0)
  assert.equal(game.shells.length, 2)
})

test('A09 · simultaneous fatal hits cost one life, occupied spawn uses the first reserve', () => {
  const game = range([3, 3])
  const tank = Object.assign(player(game), { shield: 0, boost: 150 })
  hit(game, tank)
  hit(game, tank)
  step(game, [idle, idle])
  assert.equal(game.players[0].lives, 2)
  assert.equal(game.shells.length, 0)
  Object.assign(player(game, 2), { x: tank.x, z: tank.z })
  run(game, 119)
  assert.equal(player(game), undefined)
  run(game, 1)
  const revived = player(game)
  assert.deepEqual([revived.x, revived.z, revived.dir, revived.shield, revived.boost], [4.5, 9.5, 0, 120, 0])
})

test('A10 · occupying a gate redirects the warning without duplicating the spawn', () => {
  const game = createGame()
  Object.assign(player(game), { x: 1.5, z: 0.5 })
  run(game, 60)
  assert.equal(enemies(game).length, 0)
  assert.equal(game.warnings.length, 1)
  assert.deepEqual([game.warnings[0].x, game.warnings[0].z], [7.5, 0.5])
  run(game, 60)
  assert.equal(enemies(game).length, 1)
  assert.equal(game.remaining, 12)
})

test('A11 · waves reserve capacity and leave a full 3 seconds between deployments', () => {
  const game = createGame()
  run(game, 300)
  assert.equal(enemies(game).length, 3)
  for (const tank of enemies(game)) hit(game, tank)
  run(game, 1)
  assert.equal(game.remaining, 9)
  assert.equal(game.status, 'playing')
  assert.equal(game.intermission, 180)
  run(game, 179)
  assert.equal(game.warnings.length, 0)
  run(game, 1)
  assert.equal(game.warnings.length, 1)
  assert.equal(game.remaining, 9)
  assert.equal(game.wave, 1)
})

test('A12 · losing the target resets the 21-tick aiming period', () => {
  const game = range()
  const p1 = Object.assign(player(game), { x: 4.5, z: 7.5 })
  const scout = addEnemy(game, 'scout', 2.5, 7.5)
  run(game, 12)
  assert.equal(scout.aim, 12)
  p1.z = 6.5
  run(game, 1)
  assert.equal(scout.aim, 0)
  p1.z = 7.5
  run(game, 20)
  assert.equal(game.shells.length, 0)
  run(game, 1)
  assert.ok(game.events.some((e) => e.type === 'enemyFire'))
})

test('A13 · a friendly or enemy hit on the exposed tower ends play', () => {
  for (const friendly of [true, false]) {
    const game = range()
    game.bricks[8][7] = 0
    game.shells.push(shell(7.5, 8.9, 2, friendly))
    run(game, 1)
    assert.equal(game.status, 'destroyed')
  }
})

test('A14 · last kill cannot override a loss. Later hits cannot change a win', () => {
  for (const [lives, threat, status] of [
    [3, 'tower', 'destroyed'],
    [1, 'player', 'eliminated'],
    [2, 'player', 'clear'],
    [3, 'later', 'clear'],
  ]) {
    const game = createGame(0, [lives])
    run(game, 60)
    game.remaining = 1
    hit(game, enemies(game)[0])
    if (threat === 'player') {
      player(game).shield = 0
      hit(game, player(game))
    } else {
      game.bricks[8][7] = 0
      game.shells.push(shell(7.5, threat === 'tower' ? 8.9 : 8.8, 2, false))
    }
    run(game, 1)
    assert.equal(game.status, status)
    assert.equal(game.remaining, 0)
    assert.equal(game.shells.length, 0)
    const score = game.score
    run(game, 120, fire)
    assert.equal(game.status, status)
    assert.equal(game.score, score)
    assert.equal(game.shells.length, 0)
  }
})

test('B01 · friendly fire stops harmlessly, simultaneous pickup goes to P1', () => {
  const game = range([3, 3])
  const first = Object.assign(player(game), { x: 2.5, z: 7.5, dir: 1, shield: 0 })
  const second = Object.assign(player(game, 2), { x: 3.5, z: 7.5, dir: 3, shield: 0 })
  assert.equal(firstTarget(game, first, 1), second)
  game.pickups.push({ x: 3, z: 7.5, ticks: 600, kind: 'boost' })
  step(game, [fire, fire])
  run(game, 2)
  assert.equal(game.shells.length, 0)
  assert.deepEqual(
    game.players.map((p) => p.lives),
    [3, 3],
  )
  assert.ok(first.boost > 0)
  assert.equal(second.boost, 0)
  assert.equal(game.pickups.length, 0)
})

test('B02 · one eliminated player does not end a two-player run', () => {
  const game = range([1, 1])
  for (const tank of game.tanks) tank.shield = 0
  hit(game, player(game))
  run(game, 1)
  assert.equal(game.status, 'playing')
  run(game, 240)
  assert.equal(player(game), undefined)
  hit(game, player(game, 2))
  run(game, 1)
  assert.equal(game.status, 'eliminated')
})

test('B03 · three hits destroy a heavy, simultaneous extra hits never duplicate rewards', () => {
  const game = createGame(1)
  game.warnings[0].spawn = { gate: 'B', kind: 'heavy', drop: 'boost' }
  run(game, 60)
  const enemy = enemies(game)[0]
  assert.equal(enemy.hp, 3)
  for (const hp of [2, 1]) {
    hit(game, enemy)
    run(game, 1)
    assert.equal(enemy.hp, hp)
    assert.equal(game.score, 0)
  }
  hit(game, enemy)
  hit(game, enemy)
  run(game, 1)
  assert.equal(game.score, 300)
  assert.equal(game.kills.heavy, 1)
  assert.equal(game.remaining, 14)
  assert.deepEqual(game.pickups, [{ kind: 'boost', x: enemy.x, z: enemy.z, ticks: 600 }])
})

test('B04 · retrying a checkpoint starts with fresh terrain, timers and kills', () => {
  const lives = [2, 1]
  const game = createGame(1, lives, 1350)
  game.bricks[1][6] = 0
  player(game).shield = 0
  hit(game, player(game))
  run(game, 60)
  hit(game, enemies(game)[0])
  run(game, 1)
  assert.equal(game.score, 1450)
  const retry = createGame(1, lives, 1350)
  assert.deepEqual(
    retry.players.map((p) => p.lives),
    [2, 1],
  )
  assert.equal(retry.bricks[1][6], 15)
  assert.equal(retry.remaining, 15)
  assert.equal(retry.score, 1350)
  assert.equal(retry.tick, 0)
})

test('B06 · patrols south of the tower must flank the steel pier and open a lane', () => {
  const game = range([3], 2)
  Object.assign(player(game), { x: 0.5, z: 0.5 })
  const patrol = addEnemy(game, 'patrol', 8.5, 10.5)
  assert.equal(firstTarget(game, patrol, 0), 'steel')
  for (let i = 0; i < 1200 && game.status === 'playing'; i++) {
    run(game, 1)
    assert.ok(!game.events.some((e) => e.type === 'steel'))
  }
  assert.equal(game.status, 'destroyed')
  assert.ok(game.bricks[8][7] < 15 || game.bricks[8][9] < 15)
})
