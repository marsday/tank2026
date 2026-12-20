import * as T from 'three'
import { arena } from './arena.ts'
import { canvasMap, paint, PI, sun, tankModel, type Vehicle } from './models.ts'
import { firstTarget } from './physics.ts'
import { Impacts } from './impacts.ts'
import { DX, DZ, type Game, type GameEvent, type Tank } from './types.ts'

function sprite(text: string, color: string, ink = '#132535') {
  const map = canvasMap(128, 84, (c) => {
    c.beginPath()
    c.roundRect(6, 6, 116, 72, 14)
    c.fillStyle = color
    c.fill()
    c.lineWidth = 7
    c.strokeStyle = '#172433'
    c.stroke()
    c.fillStyle = ink
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.font = '900 59px Arial, sans-serif'
    c.fillText(text, 64, 45)
  })
  const label = new T.Sprite(new T.SpriteMaterial({ map, depthTest: false, depthWrite: false }))
  label.scale.set(0.6, 0.394, 1)
  label.renderOrder = 7
  return label
}

function ring(color: number, inner = 0.446, outer = 0.51) {
  const m = new T.Mesh(
    new T.RingGeometry(inner, outer, 32),
    new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
  )
  m.rotation.x = -PI / 2
  return m
}

function vehicle(kind: Vehicle) {
  const model = tankModel(kind)
  model.base.scale.set(0.792, 0.77, 0.734)
  if (kind === 'scout') model.base.scale.x = 0.655
  const group = new T.Group()
  const halo = ring(0x54f9ff, 0.507, 0.551)
  halo.position.y = 0.18
  const name = kind === 'p1' ? 'P1' : kind === 'p2' ? 'P2' : '★'
  const tag = sprite(name, kind === 'p2' ? '#50ebff' : '#ffd33d')
  tag.position.set(0, 0.852, -0.365)
  const light = new T.Mesh(new T.SphereGeometry(0.093, 8, 6), new T.MeshBasicMaterial({ color: 0xfff4a6 }))
  const aura = ring(paint[kind], 0.421, 0.478)
  aura.position.y = 0.07
  aura.visible = kind === 'p1' || kind === 'p2'
  group.add(model.base, halo, tag, light, aura)
  const surfaces: T.MeshStandardMaterial[] = []
  model.base.traverse((part) => {
    if (part instanceof T.Mesh && part.material instanceof T.MeshStandardMaterial)
      surfaces.push(part.material)
  })
  return { group, model, tag, halo, light, surfaces }
}

function bullet(friendly: boolean) {
  const group = new T.Group()
  const map = canvasMap(96, 192, (c) => {
    // The round's centre is at (48,48). The narrow wake fades out behind it.
    const hot = friendly ? '#25eaff' : '#ff961c'
    const rim = friendly ? '#005ac2' : '#e51c04'
    const halo = c.createRadialGradient(48, 48, 9, 48, 48, 48)
    halo.addColorStop(0, hot)
    halo.addColorStop(0.34, hot + 'b0')
    halo.addColorStop(1, hot + '00')
    c.fillStyle = halo
    c.fillRect(0, 0, 96, 96)
    for (const [width, color] of [
      [19, rim],
      [13, hot],
      [6, '#fffedf'],
    ] as const) {
      const glow = c.createLinearGradient(0, 48, 0, 192)
      glow.addColorStop(0, color)
      glow.addColorStop(0.39, color + 'c3')
      glow.addColorStop(1, color + '00')
      c.fillStyle = glow
      c.beginPath()
      c.arc(48, 48, width, Math.PI, 2 * Math.PI)
      c.lineTo(48, 192)
      c.closePath()
      c.fill()
    }
  })
  const trail = new T.Mesh(
    new T.PlaneGeometry(0.6, 1.2),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
  )
  trail.rotation.x = -PI / 2
  trail.position.z = 0.3
  trail.renderOrder = 4
  const core = new T.Mesh(new T.SphereGeometry(0.074, 10, 8), new T.MeshBasicMaterial({ color: 0xffffe8 }))
  core.position.y = 0.035
  const shadow = new T.Mesh(
    new T.CircleGeometry(0.081, 10),
    new T.MeshBasicMaterial({ color: 0x253944, transparent: true, opacity: 0.56 }),
  )
  shadow.position.y = -0.369
  shadow.rotation.x = -PI / 2
  group.add(shadow, trail, core)
  return group
}

export class Battle {
  private scene = new T.Scene()
  private camera = new T.OrthographicCamera(-10, 10, 6, -6, 0.1, 90)
  private floor?: ReturnType<typeof arena>
  private stage = -1
  private vehicles = new Map<Vehicle, ReturnType<typeof vehicle>[]>()
  private markers = {
    shell: bullet(true),
    hostile: bullet(false),
    shield: sprite('S', '#46eaff'),
    boost: sprite('»', '#ffcd22'),
    warning: sprite('!', '#ff472a', '#ffffff'),
    danger: sprite('!', '#ff3024', '#ffffff'),
    arrival: ring(0xff3816, 0.391, 0.486),
  }
  private markerPool = new Map<string, T.Object3D[]>()
  private impacts = new Impacts(this.scene)
  private beaconLight = new T.Mesh(
    new T.ConeGeometry(0.284, 0.965, 12),
    new T.MeshBasicMaterial({ color: 0xfffc94, transparent: true, opacity: 0.51, depthWrite: false }),
  )
  private beaconPivot = new T.Group()
  overhead = false
  danger = false

  constructor() {
    this.scene.background = new T.Color(0x0c789c)
    sun(this.scene, 11, new T.Vector3(7.5, 0, 5.5), new T.Vector3(-6, 14, -5))
    this.beaconLight.rotation.z = PI / 2
    this.beaconLight.position.x = 0.527
    this.beaconPivot.add(this.beaconLight)
    this.scene.add(this.beaconPivot)
  }

  reset(game: Game) {
    if (this.stage !== game.stage) {
      if (this.floor) {
        this.scene.remove(this.floor.base)
        this.floor.dispose()
      }
      this.stage = game.stage
      this.floor = arena(game)
      this.scene.add(this.floor.base)
    }
    this.beaconPivot.position.set(game.tower.x, 1.012, game.tower.z)
    this.impacts.reset()
    this.danger = false
  }

  resize(width: number, height: number, top: number, bottom: number, side: number) {
    const a = ((this.overhead ? 90 : 70) * PI) / 180
    const scale = Math.min((width - side) / 16.65, (height - top - bottom) / (12.35 * Math.sin(a)))
    // Keep the original center on wide screens. On narrow ones, reserve the
    // right-hand strip for the roster without hiding any part of the battlefield.
    const center = Math.min(width / 2, width - side - 8.325 * scale)
    const cam = this.camera
    cam.left = -center / scale
    cam.right = (width - center) / scale
    cam.top = ((height + top - bottom) * 0.5) / scale
    cam.bottom = cam.top - height / scale
    cam.position.set(7.5, 30 * Math.sin(a), 5.5 + 30 * Math.cos(a))
    cam.rotation.x = -a
    cam.updateProjectionMatrix()
    return { right: center + 7.76 * scale, top: (height + top - bottom) / 2 - 5.76 * scale * Math.sin(a) }
  }

  effects(ev: GameEvent, tick: number) {
    this.impacts.add(ev, tick)
  }

  private place(kind: keyof Battle['markers'], x: number, y: number, z: number) {
    const pool = this.markerPool.get(kind) ?? []
    let item = pool.find((obj) => !obj.visible)
    if (!item) {
      item = this.markers[kind].clone()
      pool.push(item)
      this.markerPool.set(kind, pool)
      this.scene.add(item)
    }
    item.position.set(x, y, z)
    item.visible = true
    return item
  }

  private drawTank(t: Tank, game: Game) {
    const kind = t.kind === 'player' ? (t.player === 1 ? 'p1' : 'p2') : t.kind
    const pool = this.vehicles.get(kind) ?? []
    let object = pool.find((v) => !v.group.visible)
    if (!object) {
      object = vehicle(kind)
      pool.push(object)
      this.vehicles.set(kind, pool)
      this.scene.add(object.group)
    }
    const { group, halo, model, tag, light } = object
    group.visible = true
    group.position.set(t.x, 0.012, t.z)
    model.base.rotation.y = (-t.dir * PI) / 2
    // Move only the rendered assemblies. A quick counter-stroke settles before
    // even a boosted follow-up shot, independent of subsequent cooldown changes.
    const shot = this.impacts.shots.get(t.id)
    const age = shot?.age ?? 0
    const recoil = !shot ? 0 : age < 9 ? 1 - (age / 9) ** 1.6 : -0.1 * Math.sin(((age - 9) * PI) / 5)
    const hit = this.impacts.hits.get(t.id)
    const heat = hit ? (1 - hit.age / 11) ** 2 : 0
    const kick = hit ? 0.065 * heat * Math.cos(hit.age * 0.94) : 0
    const fireDir = shot?.ev.dir ?? t.dir,
      hitDir = hit?.ev.dir ?? t.dir
    const pull = recoil * 0.046
    model.base.position.set(DX[hitDir] * kick - DX[fireDir] * pull, 0, DZ[hitDir] * kick - DZ[fireDir] * pull)
    model.barrel.position.z = recoil * 0.216
    model.turret.position.z = 0.024 + recoil * 0.052
    for (const mat of object.surfaces) {
      if (hit) mat.emissive.setHex(hit.shield ? 0x43eaff : 0xffce83)
      mat.emissiveIntensity = heat * 1.45
    }
    model.trackMesh.position.z = t.moving ? ((game.tick % 5) - 2) * 0.017 : 0
    model.armor.forEach((panel, n) => (panel.visible = t.hp > n + 1))
    halo.visible = t.shield > 0
    halo.material.opacity = 0.69 + Math.sin(game.tick * 0.19) * 0.29
    tag.visible = !!(t.player || t.drop)
    // Offset the marker from the muzzle. Hide it if it would cover another
    // vehicle or an approaching round on the same lane.
    if (tag.visible) {
      const x = t.dir === 0 || t.dir === 2 ? (t.x < 7.5 ? -0.429 : 0.429) : 0
      const z = t.z < 0.86 ? 0.71 : this.overhead ? -0.491 : -0.365
      tag.position.set(x, 0.806, z)
      const tagZ = t.z + z - (this.overhead ? 0 : 0.161)
      if (
        game.tanks.some((v) => v !== t && Math.abs(v.x - t.x - x) < 0.57 && Math.abs(v.z - tagZ) < 0.48) ||
        game.shells.some((s) => Math.abs(s.x - t.x - x) < 0.44 && Math.abs(s.z - tagZ) < 0.43)
      )
        tag.visible = false
    }
    light.visible = t.aim > 0
    light.position.set(DX[t.dir] * 0.514, 0.616, DZ[t.dir] * 0.514)
    light.scale.setScalar(0.7 + (0.63 * (t.aim % 21)) / 21)
    if (firstTarget(game, t, t.dir) === 'tower') {
      this.danger = true
      const { x, z } = game.tower
      this.place('danger', x - 0.652 * DX[t.dir], 1.153, z - 0.652 * DZ[t.dir])
    }
  }

  draw(renderer: T.WebGLRenderer, game: Game) {
    const { bricks, tower, waves, walls } = this.floor!
    const t = game.tick
    for (const b of bricks) b.mesh.visible = !!(game.bricks[b.z][b.x] & b.bit)
    // Only fade the foreground segment that hides a vehicle or projectile. The
    // footprint remains readable, with unchanged XZ collision geometry.
    for (const w of walls) {
      if (!w.mesh.visible) continue
      const north = w.z - w.half
      const occluded =
        !this.overhead &&
        (game.tanks.some((v) => Math.abs(v.x - w.x) < w.half + 0.39 && v.z < north && v.z + 0.58 > north) ||
          game.shells.some((s) => Math.abs(s.x - w.x) < w.half + 0.1 && s.z < north && s.z + 0.22 > north))
      w.mesh.material = occluded ? w.faded : w.normal
    }
    waves.position.x = Math.sin(t / 96) * 0.38
    tower.visible = this.beaconPivot.visible = game.status !== 'destroyed'
    this.beaconPivot.rotation.y = t / 36
    this.markerPool.forEach((pool) => pool.forEach((o) => (o.visible = false)))
    this.vehicles.forEach((pool) => pool.forEach((o) => (o.group.visible = false)))
    this.danger = false
    this.impacts.draw(t, game.tanks)
    for (const tank of game.tanks) this.drawTank(tank, game)
    for (const s of game.shells)
      this.place(s.friendly ? 'shell' : 'hostile', s.x, 0.43, s.z).rotation.y = (-s.dir * PI) / 2
    for (const item of game.pickups) {
      if (item.ticks > 90 || item.ticks % 16 < 11)
        this.place(item.kind, item.x, 0.58 + 0.105 * Math.sin(t / 9), item.z).scale.set(0.735, 0.485, 1)
    }
    for (const w of game.warnings) {
      this.place('warning', w.x, 0.41, w.z)
      this.place('arrival', w.x, 0.08, w.z).scale.setScalar(0.73 + 0.26 * Math.sin(t * 0.27))
    }
    renderer.render(this.scene, this.camera)
  }
}
