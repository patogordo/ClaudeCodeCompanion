// Gera os ícones (favicon.ico, PWA, apple-touch-icon e o logo dos e-mails) a partir de public/logo.svg.
// Uso: pnpm icons
import { readFileSync, writeFileSync } from 'node:fs'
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
// favicon.ico (quem não lê o <link rel="icon">, como o ícone do conector no Claude): PNGs de 16, 32 e 48 px dentro do ICO
const sizes = [16, 32, 48]
const pngs = await Promise.all(
  sizes.map(size => sharp(svg, { density: 600 }).resize(size, size).png({ compressionLevel: 9 }).toBuffer()),
)
const ico = Buffer.alloc(6 + 16 * sizes.length)
ico.writeUInt16LE(1, 2) // tipo: ícone
ico.writeUInt16LE(sizes.length, 4)
let offset = ico.length
sizes.forEach((size, i) => {
  const e = 6 + 16 * i
  ico.writeUInt8(size, e)
  ico.writeUInt8(size, e + 1)
  ico.writeUInt16LE(1, e + 4) // planos
  ico.writeUInt16LE(32, e + 6) // bits por pixel
  ico.writeUInt32LE(pngs[i].length, e + 8)
  ico.writeUInt32LE(offset, e + 12)
  offset += pngs[i].length
})
writeFileSync(out('favicon.ico'), Buffer.concat([ico, ...pngs]))
// Logo dos e-mails (embutido em cada um, server/utils/mail.ts): 96 px para telas 2x
await sharp(svg, { density: 600 })
  .resize(96, 96)
  .png({ compressionLevel: 9 })
  .toFile(new URL('../server/assets/mail/logo.png', import.meta.url).pathname)
console.log('Ícones gerados em public/ e o logo dos e-mails em server/assets/mail/')
