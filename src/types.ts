export type Dir = 0 | 1 | 2 | 3 // north, east, south, west
export const DX = [0, 1, 0, -1] as const
export const DZ = [-1, 0, 1, 0] as const
export type Kind = 'patrol' | 'scout' | 'heavy'
export type Buff = 'shield' | 'boost'
export type Input = { dir: Dir | null; fire: boolean; maxDistance?: number }
export interface Point {
  x: number
  z: number
}
export interface Tank extends Point {
  id: number
  kind: Kind | 'player'
  player: 0 | 1 | 2 // enemy = 0
  dir: Dir
  hp: number
  drop?: Buff
  shield: number // all timers in ticks remaining (60 Hz)
  boost: number
  cooldown: number
  aim: number // ticks spent aiming
  moving: boolean
}
export interface Player {
  lives: number
  respawn: number
}
export interface Shell extends Point {
  owner: number
  friendly: boolean
  dir: Dir
}
export interface Pickup extends Point {
  kind: Buff
  ticks: number
}
export interface Spawn {
  gate: 'A' | 'B' | 'C'
  kind: Kind
  drop?: Buff
}
export interface Warning extends Point {
  spawn: Spawn
  ticks: number
}
export interface Level {
  name: string
  map: string[]
  waves: Spawn[][]
  limit: number
  interval: number
}
export interface GameEvent extends Point {
  dir?: Dir // shell travel direction, including on the impact tick
  tankId?: number // firing or struck vehicle
  type:
    | 'fire'
    | 'enemyFire'
    | 'brick'
    | 'steel'
    | 'intercept'
    | 'hit'
    | 'kill'
    | 'death'
    | 'pickup'
    | 'warning'
    | 'tower'
    | 'spawn'
}
export interface Game {
  level: Level
  stage: number // zero-based
  tick: number
  wave: number // zero-based
  intermission: number
  remaining: number
  score: number // includes previous stages
  kills: Record<Kind, number>
  status: 'playing' | 'clear' | 'destroyed' | 'eliminated'
  tower: Point
  bricks: number[][] // [z][x] NW=1 NE=2 SW=4 SE=8
  tanks: Tank[] // alive only
  players: Player[] // array index 0 is P1
  shells: Shell[]
  pickups: Pickup[]
  warnings: Warning[]
  events: GameEvent[] // cleared at start of step
}
