const tank =
  '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M4 11 7 5h10l1 2h6v2h-6v2H4Zm-2 1h18l3 3-3 5H4l-4-5Zm3 3 1 2h12l1-2Z"/>'
const symbols = {
  tank,
  enemy:
    '<g fill="currentColor" stroke="none"><rect x="1" y="2" width="4" height="17" rx="1"/><rect x="19" y="2" width="4" height="17" rx="1"/><path d="M6.5 3h11v14h-11z"/><circle cx="12" cy="11" r="4.5" stroke="#142739" stroke-width="1.8"/><path d="M10.5 11h3v12h-3z"/></g>',
  gamepad:
    '<path d="M8 6h8q4 0 5 5l1 5q.4 4-3 2l-3-3H8l-3 3q-3.4 2-3-2l1-5q1-5 5-5Z"/><path d="M6 10.5h4M8 8.5v4m7-1v.2m2.5-2.5v.2"/>',
  duo: `<g transform="translate(7 -2) scale(.72)">${tank}</g><g transform="translate(0 8) scale(.76)">${tank}</g>`,
  right: '<path d="m5 5 7 7-7 7m8-14 7 7-7 7" stroke-width="3"/>',
  play: '<path d="M6 4v16l14-8Z" fill="currentColor"/>',
  pause: '<path d="M8 5v14M16 5v14" stroke-width="4"/>',
  music:
    '<path d="M9 18V6l12-3v12M9 10l12-3"/><g fill="currentColor"><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="18" cy="15" rx="3" ry="2.5"/></g>',
  musicOff:
    '<path d="M9 18v-5m0-7 12-3v12m-7-6 7-2M3 3l18 18"/><ellipse cx="6" cy="18" rx="3" ry="2.5" fill="currentColor"/>',
  volume:
    '<path d="M3 9h4l5-5v16l-5-5H3z" fill="currentColor"/><path d="M16 8a6 6 0 0 1 0 8m3-12a11 11 0 0 1 0 16"/>',
  mute: '<path d="M3 9h4l5-5v16l-5-5H3z" fill="currentColor"/><path d="m16 9 6 6m0-6-6 6"/>',
  expand: '<path d="M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5" stroke-width="2.5"/>',
  shrink: '<path d="M9 4v5H4m16 0h-5V4m0 16v-5h5M4 15h5v5"/>',
  guide: '<path d="M12 6c-3-2-7-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V5c-3-1-7-1-10 1Zm0 0v14"/>',
  back: '<path d="m10 5-7 7 7 7m-7-7h18"/>',
  close: '<path d="m5 5 14 14M5 19 19 5"/>',
  restart: '<path d="M3 4v6h6m-6 0a9 9 0 1 1 1.4 7"/>',
  home: '<path d="m2 11 10-8 10 8m-17-1v11h5v-7h4v7h5V10"/>',
  shield: '<path d="M12 2 3 6v6q0 6 9 10 9-4 9-10V6z"/><path d="m8 12 3 3 5-6"/>',
  bolt: '<path d="M14 2 4 14h7l-1 8 10-12h-7z" fill="currentColor"/>',
  alert: '<path d="M12 3 1.5 21h21zM12 10v4m0 3v.3"/>',
  target: '<circle cx="12" cy="12" r="8"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>',
  flag: '<path d="M5 22V3m0 1q5-3 9 0t7 0v10q-4 2-8 0t-8 0"/>',
  trophy: '<path d="M6 3h12v6a6 6 0 1 1-12 0zM6 5H2v4q0 4 5 4m11-8h4v4q0 4-5 4M12 15v5m-5 1h10"/>',
}
export type Icon = keyof typeof symbols
export function icon(name: Icon) {
  return `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2">${symbols[name]}</svg>`
}
