import * as T from 'three'
import { Parts, PI, rubber, steel, white, yellow } from './models.ts'
import { container, randomStream } from './harbor.ts'
import { DX, DZ, type Game } from './types.ts'

function masonry() {
  const p = new Parts().box(0x903f30, 0, 0.314, 0, 0.491, 0.605, 0.49, 0.01)
  for (const s of [-1, 1]) {
    p.box(s > 0 ? 0xe47c46 : 0xd6613a, 0, 0.596, 0.123 * s, 0.469, 0.116, 0.229, 0.018)
    for (let i = 0; i < 3; i++)
      p.box(i === 1 ? 0xbb4722 : 0xc35833, 0, 0.094 + i * 0.183, s * 0.241, 0.47, 0.163, 0.019)
  }
  return p.mesh()
}

function steelBlock() {
  const p = new Parts(),
    x = 0,
    z = 0
  p.box(0x304052, x, 0.321, z, 0.989, 0.64, 0.989, 0.052)
  p.box(0x738698, x, 0.62, z, 0.957, 0.141, 0.957, 0.055)
  p.box(0x415266, x, 0.683, z, 0.72, 0.027, 0.72, 0.025)
  for (const s of [-1, 1]) {
    p.box(0x8798a9, x, 0.712, z, 0.843, 0.054, 0.112, 0.013, [0, (PI / 4) * s, 0])
    for (const v of [-1, 1]) p.cylinder(0x2e4058, x + v * 0.356, 0.692, z + s * 0.356, 0.045, 0.034)
  }
  return p.mesh()
}

function beacon() {
  const p = new Parts().box(rubber, 0, 0.092, 0, 0.97, 0.183, 0.97, 0.06)
  p.box(yellow, 0, 0.176, 0, 0.89, 0.12, 0.89, 0.05)
  p.cylinder(steel, 0, 0.29, 0, 0.44, 0.13)
  for (let i = 0; i < 3; i++)
    p.cylinder(
      i % 2 ? 0xe0452a : white,
      0,
      0.42 + i * 0.154,
      0,
      0.33 - i * 0.041,
      0.154,
      'y',
      0.289 - i * 0.041,
    )
  p.cylinder(rubber, 0, 0.87, 0, 0.32, 0.094)
  p.cylinder(0xffec68, 0, 0.996, 0, 0.225, 0.183)
  p.cylinder(0xf14622, 0, 1.175, 0, 0.341, 0.198, 'y', 0.062)
  p.cylinder(white, 0, 1.294, 0, 0.065, 0.064)
  return p.mesh()
}

export function arena(game: Game) {
  const base = new T.Group(),
    p = new Parts(),
    sea = new Parts()
  const rand = randomStream(90 + game.stage)
  const palettes = [
    [0xa6b2b6, 0x9faeb3, 0x9dabb0],
    [0x86aaa9, 0x95b8b5, 0x90b1af],
    [0xbbae9d, 0xb6ad9e, 0xb5a997],
    [0x98b2c5, 0x91aabd, 0x9bb5c8],
    [0xb6b69c, 0xb1b196, 0xbdbda3],
    [0xa5a2af, 0x9d9cab, 0xaba8b5],
    [0x92b4a0, 0x8aab99, 0x98b9a6],
  ]
  const stones = palettes[game.stage % palettes.length]
  const brick = masonry(),
    steelPlate = steelBlock()
  const walls: { x: number; z: number; half: number; mesh: T.Mesh; normal: T.Material; faded: T.Material }[] =
    []
  const fadedBrick = brick.material.clone(),
    fadedSteel = steelPlate.material.clone()
  for (const mat of [fadedBrick, fadedSteel]) {
    mat.transparent = true
    mat.opacity = 0.42
    mat.depthWrite = false
  }
  const bricks: { x: number; z: number; bit: number; mesh: T.Mesh }[] = []
  const tower = beacon()
  tower.position.set(game.tower.x, 0, game.tower.z)
  base.add(tower)
  // Individual cells leave real cutouts to the water, including the concrete quay walls.
  for (const [z, row] of game.level.map.entries())
    for (const [x, ch] of [...row].entries()) {
      const cx = x + 0.5,
        cz = z + 0.5
      if (ch === '~') continue
      p.box(0x627684, cx, -0.21, cz, 1, 0.34, 1)
      p.box(stones[Math.floor(rand() * 3)], cx, -0.062, cz, 0.991, 0.122, 0.991, 0.018)
      if (ch === '#') {
        const mesh = steelPlate.clone()
        mesh.position.set(cx, 0, cz)
        base.add(mesh)
        walls.push({ x: cx, z: cz, half: 0.5, mesh, normal: mesh.material, faded: fadedSteel })
      }
      if (ch === '+')
        for (let i = 0; i < 4; i++) {
          const mesh = brick.clone()
          mesh.position.set(x + 0.25 + (i % 2) * 0.5, 0, z + 0.25 + Math.floor(i / 2) * 0.5)
          base.add(mesh)
          bricks.push({ mesh, x, z, bit: 1 << i })
          walls.push({
            x: mesh.position.x,
            z: mesh.position.z,
            half: 0.25,
            mesh,
            normal: mesh.material,
            faded: fadedBrick,
          })
        }
      if (ch === 'g')
        for (let i = 0; i < 50; i++) {
          const a = rand(),
            b = rand(),
            h = rand() * 0.261 + 0.074
          p.beam(
            i % 2 === 0 ? 0x467950 : 0x78a74f,
            [x + a, 0, z + b],
            [x + a + 0.073, h, z + b - 0.026],
            0.107,
            0.106,
          )
        }
      if ('ABC'.includes(ch)) {
        p.box(0x6a707b, cx, 0.005, cz, 0.82, 0.023, 0.82)
        for (const s of [-1, 1])
          for (const off of [0, 0.25]) {
            const dir = x === 0 ? 1 : x === 14 ? -1 : 0
            const v = dir ? 0 : 1
            const a = off - 0.161,
              b = off + 0.002
            p.beam(
              0xff7948,
              [cx + dir * a + s * 0.221 * v, 0.035, cz + v * a + dir * 0.221 * s],
              [cx + dir * b, 0.035, cz + v * b],
              0.073,
              0.056,
            )
          }
      }
      if ('12'.includes(ch)) {
        for (const side of [-1, 1]) p.box(white, cx + side * 0.31, 0.005, cz, 0.042, 0.013, 0.59)
      }
      for (let d = 0; d < 4; d++)
        if (game.level.map[z + DZ[d]]?.[x + DX[d]] === '~') {
          p.box(
            0x49586a,
            cx + DX[d] * 0.456,
            0.019,
            cz + DZ[d] * 0.456,
            DX[d] ? 0.091 : 1,
            0.04,
            DZ[d] ? 0.091 : 1,
          )
          for (const sign of [-1, 1])
            p.box(
              yellow,
              cx + DX[d] * 0.456 + DZ[d] * 0.226 * sign,
              0.041,
              cz + DZ[d] * 0.456 + DX[d] * 0.226 * sign,
              DX[d] ? 0.091 : 0.212,
              0.01,
              DZ[d] ? 0.091 : 0.212,
            )
        }
      if (ch === '.' && rand() < 0.25)
        for (let n = 0; n < 4; n++)
          p.box(
            0x87969c,
            x + 0.14 + rand() * 0.72,
            0.001,
            z + 0.11 + rand() * 0.78,
            0.03 + rand() * 0.071,
            0.005,
            0.025,
          )
    }
  p.box(0x0b88af, 7.5, -0.4, 5.5, 130, 0.13, 45)
  for (let i = 0; i < 1850; i++) {
    const x = rand() * 41 - 13,
      z = rand() * 17 - 3
    sea.box(
      [0x14a2b6, 0x1e95b7, 0x5bcbcf][i % 3],
      x,
      -0.321,
      z,
      rand() * 0.487,
      0.012,
      0.017 + rand() * 0.028,
    )
  }
  const waves = sea.mesh(false)
  base.add(waves)
  for (const s of [-1, 1]) {
    for (const vertical of [false, true]) {
      const len = vertical ? 11 : 15
      for (let i = 0; i < len; i++) {
        const x = vertical ? 7.5 + s * 7.63 : i + 0.5,
          z = vertical ? i + 0.5 : 5.5 + s * 5.63
        p.box(steel, x, -0.15, z, vertical ? 0.26 : 0.997, 0.477, vertical ? 0.997 : 0.26)
        p.box(
          i % 3 === 0 ? yellow : 0x8495a1,
          x,
          0.093,
          z,
          vertical ? 0.12 : 0.704,
          0.03,
          vertical ? 0.704 : 0.12,
        )
      }
    }
    // The auxiliary piers stay outside the perimeter, across a strip of open sea.
    const pier = 7.5 + s * 13.5
    p.box(0x3b586c, pier, -0.161, 5.5, 6.5, 0.4, 21)
    for (let j = -1; j < 7; j++) {
      p.box(0x536879, pier, 0.018, j * 2, 6.43, 0.12, 1.966)
      p.box(rubber, pier - s * 3.246, 0, j * 2, 0.326, 0.46, 0.79, 0.06)
      p.box(0xd19223, pier - s * 3.075, 0.086, j * 2, 0.079, 0.02, 1.36)
      const color = [0x395b82, 0xa3462c, 0x227479, 0x395875][(j + 1 + game.stage + (s + 1)) % 4]
      const cargo = container(color)
      cargo.position.set(pier - s * 1.127, 0.08, j * 2 + 0.35)
      cargo.scale.setScalar(1.5)
      base.add(cargo)
    }
    for (let i = 0; i < 4; i++) {
      const x = 7.5 + s * 9.147,
        z = i * 3.97 + 0.4
      p.cylinder(0x1c5975, x, -0.271, z, 0.371, 0.18)
      p.cylinder(0xd3301b, x, 0.017, z, 0.261, 0.468, 'y', 0.124)
      p.cylinder(white, x, 0.126, z, 0.178, 0.09)
    }
  }
  base.add(p.mesh())
  function dispose() {
    const materials = new Set<T.Material>([brick.material, steelPlate.material, fadedBrick, fadedSteel])
    const geometries = new Set<T.BufferGeometry>()
    base.traverse((obj) => {
      if (obj instanceof T.Mesh) {
        geometries.add(obj.geometry)
        materials.add(obj.material)
      }
    })
    for (const mat of materials) mat.dispose()
    for (const geo of geometries) geo.dispose()
  }
  return { base, bricks, tower, walls, waves, dispose }
}
