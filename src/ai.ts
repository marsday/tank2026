import { STATS } from './levels.ts'
import { canPlace, rayTargets, type Target } from './physics.ts'
import { DX, DZ, type Dir, type Game, type Input, type Point, type Tank } from './types.ts'

const DIRECTIONS = [0, 1, 2, 3] as const
const AIM_TICKS = 21
const RETRY_TICKS = 45
const EPS = 1e-7
const IDLE: Input = { dir: null, fire: false }

// A route only commits to the next cell, or a shot from the current position.
type Action = { dir: Dir; to?: Point; thenAim?: Dir; breach?: Point }
type Brain = {
  action?: Action
  goal?: Point
  focus?: string
  previousDistance?: number
  blocked: number
  retry: number
}
const brains = new WeakMap<Tank, Brain>()

function preferredTarget(game: Game, tank: Tank): Point {
  let goal = game.tower
  let best = Infinity
  if (tank.kind === 'scout') {
    for (const other of game.tanks) {
      if (!other.player) continue
      const distance = Math.abs(tank.x - other.x) + Math.abs(tank.z - other.z)
      if (distance < best) {
        goal = other
        best = distance
      }
    }
  }
  return goal
}

function isGoal(hit: Target, game: Game, goal: Point | undefined) {
  return hit.type === 'tower' ? goal === game.tower : hit.type === 'tank' && hit.tank === goal
}

function overlaps(a: Point, b: Point) {
  return Math.abs(a.x - b.x) < 0.8 - EPS && Math.abs(a.z - b.z) < 0.8 - EPS
}

function heading(from: Point, to: Point): Dir {
  const dx = to.x - from.x,
    dz = to.z - from.z
  return Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 1 : 3) : dz > 0 ? 2 : 0
}

// Check a hypothetical firing lane with the same geometry as real shells. Water
// is transparent here. A lane through masonry costs one firing cycle per piece.
function firingLane(game: Game, tank: Tank, from: Point, goal: Point, interval: number) {
  const dir = heading(from, goal)
  const sideways = DX[dir] ? goal.z - from.z : goal.x - from.x
  if (Math.abs(sideways) > 0.5 + EPS) return

  // A player parked exactly on a grid line falls between two centre shots.
  // Edge across within the lane to put the shell inside their silhouette.
  const offset = Math.abs(sideways) > 0.45 + 1e-9 ? Math.sign(sideways) * 0.08 : 0
  const x = from.x + (DX[dir] ? 0 : offset)
  const z = from.z + (DX[dir] ? offset : 0)
  const origin = { x, z, id: tank.id }
  if (offset && game.tanks.some((t) => t !== tank && overlaps(t, origin))) return
  let delay = 0
  for (const hit of rayTargets(game, origin, dir)) {
    if (hit.type === 'steel' || (hit.type === 'tank' && !hit.tank.player)) return
    if (hit.type === 'brick') {
      // Reaching this hypothetical cell already paid to clear its bricks.
      if (hit.x !== Math.floor(x) || hit.z !== Math.floor(z)) {
        delay += Math.max(interval, (hit.distance - 0.4) * 10)
      }
    } else if (isGoal(hit, game, goal)) {
      const action = offset ? { dir: heading(from, origin), to: { x, z }, thenAim: dir } : { dir }
      return { action, delay }
    }
  }
}

// Dijkstra over cell centres. The terminal cost of a firing lane lets a tank
// compare a short detour with drilling through a wall from across a canal.
function plan(game: Game, tank: Tank, goal: Point): Action | undefined {
  if (tank.kind === 'player') return
  const { interval, speed } = STATS[tank.kind]
  const { map } = game.level
  const width = map[0].length
  const origin = { x: Math.floor(tank.x) + 0.5, z: Math.floor(tank.z) + 0.5 }
  if (Math.abs(origin.x - tank.x) > EPS || Math.abs(origin.z - tank.z) > EPS) {
    // Recover after being forced to stop midway, even if another tank now
    // occupies the nearer endpoint of the lane.
    const axis = Math.abs(origin.x - tank.x) > EPS ? 'x' : 'z'
    const to = { x: tank.x, z: tank.z, [axis]: origin[axis] }
    if (!canPlace(game, to.x, to.z, tank.id)) to[axis] += Math.sign(tank[axis] - origin[axis])
    if (canPlace(game, to.x, to.z, tank.id)) return { dir: heading(tank, to), to }
    return
  }

  const occupied: Point[] = []
  for (const other of game.tanks) {
    if (other === tank) continue
    occupied.push(other)
    const reserved = brains.get(other)?.action?.to
    if (reserved) occupied.push(reserved)
  }
  const times = new Float64Array(map.length * width).fill(Infinity)
  const index = (p: Point) => Math.floor(p.z) * width + Math.floor(p.x)
  times[index(origin)] = 0
  const queue: (Point & { time: number; first?: Action })[] = [{ ...origin, time: 0 }]
  let best: Action | undefined
  let bestTime = Infinity
  while (queue.length) {
    let min = 0
    for (let i = 1; i < queue.length; i++) if (queue[i].time < queue[min].time) min = i
    const current = queue.splice(min, 1)[0]
    if (current.time >= bestTime) break
    if (current.time > times[index(current)]) continue
    const lane = firingLane(game, tank, current, goal, interval)
    if (lane && current.time + lane.delay < bestTime) {
      best = current.first ?? lane.action
      bestTime = current.time + lane.delay
    }
    for (const dir of DIRECTIONS) {
      const to = { x: current.x + DX[dir], z: current.z + DZ[dir] }
      const x = Math.floor(to.x),
        z = Math.floor(to.z)
      const tile = map[z]?.[x]
      if (!tile || tile === '#' || tile === '~' || tile === 'H') continue
      if (occupied.some((t) => overlaps(to, t))) continue
      const bricks = game.bricks[z][x]
      let time = current.time + 60 / speed
      for (let mask = bricks; mask; mask &= mask - 1) time += interval
      if (time >= times[index(to)] || time >= bestTime) continue
      times[index(to)] = time
      const first = current.first ?? (bricks ? { dir, breach: { x, z } } : { dir, to })
      queue.push({ ...to, time, first })
    }
  }
  return best
}

function aim(tank: Tank, brain: Brain, focus: string): Input {
  if (brain.focus !== focus) tank.aim = 0
  brain.focus = focus
  tank.aim = Math.min(AIM_TICKS, tank.aim + 1)
  // The simulation enforces cooldown and in-flight limits and resets aim on fire.
  return { dir: null, fire: tank.aim === AIM_TICKS }
}

export function enemyInput(game: Game, tank: Tank): Input {
  let brain = brains.get(tank)
  if (!brain) {
    brain = { blocked: 0, retry: 0 }
    brains.set(tank, brain)
  }
  const { action, goal } = brain
  const arrived = action?.to && Math.abs(action.to.x - tank.x) + Math.abs(action.to.z - tank.z) < EPS
  const lostGoal = goal && goal !== game.tower && !game.tanks.some((t) => t === goal)
  if (arrived || lostGoal || brain.blocked >= RETRY_TICKS) {
    brain.action = arrived && action?.thenAim !== undefined ? { dir: action.thenAim } : undefined
    brain.previousDistance = undefined
    brain.blocked = 0
    brain.retry = 0
  }

  if (!brain.action && game.tick >= brain.retry) {
    brain.goal = preferredTarget(game, tank)
    brain.action = plan(game, tank, brain.goal)
    if (!brain.action) brain.retry = game.tick + RETRY_TICKS
  }
  const next = brain.action
  const dir = next?.dir ?? tank.dir
  const hits = rayTargets(game, tank, dir)
  const front = hits[0]
  if (front?.type === 'tower' || (front?.type === 'tank' && front.tank.player)) {
    tank.dir = dir
    return aim(tank, brain, front.type === 'tank' ? `player:${front.tank.id}` : 'tower')
  }
  // Once a movement obstacle is gone, turn or drive through the gap instead
  // of continuing to shoot unrelated scenery farther down that lane.
  if (next && !next.to && front?.type === 'brick') {
    const needed = next.breach
      ? next.breach.x === front.x && next.breach.z === front.z
      : hits.some((hit) => isGoal(hit, game, brain.goal))
    if (needed) {
      tank.dir = dir
      return aim(tank, brain, `brick:${front.x},${front.z},${front.bit}`)
    }
  }

  tank.aim = 0
  brain.focus = undefined
  if (!next?.to) {
    brain.action = undefined
    return IDLE
  }
  const distance = Math.abs(next.to.x - tank.x) + Math.abs(next.to.z - tank.z)
  brain.blocked = brain.previousDistance === distance ? brain.blocked + 1 : 0
  brain.previousDistance = distance
  return { dir, fire: false, maxDistance: distance }
}
