import type { Game } from './types.ts'
import { levels, STATS } from './levels.ts'
import { icon, type Icon } from './icons.ts'

export function tool(id: string, label: string, symbol: Icon) {
  return `<button class="tool" data-action="${id}" aria-label="${label}" title="${label}">${icon(symbol)}</button>`
}
export function tools(muted: boolean, musicOn: boolean) {
  const full = !!document.fullscreenElement
  return (
    tool('music', musicOn ? '关闭背景音乐 (N)' : '开启背景音乐 (N)', musicOn ? 'music' : 'musicOff') +
    tool('sound', muted ? '开启声音' : '关闭声音', muted ? 'mute' : 'volume') +
    (document.fullscreenEnabled ? tool('full', full ? '退出全屏' : '全屏', full ? 'shrink' : 'expand') : '')
  )
}
export function keys(...labels: string[]) {
  return labels.map((key) => `<kbd>${key}</kbd>`).join(' ')
}
export function menu(muted: boolean, selection: number, musicOn: boolean) {
  return `<section class="menu">
    <header class="mast">
      <div class="brand"><svg class="logo" viewBox="0 0 50 36" fill="currentColor" aria-hidden="true"><path d="M14 15 19 6h16l3 3h11v5H37v2H14ZM8 19h33l4 5-6 8H12l-5-7Zm7 5 2 3h19l2-3Z" fill-rule="evenodd"/><path d="M4 10h9l-2 4H4zm-4 9h6l-1 4H0zm1 9h6l2 4H1z"/></svg><strong>TANK <em>2026</em></strong></div>
      <div class="tools">${tools(muted, musicOn)}</div>
    </header>
    <div class="menu-body">
      <h1>潮港<span>防线</span></h1>
      <div class="kicker"><i class="dashes"></i>HARBOR DEFENSE</div>
      <nav class="actions" aria-label="游戏模式">
        ${['单人作战', '双人合作'].map((name, i) => `<button class="menu-action ${selection === i ? 'selected' : ''}" data-action="mode${i}"><span><b>${icon(i ? 'duo' : 'tank')}${name}</b>${icon('right')}</span></button>`).join('')}
      </nav>
    </div>
    <footer class="foot"><button class="help" data-action="guide">${icon('guide')}作战指南</button>
    <div class="hints" aria-live="polite"></div></footer>
  </section>`
}

export type Screen = 'menu' | 'guide' | 'brief' | 'play' | 'pause' | 'retry' | 'leave' | 'result'
const two = (n: number) => String(n).padStart(2, '0')
function action(id: string, label: string, symbol: Icon, primary = false) {
  return `<button class="choice ${primary ? 'primary' : ''}" data-action="${id}">${icon(symbol)}${label}</button>`
}

function controls(twoPlayers: boolean) {
  return `<div class="controls">
    <div><strong>1P</strong><span>${keys('W', 'A', 'S', 'D')} 移动</span><span>${keys('空格')} 开火</span></div>
    ${twoPlayers ? `<div><strong>2P</strong><span>${keys('↑', '←', '↓', '→')} 移动</span><span>${keys('Enter')} 开火</span></div>` : ''}
  </div><div class="pad-info" aria-live="polite"></div>`
}

// Update only the hints when a device changes. Preserve dialog focus and the running scene.
export function updatePadHints(
  screen: Screen,
  party: number,
  numbers: (number | null)[],
  lost: number[],
  error: string,
) {
  const menuHints = document.querySelector<HTMLElement>('.foot .hints')
  const count = numbers.filter(Boolean).length
  if (menuHints) {
    menuHints.innerHTML = count
      ? `<span class="hint connected">${icon('gamepad')}${count} 只手柄已连接</span><span class="hint">${error || `${keys('Y / △')} 指南`}</span><span class="hint">${keys('A / ×')} 确认</span>`
      : `<span class="hint">${icon('gamepad')}${error || '按手柄任意键连接'}</span><span class="hint">${keys('↑', '↓')} 选择</span><span class="hint">${keys('Enter')} 确认</span>`
  }
  const hudHints = document.querySelector<HTMLElement>('.strip .hints')
  if (hudHints)
    hudHints.innerHTML = numbers[0]
      ? `<span class="hint">${icon('gamepad')} 左摇杆移动</span><span class="hint">${keys('A / ×')} 射击</span><span class="hint">${keys('Start')} 暂停</span>`
      : `<span class="hint">${keys('WASD')} 移动</span><span class="hint">${keys('空格')} 射击</span><span class="hint">${keys('Esc')} 暂停</span>`

  const info = document.querySelector<HTMLElement>('.pad-info')
  if (!info) return
  const guide = screen === 'guide'
  const assignments = numbers
    .slice(0, guide ? 2 : party)
    .map((n, i) => (n ? `手柄 ${n} → ${i + 1}P` : ''))
    .filter(Boolean)
  const notice = lost.length
    ? `<div class="caution">${icon('alert')}${lost.map((n) => n + 'P').join('、')} 手柄断开，可重连或用键盘继续</div>`
    : ''
  if (!assignments.length && screen === 'pause') {
    info.innerHTML = notice
    return
  }
  const swap =
    !guide && party === 2 && assignments.length
      ? `<button data-action="swap">${keys('X / □')} 换位</button>`
      : ''
  const status = [...assignments, error].filter(Boolean).join('　') || '按手柄任意键连接'
  const buttons =
    guide || assignments.length
      ? `<span>左摇杆或十字键移动，按住 A / × 或 RT / R2 连射</span>
    <span>Start 暂停　Y / △ 视角　B / ○ 返回</span>`
      : ''
  info.innerHTML = `${notice}<div class="pad-status"><span class="hint ${assignments.length ? 'connected' : ''}">${icon('gamepad')}${status}</span>${swap}</div>${buttons}`
}

function panel(kicker: string, title: string, content: string, choices: string, close = false) {
  return `<div class="shade"><article class="panel" role="dialog" aria-modal="true" aria-labelledby="heading">
    ${close ? tool('back', '关闭', 'close') : ''}<div class="eyebrow"><i class="dashes"></i>${kicker}</div>
    <h2 id="heading">${title}</h2>${content}<div class="choices">${choices}</div>
  </article></div>`
}

export function dialog(screen: Screen, g: Game, party: number) {
  const cancel = action('back', '取消', 'back')
  switch (screen) {
    case 'guide':
      return panel(
        'FIELD MANUAL',
        '作战指南',
        `${controls(true)}
      <div class="manual">
        <p><b>守住信标塔</b>共 ${levels.length} 关，每关三波。右侧每个图标代表一辆尚未消灭的敌车。基地被击毁或全员零命即失败，我方炮弹也会摧毁基地。</p>
        <p><b>转向即瞄准</b>按住开火键连续射击。敌我炮弹相遇会抵消。砖墙可以分块击穿，钢墩能挡弹，水面只能挡车。</p>
        <p><b>截获补给</b>带星标的敌车会掉落 <strong>S</strong> 护盾或 <strong>»</strong> 速射增压。触碰即可拾取。</p>
        <p><b>快捷操作</b>Esc 暂停或继续，V 切换视角，N 开关背景音乐，M 全部静音或恢复。</p>
      </div>`,
        action('back', '返回主菜单', 'back', true),
        true,
      )
    case 'brief':
      return panel(
        `STAGE 01 / ${levels.length}　 ·　${party === 1 ? '单人作战' : '双人合作'}`,
        levels[0].name,
        `
      <p>守住港口信标塔，消灭来袭的三波敌军。</p>
      ${controls(party === 2)}
      <div class="caution">${icon('alert')}我方炮弹也会摧毁信标塔</div>`,
        action('start', '开始作战', 'play', true) + action('back', '返回', 'back'),
        true,
      )
    case 'pause':
      return panel(
        `STAGE ${two(g.stage + 1)} / ${levels.length}　 ·　${g.level.name}`,
        '作战暂停',
        `<p>第 ${g.wave + 1} 波　 ·　剩余 ${g.remaining} 辆　 ·　得分 ${g.score}</p><div class="pad-info" aria-live="polite"></div>`,
        action('resume', '继续作战', 'play', true) +
          action('retry', '重试本关', 'restart') +
          action('leave', '返回主菜单', 'home'),
      )
    case 'retry':
      return panel(
        'RESTART',
        '重试本关？',
        '<p>恢复本关开始时的生命和得分。</p>',
        action('restart', '确认重试', 'restart', true) + cancel,
      )
    case 'leave':
      return panel(
        'RETURN',
        '退出本局？',
        '<p>返回主菜单后，本次战役的进度将清空。</p>',
        action('home', '确认退出', 'home', true) + cancel,
      )
    case 'result': {
      const win = g.status === 'clear',
        last = g.stage === levels.length - 1
      const earned =
        g.kills.patrol * STATS.patrol.score +
        g.kills.scout * STATS.scout.score +
        g.kills.heavy * STATS.heavy.score
      return panel(
        `STAGE ${two(g.stage + 1)} / ${levels.length}　 ·　${g.level.name}`,
        win ? (last ? '战役胜利' : '关卡胜利') : g.status === 'destroyed' ? '信标塔被毁' : '全员阵亡',
        `<p>巡逻车 × ${g.kills.patrol}　 突击车 × ${g.kills.scout}　 重装车 × ${g.kills.heavy}</p>
        <div class="tally"><span>本关得分 <b>+${earned}</b></span><span>累计得分 <b>${g.score}</b></span></div>`,
        (win
          ? last
            ? action('again', '重新开局', 'restart', true)
            : action('next', `下一关 · ${levels[g.stage + 1].name}`, 'right', true)
          : action('restart', '重试本关', 'restart', true)) + action('home', '返回主菜单', 'home'),
      )
    }
    default:
      return ''
  }
}

export function hud(g: Game, muted: boolean, musicOn: boolean) {
  const rows = Math.ceil(g.level.waves.flat().length / 2)
  return `<section class="hud">
    <header class="scorebar">
      <div class="stage"><em>${two(g.stage + 1)}</em><b>${g.level.name}</b></div>
      <div class="stats">
        <div>波次 <strong id="wave"></strong></div><div>剩余敌军 <strong id="left"></strong></div><div>得分 <strong id="score"></strong></div>
      </div>
      <div class="tools">${tools(muted, musicOn)}${tool('pause', '暂停 (Esc)', 'pause')}</div>
    </header>
    <aside class="enemy-panel" aria-hidden="true" style="--rows:${rows}">
      <b>敌军</b><div id="enemy-icons"></div>
    </aside>
    <div class="strip"><div class="lives" id="p1"></div>
    <div id="notice" aria-live="polite"></div>
    ${g.players.length === 2 ? '<div class="lives" id="p2"></div>' : '<div class="hints"></div>'}
    </div>
    ${g.players.length === 1 ? `<div class="touch"><div class="pad">${['↑', '→', '↓', '←'].map((dir, i) => `<button data-key="${['KeyW', 'KeyD', 'KeyS', 'KeyA'][i]}">${dir}</button>`).join('')}</div><button data-key="Space">${icon('target')}开火</button></div>` : ''}
  </section>`
}

export function updateHUD(g: Game, danger: boolean) {
  const set = (id: string, html: string) => {
    const element = document.getElementById(id)!
    if (element.dataset.value !== html) {
      element.innerHTML = html
      element.dataset.value = html
    }
  }
  set('wave', `${two(g.wave + 1)}<small> / ${two(g.level.waves.length)}</small>`)
  set('left', two(g.remaining))
  const icons = document.getElementById('enemy-icons')!
  const delta = g.remaining - icons.childElementCount
  if (delta > 0) icons.insertAdjacentHTML('beforeend', icon('enemy').repeat(delta))
  while (icons.childElementCount > g.remaining) icons.lastElementChild!.remove()
  set('score', String(g.score).padStart(6, '0'))
  set(
    'notice',
    danger
      ? `${icon('alert')} 信标塔处于射线上`
      : g.intermission
        ? `下一波 · ${Math.ceil(g.intermission / 60)} 秒`
        : '',
  )
  for (const [i, p] of g.players.entries()) {
    const tank = g.tanks.find((t) => t.player === i + 1)
    const condition = !p.lives
      ? '已出局'
      : !tank
        ? p.respawn
          ? `重生 ${Math.ceil(p.respawn / 60)} 秒`
          : '等待安全位置'
        : (tank.shield ? `${icon('shield')} ${Math.ceil(tank.shield / 60)}s` : '') +
          (tank.boost ? `${icon('bolt')} ${Math.ceil(tank.boost / 60)}s` : '')
    set('p' + (i + 1), `<b>${i + 1}P</b>${icon('tank').repeat(p.lives)}<span>${condition}</span>`)
  }
}
