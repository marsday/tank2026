// Preserve Vite's normal site for preview and make an extra, portable file:// copy.
import { readFileSync, writeFileSync } from 'node:fs'

const dist = new URL('../dist/', import.meta.url)
const read = (file, encoding = 'utf8') => readFileSync(new URL(file, dist), encoding)
const notices = [
  ['Three.js', 'three'],
  ['Barlow Condensed', '@fontsource/barlow-condensed'],
  ['Noto Sans SC', '@fontsource/noto-sans-sc'],
]
  .map(([name, pkg]) => `${name}\n${read(`../node_modules/${pkg}/LICENSE`)}`)
  .join('\n\n')

// Inline modules retain their deferred execution, so the canvas exists at startup.
// Use replacement functions to preserve literal $ sequences in the generated code.
const html = read('index.html')
  .replace(/<script [^>]*src="(\.\/assets\/[^"<>]+\.js)"[^>]*><\/script>/, (_, path) => {
    const js = read(path).replace(/<\/script/gi, '<\\/script')
    return `<script type="module">${js}</script>`
  })
  .replace(/<link [^>]*href="(\.\/assets\/[^"<>]+\.css)"[^>]*>/, (_, path) => {
    const css = read(path)
    if (/url\((?!["']?data:)/i.test(css)) throw Error('Offline stylesheet references an external file')
    return `<style>${css}</style>`
  })
  .replace('href="./tank.svg"', () => `href="data:image/svg+xml;base64,${read('tank.svg', 'base64')}"`)
  .replace('</body>', () => `<script id="third-party-notices" type="text/plain">${notices}</script>\n</body>`)

if (/<(?:script|link)\b[^>]*\b(?:src|href)="(?!data:)/i.test(html)) {
  throw Error('Unbundled script or link in offline copy')
}
writeFileSync(new URL('THIRD_PARTY_NOTICES.txt', dist), notices)
writeFileSync(new URL('潮港防线.html', dist), html)
console.log(`dist/潮港防线.html  ${(Buffer.byteLength(html) / 1024).toFixed(1)} KiB`)
