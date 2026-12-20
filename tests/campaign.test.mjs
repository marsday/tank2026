import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame, step } from '../src/game.ts'
import { firstTarget, canPlace } from '../src/physics.ts'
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

for (const count of [1, 2]) {
  test(`B05 · ${count}P can win all three stages using movement and fire alone`, () => {
    let lives = Array(count).fill(3)
    let score = 0
    // Break ties towards the western canal on stage 2 and away from the
    // southern detour on stage 3 when there is only one tank to defend the tower.
    const priorities = [
      [0, 1, 2, 3],
      [0, 3, 2, 1],
      [0, 1, 3, 2],
    ]
    for (const stage of [0, 1, 2]) {
      const input = driver(priorities[count === 1 ? stage : 0])
      const game = createGame(stage, lives, score)
      assert.equal(game.remaining, [12, 15, 18][stage])
      for (let i = 0; i < 60 * 120 && game.status === 'playing'; i++) {
        step(
          game,
          game.players.map((_, index) => input(game, index + 1)),
        )
        const active = game.tanks.filter((t) => !t.player).length + game.warnings.length
        assert.ok(active <= game.level.limit)
      }
      assert.equal(game.status, 'clear', `${game.level.name}: ${game.remaining} enemies left`)
      assert.equal(game.remaining, 0)
      assert.equal(game.score - score, [1350, 2350, 2950][stage])
      score = game.score
      lives = game.players.map((p) => Math.min(3, p.lives + 1))
    }
    assert.equal(score, 6650)
  })
}
