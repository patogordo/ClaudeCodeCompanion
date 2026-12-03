// Presets: um jeito do Companion salvo com nome (volume, brilho, olhos invertidos e as duas cores de brincadeira).
// Sem conta, ficam no localStorage; com conta, no MongoDB. Aplicar manda os comandos de sempre (docs/protocolo.md).
import { brightnessCommand, colorCommand, flipCommand, volumeCommand } from './protocol.ts'

export interface Preset {
  name: string
  vol: number // 0 a 100
  bri: number // 5 a 100
  flip: number // 0 a 3, como no comando flip
  top: string // '#rrggbb', pupila de cima
  bottom: string // '#rrggbb', pupila de baixo
}

export const MAX_PRESETS = 30
export const HEX_COLOR = /^#[0-9a-f]{6}$/i

// flip primeiro (acende a pupila de cima em branco por 2 s), a cor por último, para ficar acesa
export const presetCommands = (p: Preset): string[] => [
  flipCommand(!!(p.flip & 1), !!(p.flip & 2)),
  volumeCommand(p.vol),
  brightnessCommand(p.bri),
  colorCommand(p.top, p.bottom),
]
