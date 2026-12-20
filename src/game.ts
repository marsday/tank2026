import { enemyInput } from './ai.ts'
import { levels, STATS } from './levels.ts'
import { advanceShells, canPlace, firstTarget, moveTank } from './physics.ts'
import {
  DX,
  DZ,
  type Dir,
  type Game,
  type Input,
  type Point,
  type Shell,
  type Spawn,
  type Tank,
} from './types.ts'

export interface State extends Game {
  nextId: number
  nextSpawn: number
  spawnCooldown: number
  gates: Record<Spawn['gate'], Point>
  starts: Point[]
  reserves: Point[]
  diedAt: number[]
  lastShot: number[]
}

const GATES = ['A', 'B', 'C'] as const
const IDLE: Input = { dir: null, fire: false }

export function createGame(stage = 0, lives = [3], score = 0): State {
  const level = levels[stage]
  const markers: Record<string, Point> = {}
  const reserves: Point[] = []
  const bricks = level.map.map((row, z) =>
    Array.from(row, (cell, x) => {
      const point = { x: x + 0.5, z: z + 0.5 }
      if (cell === 'R') reserves.push(point)
      else if ('12ABCH'.includes(cell)) markers[cell] = point
      return cell === '+' ? 15 : 0
    }),
  )
  const game: State = {
    stage,
    level,
    tick: 0,
    wave: 0,
    score,
    kills: { patrol: 0, scout: 0, heavy: 0 },
    intermission: 0,
    nextSpawn: 0,
    spawnCooldown: 0,
    remaining: level.waves.flat().length,
    status: 'playing',
    tower: markers.H,
    bricks,
    nextId: 3,
    tanks: [],
    shells: [],
    pickups: [],
    warnings: [],
    events: [],
    gates: { A: markers.A, B: markers.B, C: markers.C },
    players: lives.map((n) => ({ lives: n, respawn: 0 })),
    diedAt: [],
    lastShot: [],
    starts: [markers[1], markers[2]],
    reserves: reserves.sort((a, b) => a.x - b.x),
  }
  game.players.forEach((p, index) => {
    if (p.lives > 0) spawnPlayer(game, index, game.starts[index])
  })
  scheduleSpawn(game)
  return game
}

function spawnPlayer(game: State, index: number, point: Point) {
  game.tanks.push({
    ...point,
    id: index + 1,
    player: index === 0 ? 1 : 2,
    kind: 'player',
    hp: 1,
    dir: 0,
    shield: 120,
    boost: 0,
    cooldown: 0,
    aim: 0,
    moving: false,
  })
  game.events.push({ type: 'spawn', ...point })
}

function respawnPoint(game: State, index: number, elapsed: number): Point | undefined {
  function safe(pos: Point) {
    return (
      canPlace(game, pos.x, pos.z) &&
      !game.warnings.some((w) => Math.abs(w.x - pos.x) < 0.8 && Math.abs(w.z - pos.z) < 0.8) &&
      !game.shells.some((s) => Math.abs(s.x - pos.x) <= 0.5 && Math.abs(s.z - pos.z) <= 0.5)
    )
  }
  const start = game.starts[index]
  const designated = [start, ...game.reserves, game.starts[1 - index]].find(safe)
  if (designated || elapsed < 240) return designated
  // Four-way distance. Row-major traversal preserves the tie break.
  let nearest: Point | undefined
  let best = Infinity
  for (let z = 0.5; z < game.level.map.length; z++) {
    for (let x = 0.5; x < game.level.map[0].length; x++) {
      const distance = Math.abs(x - start.x) + Math.abs(z - start.z)
      if (distance < best && safe({ x, z })) {
        nearest = { x, z }
        best = distance
      }
    }
  }
  return nearest
}

function respawnPlayers(game: State) {
  game.players.forEach((player, i) => {
    if (player.lives <= 0 || game.tanks.some((t) => t.player === i + 1)) return
    const elapsed = game.tick - game.diedAt[i]
    player.respawn = Math.max(0, 120 - elapsed)
    if (player.respawn > 0 || elapsed % 15 !== 0) return
    const point = respawnPoint(game, i, elapsed)
    if (point) spawnPlayer(game, i, point)
  })
}

function warn(game: State, spawn: Spawn) {
  const point = game.gates[spawn.gate]
  game.warnings.push({ ...point, spawn, ticks: 60 })
  game.events.push({ type: 'warning', ...point })
}

function availableGate(game: State, first: Spawn['gate'], requireEmpty: boolean) {
  const start = GATES.indexOf(first)
  for (let i = 0; i < GATES.length; i++) {
    const gate = GATES[(start + i) % GATES.length]
    if (game.warnings.some((w) => w.spawn.gate === gate)) continue
    const pos = game.gates[gate]
    if (!requireEmpty || canPlace(game, pos.x, pos.z)) return gate
  }
}

function scheduleSpawn(game: State) {
  const spawn = game.level.waves[game.wave][game.nextSpawn]
  if (game.spawnCooldown > 0 || !spawn || game.intermission > 0) return
  if (game.warnings.length + game.tanks.filter((t) => !t.player).length >= game.level.limit) return
  const gate = availableGate(game, spawn.gate, false)
  if (!gate) return
  warn(game, { ...spawn, gate })
  game.nextSpawn++
  game.spawnCooldown = game.level.interval
}

function updateWave(game: State) {
  if (game.intermission && --game.intermission === 0) {
    game.wave++
    game.nextSpawn = 0
    game.spawnCooldown = 0
  }
  if (game.spawnCooldown > 0) game.spawnCooldown--
  for (const warning of [...game.warnings]) {
    if (--warning.ticks > 0) continue
    const { spawn, x, z } = warning
    if (!canPlace(game, x, z)) {
      const gate = availableGate(game, spawn.gate, true)
      if (!gate) {
        warning.ticks = 15
        continue
      }
      warn(game, { ...spawn, gate })
    } else {
      game.tanks.push({
        x,
        z,
        id: game.nextId++,
        player: 0,
        kind: spawn.kind,
        drop: spawn.drop,
        hp: STATS[spawn.kind].hp,
        dir: 2,
        shield: 0,
        boost: 0,
        cooldown: 0,
        aim: 0,
        moving: false,
      })
      game.events.push({ type: 'spawn', x, z })
    }
    game.warnings.splice(game.warnings.indexOf(warning), 1)
  }
  scheduleSpawn(game)
}

function collect(game: State) {
  const players = game.tanks.filter((t) => t.player).sort((a, b) => a.player - b.player)
  game.pickups = game.pickups.filter((item) => {
    if (--item.ticks <= 0) return false
    const tank = players.find(
      (t) => Math.abs(t.x - item.x) <= 0.65 + 1e-9 && Math.abs(t.z - item.z) <= 0.65 + 1e-9,
    )
    if (!tank) return true
    if (item.kind === 'shield') tank.shield = Math.max(tank.shield, 300)
    else {
      if (!tank.boost) tank.cooldown = Math.max(0, tank.cooldown - 9)
      tank.boost = 480
    }
    game.events.push({ type: 'pickup', x: item.x, z: item.z })
    return false
  })
}

function shoot(game: State, tank: Tank, fired: Set<Shell>) {
  if (tank.cooldown > 0) return
  // Another enemy may have crossed this lane after the AI decided to fire.
  if (!tank.player) {
    const front = firstTarget(game, tank, tank.dir)
    if (!front || front === 'steel' || (typeof front === 'object' && !front.player)) {
      tank.aim = 0
      return
    }
  }
  const count = game.shells.filter((s) => s.owner === tank.id).length
  if (count >= (tank.boost ? 2 : 1)) return
  const { x, z, dir } = tank
  const shell = { x, z, dir, owner: tank.id, friendly: !!tank.player }
  fired.add(shell)
  game.shells.push(shell)
  if (tank.player) game.lastShot[tank.player - 1] = game.tick
  tank.cooldown = tank.kind === 'player' ? (tank.boost ? 15 : 24) : STATS[tank.kind].interval
  tank.aim = 0
  game.events.push({
    type: tank.player ? 'fire' : 'enemyFire',
    x: x + 0.4 * DX[dir],
    z: z + 0.4 * DZ[dir],
    dir,
    tankId: tank.id,
  })
}

function damage(game: State, tank: Tank, contact: Point, dir: Dir) {
  const { x, z, id: tankId } = tank
  if (--tank.hp > 0) {
    game.events.push({ type: 'hit', ...contact, dir, tankId })
  } else if (tank.kind === 'player') {
    const i = tank.player - 1
    const player = game.players[i]
    player.lives--
    player.respawn = player.lives > 0 ? 120 : 0
    game.diedAt[i] = game.tick
    game.events.push({ type: 'death', x, z, dir, tankId })
  } else {
    game.remaining--
    game.kills[tank.kind]++
    game.score += STATS[tank.kind].score
    if (tank.drop) game.pickups.push({ x, z, kind: tank.drop, ticks: 600 })
    game.events.push({ type: 'kill', x, z, dir, tankId })
  }
}

export function step(game: State, inputs: Input[]): void {
  if (game.status !== 'playing') return
  game.tick++
  game.events.length = 0
  for (const tank of game.tanks) {
    if (tank.cooldown > 0) tank.cooldown--
    if (tank.shield > 0) tank.shield--
    if (tank.boost > 0 && --tank.boost === 0) {
      const last = game.lastShot[tank.player - 1] ?? -Infinity
      tank.cooldown = Math.max(0, last + 24 - game.tick)
    }
  }
  const firstNewId = game.nextId
  updateWave(game)
  respawnPlayers(game)
  const shooters: Tank[] = []
  // Resolve player movement first, including after a respawn, so an enemy can
  // cancel its aim on the very step its target leaves the line of fire.
  const order = [...game.tanks].sort((a, b) => (a.player || 3) - (b.player || 3))
  for (const tank of order) {
    const input = tank.player ? (inputs[tank.player - 1] ?? IDLE) : enemyInput(game, tank)
    tank.moving = false
    if (input.dir !== null) {
      const speed = tank.kind === 'player' ? 3 : STATS[tank.kind].speed
      if (tank.id >= firstNewId && tank.id < game.nextId) tank.dir = input.dir
      else moveTank(game, tank, input.dir, Math.min(speed / 60, input.maxDistance ?? Infinity))
    }
    if (input.fire) shooters.push(tank)
  }
  collect(game)
  const fired = new Set<Shell>()
  for (const tank of shooters) shoot(game, tank, fired)
  const towerHit = advanceShells(game, fired, (tank, contact, dir) => damage(game, tank, contact, dir))
  game.tanks = game.tanks.filter((t) => t.hp > 0)
  if (towerHit) game.status = 'destroyed'
  else if (game.players.every((p) => p.lives === 0)) game.status = 'eliminated'
  else if (game.remaining === 0) game.status = 'clear'
  if (game.status !== 'playing') {
    game.shells = []
  } else if (
    !game.intermission &&
    game.wave + 1 < game.level.waves.length &&
    game.nextSpawn === game.level.waves[game.wave].length &&
    !game.warnings.length &&
    game.tanks.every((t) => t.player)
  ) {
    game.intermission = 180
  }
}
