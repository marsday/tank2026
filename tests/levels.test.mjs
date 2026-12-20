import test from 'node:test'
import assert from 'node:assert/strict'
import { createGame } from '../src/game.ts'
import { levels } from '../src/levels.ts'
import { canPlace, firstTarget } from '../src/physics.ts'
import { DX, DZ } from '../src/types.ts'

const directions = [0, 1, 2, 3]

test('All 20 harbors have distinct maps, valid entrances and one supply carrier per wave', () => {
  assert.equal(new Set(levels.map((level) => level.name)).size, 20)
  assert.equal(new Set(levels.map((level) => level.map.join(''))).size, 20)
  let total = 0
  for (const { name, map, waves } of levels) {
    assert.equal(map.length, 11, name)
    for (const row of map) assert.match(row, /^[.#+~g12RABCH]{15}$/, name)
    assert.equal(
      [...map.join('')]
        .filter((cell) => '12RABCH'.includes(cell))
        .sort()
        .join(''),
      '12ABCHRR',
      name,
    )
    assert.equal(waves.length, 3, name)
    for (const wave of waves) {
      assert.equal(wave.filter((spawn) => spawn.drop).length, 1, name)
      assert.deepEqual(new Set(wave.map((spawn) => spawn.gate)), new Set('ABC'), name)
      total += wave.length
    }
  }
  assert.equal(total, 402)
})

// Check full-width tank routes using the same collision geometry as the game.
function accessible(game) {
  const visited = new Set()
  const key = ({ x, z }) => z * game.level.map[0].length + x
  const queue = [game.starts[0]]
  for (const point of queue) {
    if (visited.has(key(point))) continue
    visited.add(key(point))
    for (const dir of directions) {
      const x = point.x + DX[dir]
      const z = point.z + DZ[dir]
      if (canPlace(game, x, z)) queue.push({ x, z })
    }
  }
  return (point) => visited.has(key(point))
}

test('Every spawn connects to the battlefield and no entrance can immediately shoot the tower', () => {
  for (const [stage, { name }] of levels.entries()) {
    const game = createGame(stage)
    game.tanks = []
    const gates = Object.values(game.gates)
    for (const gate of gates) {
      for (const dir of directions) assert.notEqual(firstTarget(game, gate, dir), 'tower', name)
    }
    const spawns = [...gates, ...game.starts, ...game.reserves]
    assert.ok(spawns.every(accessible(game)), `${name} before breaking walls`)
    for (const row of game.bricks) row.fill(0)
    const reachable = accessible(game)
    assert.ok(spawns.every(reachable), `${name} after breaking walls`)
    assert.ok(
      directions.some((dir) => reachable({ x: game.tower.x + DX[dir], z: game.tower.z + DZ[dir] })),
      name,
    )
  }
})
