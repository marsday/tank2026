import type { Buff, Kind, Level, Spawn } from './types.ts'

// Speeds are in cells per second, intervals are in 60 Hz ticks.
export const STATS = {
  patrol: { hp: 1, speed: 1.5, interval: 96, score: 100 },
  scout: { hp: 1, speed: 2.4, interval: 72, score: 150 },
  heavy: { hp: 3, speed: 1.0, interval: 84, score: 300 },
}

function vehicle(kind: Kind) {
  return (gate: Spawn['gate'], drop?: Buff): Spawn => (drop ? { gate, kind, drop } : { gate, kind })
}
const patrol = vehicle('patrol')
const scout = vehicle('scout')
const heavy = vehicle('heavy')

export const levels: Level[] = [
  {
    name: '干船坞',
    limit: 3,
    interval: 120,
    map: [
      '.A.....B.....C.',
      '...++.....++...',
      '.##..+...+..##.',
      '....~.....~....',
      '.++.~.#+#.~.++.',
      '....~.....~....',
      '.##..+...+..##.',
      '...............',
      '..++..+++..++..',
      '....R1+H+2R....',
      '.......#.......',
    ],
    waves: [
      [patrol('A'), patrol('C'), patrol('B', 'shield')],
      [patrol('B'), scout('A'), patrol('C', 'boost'), patrol('B')],
      [scout('C'), patrol('A'), patrol('B', 'shield'), scout('A'), patrol('C')],
    ],
  },
  {
    name: '引水渠',
    limit: 4,
    interval: 108,
    map: [
      '..A........B...',
      '.....#+........',
      '.~~~....~~~.++.',
      '.....gg.....#..',
      '.##..~~.~~....C',
      '...+.......++..',
      '...+.##..gg....',
      '.~~~.....~~~.#.',
      '.....+++.......',
      '...R1+H+2R.++..',
      '......#........',
    ],
    waves: [
      [patrol('B'), patrol('A'), scout('C', 'boost'), scout('A')],
      [patrol('C'), heavy('B', 'shield'), patrol('A'), scout('B'), patrol('C')],
      [heavy('A'), scout('C'), patrol('B', 'boost'), scout('C'), patrol('A'), heavy('B')],
    ],
  },
  {
    name: '外港哨站',
    limit: 4,
    interval: 90,
    map: [
      '....A.....B....',
      '.##...gg....++.',
      '....+.##.++....',
      'C.~...++....~..',
      '..~.#....##.~..',
      '..~...gg....~..',
      '.+..++...++..+.',
      '....#..+++..#..',
      '.....R1+H+2R...',
      '..gg....#..gg..',
      '...............',
    ],
    waves: [
      [scout('C'), patrol('B'), patrol('A', 'shield'), scout('B'), patrol('C')],
      [heavy('A'), patrol('B'), scout('C', 'boost'), patrol('A'), scout('C'), heavy('B')],
      [scout('B'), heavy('C'), patrol('A', 'shield'), scout('C'), heavy('B'), scout('A'), patrol('C')],
    ],
  },
]
