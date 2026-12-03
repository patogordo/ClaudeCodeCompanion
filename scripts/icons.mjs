// Gera os ícones PNG (favicon, PWA, apple-touch-icon e o logo dos e-mails) a partir de public/logo.svg.
// Uso: pnpm icons
import { readFileSync } from 'node:fs'
import sharp from 'sharp'

const svg = readFileSync(new URL('../public/logo.svg', import.meta.url))
const out = name => new URL(`../public/${name}`, import.meta.url).pathname
const BG = '#0b0b0d' // o fundo do próprio logo

for (const [name, size] of [
  ['apple-touch-icon.png', 180],
  ['icon-192.png', 192],
  ['icon-512.png', 512],
]) {
  await sharp(svg, { density: 600 })
    .resize(size, size)
    .flatten({ background: BG })
    .png({ compressionLevel: 9 })
    .toFile(out(name))
}
// Maskable: o logo dentro da área segura (80%) sobre fundo cheio
const inner = await sharp(svg, { density: 600 }).resize(400, 400).png().toBuffer()
await sharp({ create: { width: 512, height: 512, channels: 4, background: BG } })
  .composite([{ input: inner, gravity: 'center' }])
  .png({ compressionLevel: 9 })
  .toFile(out('icon-maskable-512.png'))
// Logo dos e-mails (embutido em cada um, server/utils/mail.ts): 96 px para telas 2x
await sharp(svg, { density: 600 })
  .resize(96, 96)
  .png({ compressionLevel: 9 })
  .toFile(new URL('../server/assets/mail/logo.png', import.meta.url).pathname)
console.log('Ícones gerados em public/ e o logo dos e-mails em server/assets/mail/')
