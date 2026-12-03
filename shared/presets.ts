// Presets: um jeito do Companion salvo com nome (volume, brilho, olhos invertidos, as duas cores de brincadeira e, a
// partir do firmware 1.3.0, a cor e a animação de cada estado; do 1.4.0, o som de cada estado).
// Sem conta, ficam no localStorage; com conta, no MongoDB. Aplicar manda os comandos de sempre (docs/protocolo.md).
import { soundCommands } from './songs.ts'
import {
  SOUND_SLOTS,
  STATES,
  brightnessCommand,
  colorCommand,
  flipCommand,
  lookCommand,
  volumeCommand,
  type Look,
  type Sound,
  type SoundSlot,
  type State,
} from './protocol.ts'

export interface Preset {
  name: string
  vol: number // 0 a 100
  bri: number // 5 a 100
  flip: number // 0 a 3, como no comando flip
  top: string // '#rrggbb', pupila de cima
  bottom: string // '#rrggbb', pupila de baixo
  looks?: Record<State, Look> // presets antigos não têm
  sounds?: Record<SoundSlot, Sound> // nem estes
}

export const MAX_PRESETS = 30
export const HEX_COLOR = /^#[0-9a-f]{6}$/i

// flip primeiro (acende a pupila de cima em branco por 2 s), a cor por último, para ficar acesa
export const presetCommands = (p: Preset): string[] => [
  flipCommand(!!(p.flip & 1), !!(p.flip & 2)),
  volumeCommand(p.vol),
  brightnessCommand(p.bri),
  ...(p.looks ? STATES.map(s => lookCommand(s, p.looks![s])) : []),
  ...(p.sounds ? SOUND_SLOTS.flatMap(s => soundCommands(s, p.sounds![s])) : []),
  colorCommand(p.top, p.bottom),
]
