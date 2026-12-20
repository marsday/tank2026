import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import type { Kind } from './types.ts'

export const PI = Math.PI
export const yellow = 0xffad14,
  steel = 0x384859,
  rubber = 0x17202d,
  white = 0xfff8df
export const paint = { p1: yellow, p2: 0x2cd8fd, patrol: 0xec4337, heavy: 0x982139, scout: 0xff683b }
export type Vehicle = Kind | 'p1' | 'p2'
type V3 = [number, number, number]

// Bake the many little painted parts of each rigid assembly into a single draw call.
export class Parts {
  private vertices: number[] = []
  private normals: number[] = []
  private colors: number[] = []

  add(geo: T.BufferGeometry, color: number, x: number, y: number, z: number, rotation?: V3) {
    if (rotation) geo.rotateX(rotation[0]).rotateY(rotation[1]).rotateZ(rotation[2])
    geo.translate(x, y, z)
    const c = new T.Color(color)
    const p = geo.getAttribute('position'),
      n = geo.getAttribute('normal')
    for (let i = 0; i < (geo.index?.count ?? p.count); i++) {
      const j = geo.index ? geo.index.getX(i) : i
      this.vertices.push(p.getX(j), p.getY(j), p.getZ(j))
      this.normals.push(n.getX(j), n.getY(j), n.getZ(j))
      this.colors.push(c.r, c.g, c.b)
    }
    geo.dispose()
    return this
  }

  box(color: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0, rotation?: V3) {
    const geo = r ? new RoundedBoxGeometry(w, h, d, 1, r) : new T.BoxGeometry(w, h, d)
    return this.add(geo, color, x, y, z, rotation)
  }

  cylinder(
    color: number,
    x: number,
    y: number,
    z: number,
    radius: number,
    height: number,
    axis: 'x' | 'y' | 'z' = 'y',
    top = radius,
    sides = 12,
  ) {
    const geo = new T.CylinderGeometry(top, radius, height, sides)
    if (axis === 'x') geo.rotateZ(PI / 2)
    if (axis === 'z') geo.rotateX(PI / 2)
    return this.add(geo, color, x, y, z)
  }

  beam(color: number, a: V3, b: V3, width: number, depth = width) {
    const start = new T.Vector3(...a),
      end = new T.Vector3(...b)
    const v = end.clone().sub(start),
      center = start.lerp(end, 0.5)
    const geo = new T.BoxGeometry(width, v.length(), depth)
    geo.applyQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize()))
    return this.add(geo, color, center.x, center.y, center.z)
  }

  mesh(shadow = true) {
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', new T.Float32BufferAttribute(this.vertices, 3))
    geo.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geo.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    const m = new T.Mesh(geo, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 }))
    m.castShadow = shadow
    m.receiveShadow = true
    return m
  }
}

export function canvasMap(width: number, height: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  draw(canvas.getContext('2d')!)
  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function plate(map: T.Texture, w: number, h: number) {
  return new T.Mesh(
    new T.PlaneGeometry(w, h),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
}

export function sun(scene: T.Scene, side: number, center: T.Vector3, direction: T.Vector3) {
  scene.add(new T.HemisphereLight(0xe2f5ff, 0xb4c6ea, 1.68))
  const light = new T.DirectionalLight(0xffebc8, 2.48)
  light.position.copy(center).add(direction)
  light.target.position.copy(center)
  light.castShadow = true
  light.shadow.mapSize.set(2048, 2048)
  Object.assign(light.shadow.camera, {
    left: -side,
    right: side,
    top: side,
    bottom: -side,
    near: 0.1,
    far: 55,
  })
  light.shadow.normalBias = 0.015
  light.shadow.bias = -0.00025
  light.shadow.radius = 2
  scene.add(light, light.target)
  return light
}

// Local forward is -Z. The running gear, turret and recoiling barrel are separate assemblies.
export function tankModel(kind: Vehicle, hero = false) {
  const base = new T.Group(),
    turret = new T.Group()
  const color = paint[kind],
    accent = new T.Color(color).multiplyScalar(0.56).getHex()
  const heavy = kind === 'heavy',
    scout = kind === 'scout',
    friendly = kind === 'p1' || kind === 'p2'
  const body = new Parts(),
    top = new Parts(),
    gun = new Parts(),
    pads = new Parts()
  const tread = 0x28313d,
    rim = 0x5b6870,
    bright = 0x99aaae
  const width = heavy ? 0.39 : 0.36
  body.box(rubber, 0, 0.235, 0, 0.72, 0.29, 0.99, 0.07)
  for (const s of [-1, 1]) {
    const x = s * width
    body.box(rubber, x, 0.186, 0, 0.214, 0.359, 1.05, 0.09)
    for (let n = 0; n < 5; n++) {
      const z = (n - 2) * 0.192,
        y = n === 0 || n === 4 ? 0.198 : 0.148
      body.cylinder(tread, x + s * 0.106, y, z, 0.108, 0.033, 'x')
      body.cylinder(rim, x + s * 0.126, y, z, 0.085, 0.017, 'x')
      body.cylinder(steel, x + s * 0.14, y, z, 0.065, 0.024, 'x')
      body.cylinder(n % 2 === 0 ? accent : bright, x + s * 0.157, y, z, 0.032, 0.018, 'x', 0.032, 6)
      if (hero)
        for (let k = 0; k < 6; k++)
          body.cylinder(
            rubber,
            x + s * 0.156,
            y + 0.051 * Math.sin((k * PI) / 3),
            z + 0.051 * Math.cos((k * PI) / 3),
            0.009,
            0.012,
            'x',
            0.009,
            6,
          )
    }
    for (const side of [-1, 1]) {
      for (let k = 0; k < 4; k++) {
        const a = (-0.46 + k * 0.345) * PI
        const z = side * (0.385 + 0.162 * Math.cos(a)),
          y = 0.186 + 0.152 * Math.sin(a)
        body.box(tread, x, y, z, 0.254, 0.106, 0.058, 0.009, [-a * side, 0, 0])
        if (hero) body.box(steel, x, y, z + side * 0.008, 0.19, 0.048, 0.079, 0.005, [-a * side, 0, 0])
      }
    }
    for (let k = 0; k < 9; k++) {
      pads.box(tread, x, 0.032, -0.36 + 0.09 * k, 0.25, 0.06, 0.075)
      pads.box(steel, x, 0.298, -0.36 + 0.09 * k, 0.236, 0.054, 0.066)
    }
    if (!hero) {
      // Exposed tread edges remain visible from the overhead camera.
      for (let k = 0; k < 10; k++)
        pads.box(steel, x + s * 0.128, 0.424, -0.429 + k * 0.095, 0.062, 0.052, 0.061)
    }
    body.box(accent, x, 0.343, 0, 0.284, 0.055, 1.084, 0.018)
    body.box(color, x, 0.388, 0, 0.274, 0.064, 1.09, 0.019)
    body.box(steel, x, 0.375, -0.507, 0.258, 0.112, 0.128, 0.024)
    body.box(0x161f31, x, 0.38, -0.575, 0.206, 0.087, 0.035, 0.012)
    body.box(0xffeba4, x, 0.381, -0.596, 0.148, 0.048, 0.018, 0.008)
    body.box(0xba2924, x, 0.387, 0.554, 0.136, 0.04, 0.026)
    for (let i = -1; i <= 1; i++) {
      body.box(i === 0 ? accent : color, s * 0.483, 0.274, i * 0.275 + 0.015, 0.054, 0.152, 0.264, 0.009)
      if (hero)
        for (const corner of [-1, 1])
          body.cylinder(
            steel,
            s * 0.514,
            0.316,
            i * 0.275 + 0.015 + corner * 0.104,
            0.012,
            0.012,
            'x',
            0.012,
            6,
          )
    }
  }
  body.box(color, 0, 0.365, 0.015, 0.613, 0.217, 1.025, 0.064)
  body.box(color, 0, 0.329, -0.453, 0.548, 0.213, 0.192, 0.033, [0.4, 0, 0])
  body.box(steel, 0, 0.272, -0.557, 0.403, 0.046, 0.036, 0.006)
  for (let k = -2; k <= 2; k++)
    body.box(rubber, k * 0.061, 0.349, -0.554, 0.038, 0.063, 0.017, 0.004, [0.4, 0, 0])
  for (const s of [-1, 1]) {
    body.box(steel, s * 0.36, 0.428, 0.389, 0.23, 0.065, 0.244, 0.015)
    for (let i = -2; i <= 2; i++) body.box(rubber, s * 0.36, 0.464, 0.389 + i * 0.042, 0.159, 0.009, 0.022)
    body.box(accent, s * 0.207, 0.482, -0.414, 0.049, 0.02, 0.047)
  }
  body.cylinder(steel, 0, 0.48, 0.024, 0.317, 0.086)
  const trackMesh = pads.mesh()
  base.add(body.mesh(), trackMesh, turret)
  turret.position.set(0, 0.511, 0.024)
  top.box(accent, 0, 0.059, 0, 0.68, 0.128, 0.66, 0.052)
  top.box(color, 0, 0.161, 0.012, scout ? 0.54 : 0.69, 0.268, scout ? 0.75 : 0.667, 0.067)
  top.box(steel, 0, 0.022, 0.321, 0.536, 0.126, 0.121, 0.026)
  top.cylinder(steel, 0, 0.302, 0.078, 0.153, 0.034)
  top.cylinder(color, 0, 0.326, 0.078, 0.135, 0.035)
  top.box(rubber, 0, 0.35, 0.073, 0.103, 0.022, 0.033, 0.008)
  for (const s of [-1, 1]) {
    top.box(steel, s * 0.193, 0.274, -0.186, 0.15, 0.09, 0.119, 0.02)
    top.box(0x60eaff, s * 0.193, 0.277, -0.249, 0.106, 0.032, 0.009)
    if (!scout) {
      top.box(accent, s * 0.341, 0.145, 0.19, 0.032, 0.124, 0.151, 0.012)
      for (let k = -1; k <= 1; k++)
        top.box(rubber, s * 0.362, 0.145, k * 0.036 + 0.19, 0.008, 0.072, 0.018, 0, [0.22, 0, 0])
      for (const k of [-1, 1])
        top.cylinder(steel, s * 0.35, 0.09, 0.069 + k * 0.022, 0.009, 0.014, 'x', 0.009, 6)
    }
  }
  if (hero) {
    top.cylinder(steel, -0.234, 0.313, 0.204, 0.045, 0.067)
    top.cylinder(rubber, -0.234, 0.542, 0.204, 0.007, 0.438, 'y', 0.004)
    top.cylinder(0xff5533, -0.234, 0.77, 0.204, 0.012, 0.042)
    for (const s of [-1, 1]) {
      const stencil = plate(
        canvasMap(256, 150, (c) => {
          c.fillStyle = '#fff8dc'
          c.font = 'italic 900 138px Arial'
          c.fillText('01', 12, 126)
          c.transform(1, 0, -0.24, 1, 0, 0)
          c.fillRect(208, 31, 14, 95)
          c.fillRect(230, 31, 14, 95)
        }),
        0.315,
        0.176,
      )
      stencil.position.set(s * 0.346, 0.163, -0.082)
      stencil.rotation.y = (s * PI) / 2
      turret.add(stencil)
    }
  } else {
    for (let n = 0; n < (kind === 'p2' ? 2 : 1); n++)
      for (const s of [-1, 1]) {
        const z = -0.08 + n * 0.155
        top.beam(
          friendly ? white : rubber,
          [0, 0.382, z - 0.066],
          [s * 0.135, 0.382, z + 0.036],
          0.052,
          0.023,
        )
      }
  }
  turret.add(top.mesh())
  gun.box(steel, 0, 0, -0.296, 0.323, 0.237, 0.19, 0.045)
  gun.cylinder(rubber, 0, 0, -0.424, 0.115, 0.155, 'z')
  gun.cylinder(steel, 0, 0, -0.615, 0.076, 0.457, 'z')
  gun.cylinder(color, 0, 0, -0.552, 0.091, 0.136, 'z')
  gun.cylinder(rubber, 0, 0, -0.656, 0.082, 0.032, 'z')
  gun.box(steel, 0, 0, -0.918, 0.256, 0.216, 0.274, 0.04)
  gun.box(rubber, 0, 0, -1.054, 0.186, 0.147, 0.014, 0.012)
  gun.cylinder(0x070f18, 0, 0, -1.064, 0.067, 0.012, 'z')
  for (let k = 0; k < 3; k++)
    gun.box(rubber, 0, 0, -0.951 + k * 0.05, 0.261, 0.108, 0.024, 0.004, [0.19, 0, 0])
  const barrel = gun.mesh()
  barrel.position.y = 0.154
  if (hero) barrel.rotation.x = 0.115
  else barrel.scale.z = 0.84
  turret.add(barrel)
  const armor: T.Mesh[] = []
  if (heavy)
    for (const s of [-1, 1]) {
      const panel = new Parts().box(steel, 0.39 * s, 0.636, 0.02, 0.149, 0.251, 0.697, 0.028)
      panel.box(0xec5040, s * 0.39, 0.77, 0.02, 0.092, 0.018, 0.508)
      armor.push(panel.mesh())
      base.add(armor.at(-1)!)
    }
  return { base, turret, trackMesh, barrel, armor }
}
