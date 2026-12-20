import { DX, DZ, type Dir, type Game, type Point, type Shell, type Tank } from './types.ts'

const HALF = 0.4
const RADIUS = 0.05
const EPS = 1e-9

// A single geometry source for tanks, AI sight lines and live fire. Only visit
// tiles near the swept path. Brick bits are in row-major order within a cell.
type Tile = 'brick' | 'steel' | 'tower' | 'water'
function tiles(
  game: Game,
  from: Point,
  to: Point,
  margin: number,
  visit: (type: Tile, x: number, z: number, half: number, bit: number) => void,
) {
  const map = game.level.map
  const west = Math.max(0, Math.floor(Math.min(from.x, to.x) - margin - EPS))
  const north = Math.max(0, Math.floor(Math.min(from.z, to.z) - margin - EPS))
  const east = Math.min(map[0].length - 1, Math.floor(Math.max(from.x, to.x) + margin + EPS))
  const south = Math.min(map.length - 1, Math.floor(Math.max(from.z, to.z) + margin + EPS))
  for (let z = north; z <= south; z++) {
    for (let x = west; x <= east; x++) {
      const cell = map[z][x]
      if (cell === '#' || cell === 'H' || cell === '~') {
        visit(cell === '#' ? 'steel' : cell === 'H' ? 'tower' : 'water', x + 0.5, z + 0.5, 0.5, 0)
      } else if (game.bricks[z][x]) {
        for (let i = 0; i < 4; i++) {
          if (game.bricks[z][x] & (1 << i))
            visit('brick', x + (i % 2) * 0.5 + 0.25, z + (i >> 1) * 0.5 + 0.25, 0.25, 1 << i)
        }
      }
    }
  }
}

export function canPlace(game: Game, x: number, z: number, ignoreId?: number): boolean {
  if (
    x < HALF - EPS ||
    z < HALF - EPS ||
    x > game.level.map[0].length - HALF + EPS ||
    z > game.level.map.length - HALF + EPS
  )
    return false
  const overlaps = (cx: number, cz: number, h: number) =>
    Math.abs(cx - x) < h + HALF - EPS && Math.abs(cz - z) < h + HALF - EPS
  if (game.tanks.some((t) => t.id !== ignoreId && overlaps(t.x, t.z, HALF))) return false
  let clear = true
  tiles(game, { x, z }, { x, z }, HALF, (_, cx, cz, h) => {
    if (overlaps(cx, cz, h)) clear = false
  })
  return clear
}

export function moveTank(game: Game, tank: Tank, dir: Dir, distance: number) {
  const dx = DX[dir],
    dz = DZ[dir]
  if (tank.player && dir % 2 !== tank.dir % 2) {
    const x = dx ? tank.x : Math.floor(tank.x) + 0.5
    const z = dz ? tank.z : Math.floor(tank.z) + 0.5
    if (
      Math.abs(x - tank.x) + Math.abs(z - tank.z) <= 0.1 + EPS &&
      canPlace(game, x, z, tank.id) &&
      canPlace(game, x + dx * 0.5, z + dz * 0.5, tank.id)
    ) {
      tank.x = x
      tank.z = z
    }
  }
  tank.dir = dir
  const map = game.level.map
  const edge = [tank.z, map[0].length - tank.x, map.length - tank.z, tank.x][dir]
  distance = Math.min(distance, edge - HALF)
  function clip(cx: number, cz: number, h: number) {
    const ahead = (cx - tank.x) * dx + (cz - tank.z) * dz
    const lateral = Math.abs(dx ? tank.z - cz : tank.x - cx)
    if (ahead > 0 && lateral < h + HALF - EPS) distance = Math.min(distance, ahead - h - HALF)
  }
  tiles(game, tank, { x: tank.x + dx * distance, z: tank.z + dz * distance }, HALF, (_, x, z, h) =>
    clip(x, z, h),
  )
  for (const other of game.tanks) if (other !== tank) clip(other.x, other.z, HALF)
  tank.moving = distance > EPS
  if (tank.moving) {
    tank.x += dx * distance
    tank.z += dz * distance
  }
}

export type Target =
  | { type: 'tank'; tank: Tank; distance: number }
  | { type: 'brick'; x: number; z: number; bit: number; distance: number }
  | { type: 'steel' | 'tower'; distance: number }

type Origin = Point & { id: number }

// Sweep a disc against each box, including the rounded corners. Keep targets
// behind the first one in case another shell destroys that cover earlier.
export function rayTargets(game: Game, origin: Origin, dir: Dir, range = 16): Target[] {
  const hits: Target[] = []
  const dx = DX[dir],
    dz = DZ[dir]
  function contact(x: number, z: number, half: number) {
    const side = Math.max(0, Math.abs(dx ? z - origin.z : x - origin.x) - half)
    if (side > RADIUS + EPS) return Infinity
    const reach = half + Math.sqrt(Math.max(0, RADIUS ** 2 - side ** 2))
    const ahead = (x - origin.x) * dx + (z - origin.z) * dz
    if (ahead < -reach - EPS) return Infinity
    return Math.max(0, ahead - reach)
  }
  const end = { x: origin.x + dx * range, z: origin.z + dz * range }
  tiles(game, origin, end, RADIUS, (type, x, z, half, bit) => {
    if (type === 'water') return
    const distance = contact(x, z, half)
    if (distance > range + EPS) return
    if (type === 'brick') hits.push({ type, x: Math.floor(x), z: Math.floor(z), bit, distance })
    else hits.push({ type, distance })
  })
  for (const tank of game.tanks) {
    if (tank.id === origin.id) continue
    const distance = contact(tank.x, tank.z, HALF)
    if (distance <= range + EPS) hits.push({ type: 'tank', tank, distance })
  }
  // Stable sort preserves terrain before tanks and the row/column tie break.
  return hits.sort((a, b) => a.distance - b.distance)
}

export function firstTarget(game: Game, origin: Origin, dir: Dir): 'brick' | 'steel' | 'tower' | Tank | null {
  const hit = rayTargets(game, origin, dir)[0]
  return hit?.type === 'tank' ? hit.tank : (hit?.type ?? null)
}

type Flight = { shell: Shell; dx: number; dz: number }
type Collision = { time: number; flight: Flight; target: Target | { type: 'intercept'; other: Shell } }

// Solve |relative position + t * relative displacement| = shell diameter.
function intercept(a: Flight, b: Flight): number {
  const x = a.shell.x - b.shell.x,
    z = a.shell.z - b.shell.z
  const dx = a.dx - b.dx,
    dz = a.dz - b.dz
  const gap = x * x + z * z - (2 * RADIUS) ** 2
  if (gap <= EPS) return 0
  const dot = x * dx + z * dz,
    speed2 = dx * dx + dz * dz
  const discriminant = dot * dot - speed2 * gap
  if (dot >= 0 || discriminant < -EPS) return Infinity
  return (-dot - Math.sqrt(Math.max(0, discriminant))) / speed2
}

function priority(hit: Collision) {
  if (hit.target.type === 'intercept') return 1
  if (hit.target.type === 'tank') return 2
  return 0
}

export function advanceShells(
  game: Game,
  fired: Set<Shell>,
  damage: (tank: Tank, contact: Point, dir: Dir) => void,
): boolean {
  let towerHit = false
  // Muzzle travel precedes the regular step. Previously airborne rounds stay
  // still while shots fired together sweep from the centre to the front edge.
  function sweep(muzzle: boolean) {
    const contacts: Collision[] = []
    const flights: Flight[] = []
    for (const shell of game.shells) {
      const range = muzzle ? (fired.has(shell) ? HALF : 0) : (shell.friendly ? 10 : 6) / 60
      const flight = { shell, dx: DX[shell.dir] * range, dz: DZ[shell.dir] * range }
      if (range > 0) {
        const origin = { x: shell.x, z: shell.z, id: shell.owner }
        for (const target of rayTargets(game, origin, shell.dir, range)) {
          contacts.push({ flight, target, time: target.distance / range })
        }
      }
      for (const previous of flights) {
        if (shell.friendly === previous.shell.friendly) continue
        if (muzzle && !fired.has(shell) && !fired.has(previous.shell)) continue
        const time = intercept(flight, previous)
        if (time <= 1 + EPS)
          contacts.push({ flight, time, target: { type: 'intercept', other: previous.shell } })
      }
      flights.push(flight)
    }
    contacts.sort((a, b) => (Math.abs(a.time - b.time) > EPS ? a.time - b.time : priority(a) - priority(b)))
    const spent = new Set<Shell>()
    for (let i = 0; i < contacts.length; ) {
      const first = contacts[i]
      const batch: Collision[] = []
      const intercepted = new Set<Shell>()
      // Decide all simultaneous contacts against the same pre-impact state.
      while (
        i < contacts.length &&
        Math.abs(contacts[i].time - first.time) <= EPS &&
        priority(contacts[i]) === priority(first)
      ) {
        const hit = contacts[i++]
        const {
          target,
          flight: { shell },
        } = hit
        if (spent.has(shell)) continue
        if (target.type === 'intercept') {
          if (spent.has(target.other)) continue
          intercepted.add(shell)
          intercepted.add(target.other)
        } else {
          if (target.type === 'brick' && !(game.bricks[target.z][target.x] & target.bit)) continue
          if (target.type === 'tank' && target.tank.hp <= 0) continue
          spent.add(shell)
        }
        batch.push(hit)
      }
      for (const shot of intercepted) spent.add(shot)
      for (const {
        target,
        time,
        flight: { shell, dx, dz },
      } of batch) {
        const x = shell.x + dx * time,
          z = shell.z + dz * time
        switch (target.type) {
          case 'brick': {
            const { x: col, z: row, bit } = target
            if (!(game.bricks[row][col] & bit)) break
            game.bricks[row][col] &= ~bit
            game.events.push({
              type: 'brick',
              dir: shell.dir,
              x: col + (bit & 5 ? 0.25 : 0.75),
              z: row + (bit & 3 ? 0.25 : 0.75),
            })
            break
          }
          case 'tower':
            if (!towerHit) game.events.push({ type: 'tower', ...game.tower, dir: shell.dir })
            towerHit = true
            break
          case 'steel':
          case 'intercept':
            game.events.push({ type: target.type, x, z, dir: shell.dir })
            break
          case 'tank': {
            const tank = target.tank
            if (tank.hp <= 0) break
            if (shell.friendly !== Boolean(tank.player) && !tank.shield) damage(tank, { x, z }, shell.dir)
            else game.events.push({ type: 'hit', x, z, dir: shell.dir, tankId: tank.id })
            break
          }
        }
      }
    }
    for (const { shell, dx, dz } of flights) {
      shell.x += dx
      shell.z += dz
    }
    const map = game.level.map
    game.shells = game.shells.filter(
      (s) => !spent.has(s) && s.x >= 0 && s.z >= 0 && s.x < map[0].length && s.z < map.length,
    )
  }
  if (fired.size) sweep(true)
  if (game.shells.length) sweep(false)
  return towerHit
}
