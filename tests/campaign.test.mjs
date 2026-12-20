import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, step } from '../src/game.ts'
import { firstTarget, canPlace } from '../src/physics.ts'
import { levels, STATS } from '../src/levels.ts'
import { DX, DZ } from '../src/types.ts'

// Play using only the two controls available on the keyboard. This smoke test
// intentionally depends on the current balance, unlike the isolated rule tests.
const idle = { dir: null, fire: false }
const atCenter = (x) => Math.floor(x) + 0.5
const close = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) < 0.026

function driver(directions) {
  const waypoints = new WeakMap()
  const sight = (game, point) => directions.find((dir) => firstTarget(game, point, dir)?.player === 0)

  // BFS to a tile with a clear shot. Only follow the first leg before replanning.
  function nextTile(game, tank) {
    const origin = { x: atCenter(tank.x), z: atCenter(tank.z), id: tank.id }
    if (!close(tank, origin) && canPlace(game, origin.x, origin.z, tank.id)) return origin
    const queue = [origin]
    const visited = new Set()
    for (const tile of queue) {
      const key = tile.z * game.level.map[0].length + tile.x
      if (visited.has(key)) continue
      visited.add(key)
      if (sight(game, tile) !== undefined) return tile.first ?? tile
      for (const dir of directions) {
        const to = { x: tile.x + DX[dir], z: tile.z + DZ[dir], id: tank.id }
        if (canPlace(game, to.x, to.z, tank.id)) queue.push({ ...to, first: tile.first ?? to })
      }
    }
  }

  return (game, number) => {
    const tank = game.tanks.find((t) => t.player === number)
    if (!tank) return idle
    const shot = sight(game, tank)
    if (shot !== undefined) {
      waypoints.delete(tank)
      return { dir: tank.dir === shot ? null : shot, fire: true }
    }
    if (!game.tanks.some((t) => !t.player)) return idle
    let goal = waypoints.get(tank)
    if (!goal || close(tank, goal)) {
      goal = nextTile(game, tank)
      if (!goal || close(tank, goal)) return idle
      waypoints.set(tank, goal)
    }
    const dx = goal.x - tank.x,
      dz = goal.z - tank.z
    const dir = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0
    if (!canPlace(game, tank.x + 0.05 * DX[dir], tank.z + 0.05 * DZ[dir], tank.id)) {
      waypoints.delete(tank)
      return idle
    }
    return { dir, fire: false }
  }
}

// Each stage has a 1P route and a 2P route. Each word covers one wave.
// 'NWSE:N1W3' holds north for 20 ticks and west for 60, then lets the driver
// break ties in N/W/S/E order. Lowercase also fires, '-' waits and '?' lets
// the driver steer between moves, e.g. to cross the lane on stage 13.
const routes = [
  ['NWSE:N1 NESW:W3 NESW:W1', 'NESW:N1 NESW NESW:N2'], // 1
  ['ESWN:E1 ESWN:E1 NWSE', 'NWSE NWSE:N1 NWSE:W1'], // 2
  ['NWSE NESW:E3 NESW', 'WSEN NESW ESWN'], // 3
  ['WSEN:S1 WSEN:N1 NESW:E1', 'ESWN:E2 NESW ESWN:S1'], // 4
  ['NESW:N1 NESW:E1 NSEW:S6E3S5', 'WSEN:N1 NESW:W2 NWSE:E1'], // 5
  ['WSEN:W1 NWSE:N4 NESW:E5', 'WSEN:W1 NWSE:N2 NESW:N1'], // 6
  ['NESW:N1 NWSE:W1 NESW:S6', 'NESW:N1 NESW:N1 ESWN'], // 7
  ['NESW:N2 ESWN:N6 NESW:E1', 'ESWN NESW:N1 WSEN:W1'], // 8
  ['WSEN:N1 NESW:N5 NESW:E2', 'NESW:E1 ESWN:N1 NWSE:N1'], // 9
  ['ESWN:W5N10 NSEW:N4W5 NESW', 'NWSE NWSE NESW'], // 10
  ['ESWN:N1 WSEN:N1W3S6 EWNS:E4S4', 'NESW:N1 NWSE:E2 NWSE:N1'], // 11
  ['ESWN:E1 ESWN:E3 ESWN:S4E4W3', 'ESWN:S1 NWSE:N2 ESWN'], // 12
  ['NESW:E8 NESW:E5 NESW:?10w2?39N1', 'NWSE NESW:E1 ESWN:N1'], // 13
  ['NESW:N1 NESW:N4 NWSE:W2', 'ESWN:N2 NWSE:W1 ESWN'], // 14
  ['ESWN:S3W1E4 ESWN NSEW:W6E5', 'NWSE:W1 WSEN NWSE:S1'], // 15
  ['NWSE:E4N7W3 NESW:E4 NESW:E6', 'NESW:N1 NESW:W1 NWSE:N1'], // 16
  ['SENW:N4E4 ESWN:S2 WENS:W7S5', 'NWSE:E1 NWSE:W1 WSEN:E2'], // 17
  ['WSEN NESW:N2 WSEN:S5', 'NESW:N1 NESW NESW'], // 18
  ['WSEN:N1 ENWS:N6W6E7 WENS:-5N1E4', 'ESWN:N1 NESW:N1 NWSE'], // 19
  ['WSEN:W7 NESW:W8 WSEN:N7S5', 'NESW:W1 NESW:E1 ESWN:N4'], // 20
]

function waveInput(route) {
  const [order, moves = ''] = route.split(':')
  assert.equal([...order].sort().join(''), 'ENSW', route)
  assert.match(moves, /^(?:[NESWnesw?-][1-9]\d*)*$/, route)
  const steer = driver([...order].map((d) => 'NESW'.indexOf(d)))
  const script = []
  for (const [, key, units] of moves.matchAll(/(.)(\d+)/g)) {
    const dir = 'NESW'.indexOf(key.toUpperCase())
    const input = key === '?' ? null : { dir: dir < 0 ? null : dir, fire: 'nesw'.includes(key) }
    script.push(...Array(Number(units) * 20).fill(input))
  }
  return (game, number, tick) => script[tick] ?? steer(game, number)
}

for (const count of [1, 2]) {
  test(`B05 · ${count}P can win all 20 stages using movement and fire alone`, () => {
    assert.equal(levels.length, 20)
    let lives = Array(count).fill(3)
    let score = 0
    for (const [stage, level] of levels.entries()) {
      const game = createGame(stage, lives, score)
      const inputs = routes[stage][count - 1].split(' ').map(waveInput)
      const enemies = level.waves.flat()
      assert.deepEqual(game.players.map((p) => p.lives), lives)
      assert.equal(game.score, score)
      assert.equal(inputs.length, level.waves.length)
      assert.equal(game.remaining, enemies.length)
      let start = 0
      while (game.tick < 60 * 180 && game.status === 'playing') {
        const wave = game.wave
        step(
          game,
          game.players.map((_, index) => inputs[wave](game, index + 1, game.tick - start)),
        )
        if (game.wave !== wave) start = game.tick
        const active = game.tanks.filter((t) => !t.player).length + game.warnings.length
        assert.ok(active <= level.limit)
      }
      assert.equal(game.status, 'clear', `${level.name}: ${game.remaining} enemies left`)
      assert.equal(game.remaining, 0)
      assert.equal(game.score - score, enemies.reduce((sum, enemy) => sum + STATS[enemy.kind].score, 0))
      score = game.score
      lives = game.players.map((p) => Math.min(3, p.lives + 1))
    }
    assert.equal(score, 70_000)
  })
}
