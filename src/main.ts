import * as T from 'three'
import './style.css'
import { Harbor } from './harbor.ts'
import { Battle } from './battle.ts'
import { AudioFX } from './audio.ts'
import { Gamepads } from './gamepads.ts'
import { createGame, step } from './game.ts'
import { dialog, hud, menu, tools, updateHUD, updatePadHints, type Screen } from './menu.ts'
import type { Dir, Input } from './types.ts'

const ui = document.querySelector<HTMLElement>('#ui')!
const canvas = document.querySelector<HTMLCanvasElement>('#world')!
const audio = new AudioFX()
const gamepads = new Gamepads()
let canPoll = typeof navigator.getGamepads === 'function'
let padHint = canPoll ? '' : '当前浏览器无法读取手柄'
let lostPads: number[] = []
let focused = document.hasFocus(),
  syncPads = true
const held = new Set<string>(),
  pressed = new Set<string>()
const movement = [
  ['KeyW', 'KeyD', 'KeyS', 'KeyA'],
  ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'],
]
const firing = ['Space', 'Enter']
const controls = new Set([...movement.flat(), ...firing])
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
const renderer = initWebGL()
const harbor = new Harbor(),
  battle = new Battle()
let screen: Screen = 'menu',
  selection = 0,
  musicOn = true,
  muted = false
let entry = { stage: 0, lives: [3], score: 0 },
  game = createGame()
let lastTime = 0,
  elapsed = 0,
  dirty = true,
  menuFrame = 0,
  settledAt = 0

function initWebGL() {
  try {
    const r = new T.WebGLRenderer({ canvas, antialias: true, alpha: false })
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFShadowMap
    return r
  } catch (e) {
    ui.innerHTML =
      '<div class="shade"><article class="panel"><h2>无法开启 3D 画面</h2><p>请启用浏览器硬件加速，并在支持 WebGL 2 的浏览器中重新打开游戏。</p></article></div>'
    throw e
  }
}
function resize() {
  const width = innerWidth,
    height = innerHeight
  renderer.setPixelRatio(Math.min(2, devicePixelRatio, 2160 / Math.max(width, height)))
  renderer.setSize(width, height, false)
  harbor.resize(width, height)
  const header = ui.querySelector('.scorebar'),
    footer = ui.querySelector('.strip'),
    panel = ui.querySelector<HTMLElement>('.enemy-panel')
  if (header && footer && panel) {
    const top = header.getBoundingClientRect().bottom
    const bottom = height - footer.getBoundingClientRect().top
    const room = height - top - bottom
    panel.style.setProperty('--room', `${room * 0.89}px`)
    const margin = Math.min(24, width * 0.02)
    const board = battle.resize(width, height, top, bottom, panel.offsetWidth + margin)
    const x = Math.min(width - margin - panel.offsetWidth, board.right + 2 * margin)
    panel.style.left = `${x}px`
    panel.style.top = `${Math.max(top + 4, Math.min(board.top, height - bottom - panel.offsetHeight - 4))}px`
  }
  dirty = true
}

function syncMusic() {
  audio.music?.setPlaying(screen === 'play' && musicOn && !muted)
}
function show(next: Screen) {
  screen = next
  syncMusic()
  held.clear()
  pressed.clear()
  gamepads.reset()
  if (screen === 'play' || screen === 'menu') lostPads = []
  if (screen === 'menu' && !gamepads.assigned[0] && gamepads.assigned[1]) gamepads.swap()
  elapsed = 0
  lastTime = 0
  const inMenu = ['menu', 'guide', 'brief'].includes(screen)
  ui.innerHTML =
    (inMenu ? menu(muted, selection, musicOn) : hud(game, muted, musicOn)) +
    dialog(screen, game, selection + 1)
  refreshPadHints()
  if (!inMenu) updateHUD(game, battle.danger)
  if (ui.querySelector('.shade')) {
    ui.firstElementChild!.setAttribute('inert', '')
    ui.querySelector<HTMLButtonElement>('.choice')?.focus({ preventScroll: true })
  }
  resize()
}
function start() {
  game = createGame(entry.stage, entry.lives, entry.score)
  battle.reset(game)
  audio.music?.startStage(game.stage)
  show('play')
  audio.play('warning')
}
function select(index: number) {
  if (selection !== index) audio.play('select')
  selection = index
  ui.querySelectorAll('.menu-action').forEach((btn, n) => btn.classList.toggle('selected', n === index))
}
function refreshTools() {
  const bar = ui.querySelector('.tools')!
  const pause = bar.querySelector('[data-action="pause"]')
  bar.innerHTML = tools(muted, musicOn)
  if (pause) bar.append(pause)
}
function act(id: string) {
  audio.unlock()
  if (id === 'sound' || id === 'music') {
    if (id === 'sound') {
      muted = !muted
      audio.setMuted(muted)
    } else musicOn = !musicOn
    syncMusic()
    audio.play('select')
    refreshTools()
    return
  }
  if (id === 'full') {
    const action = document.fullscreenElement
      ? document.exitFullscreen()
      : document.documentElement.requestFullscreen()
    void action.catch(() => refreshTools())
    return
  }
  audio.play('confirm')
  switch (id) {
    case 'swap':
      gamepads.swap()
      lostPads = []
      refreshPadHints()
      if (document.activeElement === document.body) ui.querySelector<HTMLButtonElement>('.choice')?.focus()
      break
    case 'mode0':
    case 'mode1':
      selection = id === 'mode0' ? 0 : 1
      show('brief')
      break
    case 'guide':
      show('guide')
      break
    case 'back':
      show(screen === 'retry' || screen === 'leave' ? 'pause' : 'menu')
      break
    case 'again':
    case 'start':
      entry = { stage: 0, lives: selection ? [3, 3] : [3], score: 0 }
      start()
      break
    case 'next':
      entry = {
        stage: game.stage + 1,
        lives: game.players.map((p) => Math.min(3, p.lives + 1)),
        score: game.score,
      }
      start()
      break
    case 'restart':
      start()
      break
    case 'leave':
    case 'retry':
    case 'pause':
      show(id)
      break
    case 'resume':
      show('play')
      break
    case 'home':
      show('menu')
      break
  }
}

function down(code: string) {
  if (!held.has(code)) {
    held.add(code)
    pressed.delete(code)
    pressed.add(code)
  }
}
function latestDirection(keys: Set<string>, directions: string[]): Dir | null {
  let dir: Dir | null = null
  for (const code of keys) {
    const at = directions.indexOf(code)
    if (at >= 0) dir = at as Dir
  }
  return dir
}
function playerInputs(): Input[] {
  const inputs = movement.map((directions, i) => {
    // A released tap must not override a direction still held on either device.
    const pad = gamepads.read(i)
    const dir = latestDirection(held, directions) ?? pad.dir ?? latestDirection(pressed, directions)
    return { dir, fire: held.has(firing[i]) || pressed.has(firing[i]) || pad.fire }
  })
  pressed.clear()
  return inputs
}

function moveSelection(delta: number) {
  const current = document.activeElement
  if (screen === 'menu') {
    select(1 - selection)
    if (current instanceof HTMLElement) current.blur()
    return
  }
  if (screen === 'guide') {
    const shade = ui.querySelector<HTMLElement>('.shade')!
    shade.scrollBy(0, delta * shade.clientHeight * 0.7)
    return
  }
  const choices = [...ui.querySelectorAll<HTMLButtonElement>('.choice')]
  const i = choices.findIndex((button) => button === current)
  choices[i < 0 ? 0 : (i + choices.length + delta) % choices.length]?.focus()
  audio.play('select')
}
function changeView() {
  battle.overhead = !battle.overhead
  resize()
}
function resultLocked() {
  return screen === 'result' && performance.now() - settledAt < 550
}
function refreshPadHints() {
  updatePadHints(screen, selection + 1, gamepads.numbers, lostPads, padHint)
}
function pollGamepads() {
  if (!canPoll || !focused || document.hidden) return
  let pads: (Gamepad | null)[] = []
  try {
    pads = navigator.getGamepads()
  } catch {
    // A browser or embedding page may restrict access. Keyboard and touch stay live.
    canPoll = false
  }
  const inMenu = screen === 'menu' || screen === 'guide'
  const { action, source, changed, disconnected } = gamepads.poll(pads, inMenu ? 2 : selection + 1)
  const hint = !canPoll
    ? '当前页面无法读取手柄'
    : pads.some((pad) => pad?.connected && pad.mapping !== 'standard')
      ? '仅支持标准映射手柄'
      : ''
  if (inMenu && changed && !gamepads.assigned[0] && gamepads.assigned[1]) gamepads.swap()
  if (changed || hint !== padHint) {
    padHint = hint
    if (screen === 'play' || screen === 'pause') {
      const assigned = gamepads.assigned
      lostPads = [...lostPads, ...disconnected].filter((player) => !assigned[player - 1])
    }
    if (disconnected.length && screen === 'play') {
      show('pause')
      return
    }
    refreshPadHints()
  }
  // Ignore buttons already down when the browser tab regains focus.
  if (syncPads) {
    syncPads = false
    gamepads.reset()
    return
  }
  if (!action) return
  if (screen === 'play') {
    if (action === 'pause') act('pause')
    if (action === 'view') changeView()
  } else if (action === 'up' || action === 'down') {
    moveSelection(action === 'up' ? -1 : 1)
  } else if (action === 'confirm' && !resultLocked()) {
    if (screen === 'menu') {
      // The controller that chooses solo play should drive the tank.
      if (selection === 0 && source === 1) gamepads.swap()
      act('mode' + selection)
    } else {
      const button =
        ui.querySelector<HTMLButtonElement>('.choice:focus') ?? ui.querySelector<HTMLButtonElement>('.choice')
      button?.click()
    }
  } else if (action === 'view' && screen === 'menu') act('guide')
  else if (action === 'swap' && selection && (screen === 'brief' || screen === 'pause')) act('swap')
  else if ((action === 'pause' || action === 'back') && screen === 'pause') act('resume')
  else if (action === 'back' && screen !== 'menu' && screen !== 'result') act('back')
}

// A browser may still require a physical click to enable sound after a controller-only start.
window.addEventListener('pointerdown', () => audio.unlock(), { once: true })
ui.addEventListener('click', (ev) => {
  const action = (ev.target as Element).closest<HTMLButtonElement>('button[data-action]')?.dataset.action
  if (action) act(action)
})
ui.addEventListener('pointerover', (ev) => {
  const item = (ev.target as Element).closest<HTMLButtonElement>('.menu-action')
  if (item && screen === 'menu') select(item.dataset.action === 'mode0' ? 0 : 1)
})
ui.addEventListener('pointerdown', (ev) => {
  const btn = (ev.target as Element).closest<HTMLButtonElement>('[data-key]')
  if (screen === 'play' && btn?.dataset.key) {
    btn.setPointerCapture(ev.pointerId)
    down(btn.dataset.key)
  }
})
ui.addEventListener('lostpointercapture', (ev) => {
  const btn = (ev.target as Element).closest<HTMLButtonElement>('[data-key]')
  if (btn?.dataset.key) held.delete(btn.dataset.key)
})
window.addEventListener('keyup', (e) => held.delete(e.code))
window.addEventListener('keydown', (e) => {
  if (e.metaKey || e.altKey || e.ctrlKey) return
  const code = e.code
  if (e.repeat) {
    if (controls.has(code)) e.preventDefault()
    return
  }
  if (code === 'KeyM' || code === 'KeyN') {
    act(code === 'KeyM' ? 'sound' : 'music')
    return
  }
  if (code === 'Escape') {
    e.preventDefault()
    if (screen === 'play') act('pause')
    else if (screen === 'pause') act('resume')
    else if (screen !== 'menu' && screen !== 'result') act('back')
    return
  }
  if (screen === 'play') {
    if (controls.has(code)) {
      e.preventDefault()
      down(code)
    }
    if (code === 'KeyV') changeView()
    return
  }
  const arrow = code === 'ArrowDown' || code === 'KeyS' ? 1 : code === 'ArrowUp' || code === 'KeyW' ? -1 : 0
  const confirm = code === 'Enter' || code === 'Space'
  if (arrow) {
    e.preventDefault()
    moveSelection(arrow)
  } else if (confirm) {
    // Ignore a shot that would otherwise immediately dismiss the result screen.
    if (resultLocked()) {
      e.preventDefault()
      return
    }
    if (!(document.activeElement instanceof HTMLButtonElement)) {
      e.preventDefault()
      if (screen === 'menu') act('mode' + selection)
      else ui.querySelector<HTMLButtonElement>('.choice')?.click()
    }
  }
})
function loseFocus() {
  syncPads = true
  if (screen === 'play') show('pause')
}
window.addEventListener('blur', () => {
  focused = false
  loseFocus()
})
window.addEventListener('focus', () => {
  focused = true
})
document.addEventListener('visibilitychange', () => {
  if (document.hidden) loseFocus()
})
document.addEventListener('fullscreenchange', () => {
  refreshTools()
  resize()
})
window.addEventListener('resize', resize)
canvas.addEventListener('webglcontextlost', loseFocus)
canvas.addEventListener('webglcontextrestored', resize)

show('menu')
renderer.setAnimationLoop((time) => {
  pollGamepads()
  if (screen === 'menu' || screen === 'guide' || screen === 'brief') {
    if (dirty || (!reducedMotion.matches && time - menuFrame >= 32)) {
      harbor.draw(renderer, time / 1000)
      menuFrame = time
      dirty = false
    }
    return
  }
  if (screen === 'play') {
    if (lastTime) elapsed += Math.min(250, time - lastTime)
    lastTime = time
    while (elapsed >= 1000 / 60) {
      const intermission = !!game.intermission
      step(game, playerInputs())
      if (!!game.intermission !== intermission) audio.music?.intermission(!!game.intermission)
      elapsed -= 1000 / 60
      dirty = true
      for (const e of game.events) {
        battle.effects(e, game.tick)
        audio.play(e.type, e.x)
      }
      if (game.status !== 'playing') {
        settledAt = performance.now()
        audio.play(game.status === 'clear' ? 'win' : 'lose')
        show('result')
        break
      }
    }
  }
  if (dirty) {
    const wasDanger = battle.danger
    battle.draw(renderer, game)
    if (!wasDanger && battle.danger) audio.play('danger')
    updateHUD(game, battle.danger)
    dirty = false
  }
})
