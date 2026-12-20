import * as T from 'three'
import { canvasMap, PI } from './models.ts'
import { DX, DZ, type GameEvent, type Tank } from './types.ts'

const additive = { transparent: true, blending: T.AdditiveBlending, depthWrite: false }
function glowTexture() {
  return canvasMap(64, 64, (c) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.27, '#ffffff9a')
    g.addColorStop(0.63, '#ffffff2a')
    g.addColorStop(1, '#ffffff00')
    c.fillStyle = g
    c.fillRect(0, 0, 64, 64)
  })
}

function batch(geometry: T.BufferGeometry, material: T.Material, capacity: number) {
  const mesh = new T.InstancedMesh(geometry, material, capacity)
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  mesh.setColorAt(0, new T.Color())
  mesh.instanceColor!.setUsage(T.DynamicDrawUsage)
  mesh.count = 0
  mesh.frustumCulled = false // These instances can move anywhere on the fixed board.
  return mesh
}

type Burst = { ev: GameEvent; birth: number; age: number; shield?: boolean }
const masonry = [0xa94524, 0xf08746, 0xffb46c, 0x7c3120]
const scrap = [0x293549, 0xff6222, 0x532d27, 0xff9f25]
const metal = [0xbdd5dc, 0x5d7587, 0x263b52]

// Keep all transient geometry in five reusable batches, even for simultaneous kills.
export class Impacts {
  private shards = batch(new T.BoxGeometry(), new T.MeshStandardMaterial(), 128)
  private sparks = batch(new T.OctahedronGeometry(), new T.MeshBasicMaterial(), 192)
  private smoke = batch(
    new T.IcosahedronGeometry(0.5),
    new T.MeshBasicMaterial({ transparent: true, opacity: 0.22, depthWrite: false }),
    64,
  )
  private rings = batch(
    new T.RingGeometry(0.89, 1, 32).rotateX(-PI / 2),
    new T.MeshBasicMaterial(additive),
    24,
  )
  private glow = batch(
    new T.PlaneGeometry().rotateX(-PI / 2),
    new T.MeshBasicMaterial({ ...additive, map: glowTexture() }),
    48,
  )
  private batches = [this.shards, this.sparks, this.smoke, this.rings, this.glow]
  private transform = new T.Object3D()
  private tint = new T.Color()
  private bursts: Burst[] = []
  readonly hits = new Map<number, Burst>()
  readonly shots = new Map<number, Burst>()

  constructor(scene: T.Scene) {
    this.smoke.renderOrder = 1
    this.glow.renderOrder = this.rings.renderOrder = 2
    scene.add(...this.batches)
  }

  reset() {
    this.bursts.length = 0
    this.shots.clear()
    this.hits.clear()
    for (const mesh of this.batches) mesh.visible = false
  }

  add(ev: GameEvent, tick: number) {
    if (ev.type !== 'warning' && ev.type !== 'spawn') this.bursts.push({ ev, birth: tick, age: -1 })
  }

  draw(tick: number, tanks: Tank[]) {
    this.shots.clear()
    this.hits.clear()
    for (const mesh of this.batches) mesh.count = 0
    let active = 0
    for (const burst of this.bursts) {
      // A slow frame may advance multiple ticks. Always present the first flash.
      if (burst.age < 0) {
        burst.birth = Math.max(burst.birth, tick - 2)
        if (burst.ev.type === 'hit') {
          burst.shield = tanks.some((t) => t.id === burst.ev.tankId && t.shield > 0)
        }
      }
      burst.age = tick - burst.birth
      const { ev, age } = burst
      const fired = ev.type === 'fire' || ev.type === 'enemyFire'
      if (age >= (fired ? 14 : 32)) continue
      this.bursts[active++] = burst
      if (ev.tankId !== undefined) {
        if (fired) this.shots.set(ev.tankId, burst)
        if (ev.type === 'hit' && age < 11) this.hits.set(ev.tankId, burst)
      }
      if (fired) this.muzzle(ev, age)
      else this.impact(burst)
    }
    this.bursts.length = active
    for (const mesh of this.batches) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.needsUpdate = true
    }
  }

  private put(
    mesh: T.InstancedMesh,
    color: number,
    x: number,
    y: number,
    z: number,
    width: number,
    length = width,
    yaw = 0,
    intensity = 1,
    spin = 0,
  ) {
    if (mesh.count >= mesh.instanceMatrix.count || width <= 0) return
    const node = this.transform
    node.position.set(x, y, z)
    node.rotation.set(spin, yaw, spin * 0.6)
    node.scale.set(width, width, length)
    node.updateMatrix()
    mesh.setMatrixAt(mesh.count, node.matrix)
    mesh.setColorAt(mesh.count++, this.tint.setHex(color).multiplyScalar(intensity))
  }

  private muzzle(ev: GameEvent, age: number) {
    const angle = ((ev.dir ?? 0) * PI) / 2
    const friendly = ev.type === 'fire'
    const heat = Math.min(1, (8 - age) / 6)
    if (heat > 0) {
      const x = ev.x + Math.sin(angle) * 0.19,
        z = ev.z - Math.cos(angle) * 0.19
      this.put(this.glow, friendly ? 0xffbd45 : 0xff5e1e, x, 0.59, z, 0.88 * heat, 1.16 * heat, -angle)
      for (const side of [-1, 0, 1]) {
        const a = angle + side * 0.91
        const length = (side ? 0.155 : 0.32) * heat
        this.put(
          this.sparks,
          side ? 0xffb31c : 0xfff9cb,
          ev.x + Math.sin(a) * length,
          0.54,
          ev.z - Math.cos(a) * length,
          (side ? 0.069 : 0.121) * heat,
          length,
          -a,
        )
      }
    }
    const reach = 0.14 + age * 0.024
    this.put(
      this.smoke,
      0xf3ebd4,
      ev.x + Math.sin(angle) * reach,
      0.55 + age * 0.018,
      ev.z - Math.cos(angle) * reach,
      0.31 * Math.sin((age * PI) / 14),
    )
  }

  private impact({ ev, age, birth, shield }: Burst) {
    const { x, z, type } = ev
    const blast = type === 'kill' || type === 'death' || type === 'tower'
    const brick = type === 'brick'
    const steel = type === 'steel'
    const cool = shield || type === 'pickup' || type === 'intercept'
    const tint = cool ? 0x36ebff : steel ? 0xaaddff : brick ? 0xffb25b : 0xff751c
    const radius = blast ? 1.05 : brick ? 0.36 : 0.48
    const life = age / (blast ? 18 : 11)
    if (life < 1) {
      const r = radius * (1 - 0.84 * (1 - life) ** 2)
      this.put(this.rings, tint, x, 0.46, z, r, r, 0, (1 - life) * 1.3)
      const flash = radius * 2 * (1 - life)
      this.put(this.glow, tint, x, 0.75, z, flash, flash, 0, 1.65 * (1 - life))
      if (blast) this.put(this.sparks, life < 0.3 ? 0xffef84 : 0xff7c21, x, 0.53, z, flash * 0.23)
    }

    const sec = (age + 1) / 60
    const seed = birth * 0.37 + x * 0.9 + z * 2.2
    const back = ((ev.dir ?? 0) * PI) / 2 + PI
    const count = blast ? 17 : steel ? 12 : brick ? 5 : 9
    for (let i = 0; i < count; i++) {
      const phase = seed + i * 2.4
      const a = blast || cool ? phase : back + Math.sin(phase) * 1.34
      const speed = 0.78 + 0.22 * Math.cos(phase * 4.2)
      const heat = 1 - age / ((blast ? 21 : 14) * speed)
      if (heat <= 0) continue
      const r = sec * speed * (blast ? 4.5 : steel ? 4.1 : 3.1)
      const color = i % 3 === 0 ? 0xfffbe3 : cool ? 0x6dffff : steel ? 0xffdd62 : 0xffa91e
      this.put(
        this.sparks,
        color,
        x + Math.sin(a) * r,
        0.56 + sec * (speed * 2.5 - 6 * sec),
        z - Math.cos(a) * r,
        0.047 * heat,
        (steel ? 0.22 : 0.16) * heat,
        -a,
      )
    }
    if (cool || steel) return
    // Loose material carries part of the incoming momentum. Hot flecks above
    // fan back toward the shooter, most noticeably on solid steel.
    const dx = ev.dir === undefined ? 0 : DX[ev.dir] * sec * 0.82
    const dz = ev.dir === undefined ? 0 : DZ[ev.dir] * sec * 0.82
    const palette = blast ? scrap : brick ? masonry : metal
    const fade = 1 - age / (blast ? 32 : 21)
    if (fade <= 0) return
    for (let i = 0; i < (blast ? 14 : brick ? 9 : 4); i++) {
      const a = seed + i * 2.4
      const speed = 0.72 + 0.29 * Math.cos(3.81 * a)
      const r = sec * speed * (blast ? 2.8 : 2.2)
      const y = 0.44 + sec * ((blast ? 4.4 : 2.6) * speed - 9.8 * sec)
      const size = (blast ? 0.21 : 0.14) * speed * Math.sqrt(fade)
      this.put(
        this.shards,
        palette[i % palette.length],
        x + Math.sin(a) * r + dx,
        Math.max(y, size),
        z - Math.cos(a) * r + dz,
        size,
        size * 1.45,
        a + 8 * sec,
        1,
        a + 12 * sec,
      )
      if (i < (blast ? 5 : 2)) {
        const puff = (blast ? 0.65 : 0.37) * Math.sin(PI * fade)
        this.put(
          this.smoke,
          brick ? 0xe3af7c : 0x364458,
          x + Math.sin(a) * r * 0.6,
          0.38 + sec * 1.5,
          z - Math.cos(a) * r * 0.6,
          puff,
        )
      }
    }
  }
}
