import * as T from 'three'
import { Parts, PI, canvasMap, plate, rubber, steel, sun, tankModel, white, yellow } from './models.ts'

export function randomStream(seed: number) {
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

export function container(color: number) {
  const darker = new T.Color(color).multiplyScalar(0.62).getHex()
  const p = new Parts().box(darker, 0, 0.5, 0, 2.3, 1, 1, 0.03)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 15; i++) {
      const x = -1.06 + i * 0.15
      p.box(color, x, 0.5, 0.49 * s, 0.101, 0.856, 0.067, 0.01)
      p.box(color, x, 1, 0, 0.097, 0.045, 0.87)
    }
    for (const y of [0.04, 0.96]) p.box(color, 0, y, s * 0.516, 2.324, 0.074, 0.043)
    for (const z of [-0.243, 0.243]) {
      p.box(color, 1.153 * s, 0.5, z, 0.044, 0.91, 0.451)
      for (const off of [-0.118, 0.118]) p.box(steel, 1.186 * s, 0.5, z + off, 0.039, 0.932, 0.023)
    }
  }
  p.box(white, -0.73, 0.673, 0.534, 0.465, 0.125, 0.006)
  return p.mesh()
}

function crane() {
  const p = new Parts(),
    orange = 0xf45824,
    red = 0xc53721
  for (const s of [-1, 1]) {
    p.box(rubber, s * 2, 0.35, 0, 0.8, 0.7, 3.4)
    for (const z of [-1, 1]) {
      p.beam(red, [s * 2, 0.68, z], [s * 1.25, 5.4, z], 0.43)
      p.beam(orange, [s * 1.85, 0.78, z], [s * 1.25, 5.4, z], 0.21, 0.45)
      p.beam(steel, [s * 1.25, 5.4, z], [0, 9.4, z], 0.14)
      p.beam(rubber, [0, 9.4, z], [s < 0 ? -8.2 : 3.4, 6.4, z], 0.046)
      p.beam(rubber, [0, 9.4, z], [s < 0 ? -5.7 : 2.3, 6.4, z], 0.04)
    }
    p.box(orange, -2.4, 5.64, s, 12.4, 0.38, 0.36)
    p.box(orange, -2.4, 6.4, s, 12.4, 0.129, 0.1)
    for (let i = 0; i < 14; i++) p.beam(red, [-8.4 + i * 0.88, 5.73, s], [-7.63 + i * 0.88, 6.4, s], 0.095)
    p.beam(rubber, [-5.9 + s * 0.65, 5.6, 0], [-5.9 + s * 0.65, 3.52, 0], 0.049)
  }
  p.box(orange, 0, 9.42, 0, 0.43, 0.36, 2.46)
  p.box(steel, 2.52, 6.23, 0, 2.072, 0.87, 2.12)
  p.box(white, -2.2, 5.03, 0, 0.91, 0.91, 1.869)
  p.box(0x234454, -2.21, 5.16, 0, 0.953, 0.37, 1.92)
  p.box(yellow, -5.9, 3.46, 0, 1.761, 0.23, 0.893)
  return p.mesh()
}

function skyline() {
  const tex = canvasMap(2048, 1024, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 560)
    gradient.addColorStop(0, '#1277c2')
    gradient.addColorStop(0.56, '#47c1f0')
    gradient.addColorStop(1, '#d4f1ee')
    c.fillStyle = gradient
    c.fillRect(0, 0, 2048, 1024)
    const rand = randomStream(44)
    for (const [x, y, r] of [
      [310, 184, 107],
      [900, 280, 70],
      [1480, 301, 138],
      [1920, 155, 92],
      [80, 252, 139],
      [1150, 347, 38],
    ]) {
      const lumps = Array.from({ length: 32 }, () => ({
        dx: (rand() - 0.5) * r * 4,
        dy: rand() * 0.5 * r,
        size: 0.3 + rand() * 0.78,
      }))
      for (const [offset, tint] of [
        [0.36, '#c2e4ef'],
        [0.13, '#e5f4f5'],
        [0, '#fffbee'],
      ] as const) {
        c.fillStyle = tint
        for (const { dx, dy, size } of lumps) {
          const radius = (r - Math.abs(dx) * 0.365) * size
          c.beginPath()
          c.ellipse(x + dx, y + dy + offset * r, radius * 1.4, radius, 0, 0, PI * 2)
          c.fill()
        }
      }
    }
    c.fillStyle = '#fff9e2'
    for (let i = 0; i < 38; i++) {
      const x = rand() * 2048,
        y = rand() * 270 + 80
      c.beginPath()
      c.ellipse(x, y, rand() * 53, rand() * 1.55, 0, 0, PI * 2)
      c.fill()
    }
  })
  return tex
}

export class Harbor {
  scene = new T.Scene()
  camera = new T.PerspectiveCamera(33, 1, 0.1, 140)
  tank = tankModel('p1', true)
  private birds = new T.Group()
  private sunLight: T.DirectionalLight
  private wide = true

  constructor() {
    const { scene, tank } = this
    scene.background = skyline()
    scene.fog = new T.FogExp2(0xb8e2ee, 0.019)
    this.sunLight = sun(scene, 7, new T.Vector3(0, 0, 0), new T.Vector3(-4, 9, 5))
    const rim = new T.DirectionalLight(0xffeba0, 2.3)
    rim.position.set(4, 4, -5)
    scene.add(rim)
    tank.base.scale.setScalar(3.2)
    tank.base.rotation.y = 2.44
    const bloom = canvasMap(128, 128, (c) => {
      const g = c.createRadialGradient(64, 64, 2, 64, 64, 64)
      g.addColorStop(0, '#fffedf')
      g.addColorStop(0.22, '#ffef8980')
      g.addColorStop(1, '#ff962400')
      c.fillStyle = g
      c.fillRect(0, 0, 128, 128)
    })
    for (const side of [-1, 1]) {
      const flare = new T.Sprite(
        new T.SpriteMaterial({
          map: bloom,
          transparent: true,
          blending: T.AdditiveBlending,
          depthWrite: false,
        }),
      )
      flare.scale.set(0.425, 0.248, 1)
      flare.position.set(side * 0.36, 0.381, -0.62)
      tank.base.add(flare)
    }
    scene.add(tank.base)
    const rand = randomStream(37)
    const p = new Parts()
    p.box(0x138fbc, 0, -0.98, -21, 150, 0.5, 150)
    for (let i = 0; i < 65; i++) {
      const x = rand() * 98 - 56,
        h = rand() * 6.5 + 0.7
      p.box(i % 3 === 0 ? 0x47728d : 0x58889a, x, h / 2 - 1, -35 - rand() * 20, rand() * 3 + 0.7, h, 3)
      if (i % 5 === 0) p.cylinder(0x47728d, x, h, -46, 0.28, 4)
    }
    for (let i = 0; i < 250; i++) {
      const x = rand() * 53 - 32,
        z = -3.8 - rand() * 28
      p.box(i % 3 === 0 ? 0x94edf4 : 0x22b1c5, x, -0.722, z, rand() * 1.09, 0.02, rand() * 0.1)
    }
    for (const [x, z, s] of [
      [-16, -22, 1.15],
      [10.64, -21, 1.1],
      [16, -24, 1.25],
      [-23, -17, 1.35],
    ]) {
      const obj = crane()
      obj.position.set(x, 0, z)
      obj.scale.setScalar(s)
      obj.rotation.y = x < 0 ? 2.73 : 0.48
      scene.add(obj)
      p.box(0x526572, x, -0.28, z, 10, 1.2, 6)
    }
    // Navigation light on a breakwater.
    const lx = -5.35,
      lz = -21.8
    p.cylinder(0x526678, lx, -0.34, lz, 1.95, 1.17, 'y', 1.46)
    for (let i = 0; i < 5; i++)
      p.cylinder(
        i % 2 ? 0xe8402d : white,
        lx,
        0.97 + 1.2 * i,
        lz,
        0.96 - i * 0.085,
        1.2,
        'y',
        0.875 - i * 0.085,
      )
    p.cylinder(steel, lx, 6.42, lz, 0.94, 0.18)
    p.cylinder(0xffdc76, lx, 6.95, lz, 0.56, 1.04)
    p.cylinder(0xda3d22, lx, 7.76, lz, 0.846, 0.61, 'y', 0.074)
    for (let i = 0; i < 8; i++)
      p.cylinder(
        steel,
        lx + Math.sin((i * PI) / 4) * 0.574,
        6.95,
        lz + Math.cos((i * PI) / 4) * 0.574,
        0.044,
        1.12,
      )
    scene.add(p.mesh(false))
    const dock = new Parts()
    dock.box(0x3d5162, 0, -0.38, 4, 42, 0.66, 15.62)
    for (let i = -6; i <= 6; i++)
      for (let j = -1; j <= 4; j++) {
        dock.box(
          [0x8295a3, 0x8b9ca8, 0x798d9b][Math.floor(rand() * 3)],
          i * 3.3,
          -0.063,
          j * 2.5,
          3.286,
          0.116,
          2.488,
          0.02,
        )
      }
    for (let i = -18; i < 19; i++) {
      dock.box(i % 2 === 0 ? yellow : rubber, i * 0.68, 0.036, -3.35, 0.68, 0.16, 0.35)
      if (i % 4 === 0) {
        dock.cylinder(steel, i * 0.68, 0.26, -3.35, 0.138, 0.42)
        dock.cylinder(yellow, i * 0.68, 0.45, -3.35, 0.169, 0.12)
        dock.cylinder(rubber, i * 0.68, 0.61, -3.35, 0.201, 0.205)
      }
    }
    for (let i = 0; i < 180; i++)
      dock.box(
        i % 4 === 0 ? 0x5d7282 : 0x92a1ac,
        rand() * 15 - 9,
        0,
        rand() * 9 - 3,
        rand() * 0.18,
        0.004,
        rand() * 0.038,
      )
    for (let i = -3; i <= 3; i++)
      dock.box(yellow, -4.5 + i * 1.37, 0.01, 3.44 + i * 0.55, 1.03, 0.012, 0.147, 0, [0, -0.38, 0])
    dock.box(yellow, 0, 0.005, 2.62, 21, 0.01, 0.123, 0, [0, 0.315, 0])
    dock.box(yellow, 0, 0.007, 2.96, 21, 0.01, 0.27, 0, [0, 0.315, 0])
    dock.box(white, 0, 0.008, -2.27, 20, 0.01, 0.087)
    scene.add(dock.mesh())
    for (const [x, y, z, color] of [
      [4.79, 0, -1.49, 0xf15126],
      [4.79, 2.02, -1.49, 0x098599],
      [5.61, 0, 2.74, 0x235790],
      [-8, 0, -1.7, 0x294c66],
      [-8, 2.02, -1.7, 0x287f84],
    ]) {
      const cargo = container(color)
      cargo.position.set(x, y, z)
      cargo.scale.setScalar(2)
      cargo.rotation.y = PI / 2 + 0.11
      scene.add(cargo)
    }
    const ao = plate(
      canvasMap(256, 256, (c) => {
        const g = c.createRadialGradient(128, 128, 24, 128, 128, 128)
        g.addColorStop(0, '#041224ee')
        g.addColorStop(0.68, '#081331db')
        g.addColorStop(1, '#08133100')
        c.fillStyle = g
        c.fillRect(0, 0, 256, 256)
      }),
      5.55,
      6.48,
    )
    ao.rotation.order = 'YXZ'
    ao.rotation.x = -PI / 2
    ao.rotation.y = tank.base.rotation.y
    ao.position.y = 0.019
    scene.add(ao)
    const gull = new Parts()
    for (let i = 0; i < 8; i++) {
      const x = -8 + rand() * 13,
        y = 4.25 + rand() * 1.18,
        z = -7 - rand() * 3
      for (const s of [-1, 1]) {
        gull.beam(0x173345, [x, y, z], [x + 0.16 * s, y + 0.087, z], 0.024)
        gull.beam(0x173345, [x + 0.16 * s, y + 0.087, z], [x + 0.31 * s, y + 0.061, z], 0.02)
      }
    }
    this.birds.add(gull.mesh(false))
    scene.add(this.birds)
  }

  resize(w: number, h: number) {
    const cam = this.camera,
      ratio = w / h
    this.wide = ratio > 0.97
    cam.position.set(0, 3.05, 10.8)
    cam.lookAt(0, 1.63, 0)
    cam.fov = this.wide ? Math.min(51, Math.max(32, 51 / ratio)) : 47 / Math.min(1, ratio * 1.3)
    cam.setViewOffset(w, h, -w * (this.wide ? 0.212 : 0), h * (this.wide ? -0.075 : 0.135), w, h)
    cam.updateProjectionMatrix()
    this.sunLight.shadow.needsUpdate = true
  }

  draw(renderer: T.WebGLRenderer, t: number) {
    this.birds.position.set(Math.cos(t * 0.11) * 1.25, Math.sin(t * 0.34) * 0.29, 0)
    this.tank.turret.rotation.y = -0.01 + Math.cos(t * 0.45) * 0.06
    this.tank.barrel.rotation.x = 0.115 + Math.sin(t * 0.63) * 0.016
    renderer.render(this.scene, this.camera)
  }
}
