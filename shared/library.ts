// Biblioteca da pessoa: suas músicas e seus presets. As mesmas regras valem no navegador (localStorage) e no servidor
// (zod, antes de gravar no MongoDB): os limites vêm de shared/songs.ts e shared/presets.ts.
import { z } from 'zod'
import { HEX_COLOR, MAX_PRESETS, type Preset } from './presets.ts'
import { ANIMS, SOUNDS, SOUND_MAX } from './protocol.ts'
import { MAX_SONGS, songNotes, type Song } from './songs.ts'

export const NAME_MAX = 60

const name = z
  .string()
  .trim()
  .min(1, 'O nome não pode ficar vazio.')
  .max(NAME_MAX, `O nome tem no máximo ${NAME_MAX} letras.`)

export const songSchema = z
  .object({
    name,
    bpm: z.number().min(20, 'O bpm vai de 20 a 400.').max(400, 'O bpm vai de 20 a 400.'),
    notes: z.string().max(6000, 'Notas demais.'),
  })
  .superRefine((song, ctx) => {
    try {
      songNotes(song)
    } catch (e) {
      ctx.addIssue({ code: 'custom', message: `${song.name}: ${(e as Error).message}`, path: ['notes'] })
    }
  })

const int = (min: number, max: number, label: string) =>
  z
    .number()
    .int(`${label} é um número inteiro.`)
    .min(min, `${label} vai de ${min} a ${max}.`)
    .max(max, `${label} vai de ${min} a ${max}.`)
const color = z
  .string()
  .regex(HEX_COLOR, 'A cor é um código como #ff6a00.')
  .transform(c => c.toLowerCase())

const look = z.object({ anim: z.enum(ANIMS), a: color, b: color })
export const looksSchema = z.object({ idle: look, thinking: look, done: look, question: look, error: look })

// O som de um estado: um de fábrica (o número) ou uma melodia curta, conferida como as músicas
const sound = z.union([
  z
    .number()
    .int()
    .min(0)
    .max(SOUNDS.length - 1),
  z.object({ bpm: z.number().min(20).max(400), notes: z.string().max(500) }).superRefine((m, ctx) => {
    try {
      if (songNotes(m).length > SOUND_MAX) throw new Error(`O som de um estado leva até ${SOUND_MAX} notas.`)
    } catch (e) {
      ctx.addIssue({ code: 'custom', message: (e as Error).message })
    }
  }),
])
export const soundsSchema = z.object({
  idle: sound,
  thinking: sound,
  done: sound,
  question: sound,
  error: sound,
  here: sound,
})

export const presetSchema = z.object({
  name,
  vol: int(0, 100, 'O volume'),
  bri: int(5, 100, 'O brilho'),
  flip: int(0, 3, 'O flip'),
  top: color,
  bottom: color,
  looks: looksSchema.optional(),
  sounds: soundsSchema.optional(),
})

export const songsBody = z.object({
  items: z.array(songSchema).min(1).max(MAX_SONGS, `Cabem ${MAX_SONGS} músicas.`),
})
export const presetsBody = z.object({
  items: z.array(presetSchema).min(1).max(MAX_PRESETS, `Cabem ${MAX_PRESETS} presets.`),
})
export const syncBody = z.object({
  songs: z.array(songSchema).max(MAX_SONGS).default([]),
  presets: z.array(presetSchema).max(MAX_PRESETS).default([]),
})

export const LIMITS = { songs: MAX_SONGS, presets: MAX_PRESETS } as const
export type Kind = keyof typeof LIMITS
export interface Library {
  songs: Song[]
  presets: Preset[]
}

// Ao entrar na conta: o que estava no aparelho entra na conta sem duplicar. Nome repetido fica com o da conta, e o que
// passar do limite fica de fora (e é contado, para avisar).
export function joinByName<T extends { name: string }>(account: T[], device: T[], max: number) {
  const names = new Set(account.map(i => i.name))
  const added: T[] = []
  let skipped = 0
  for (const item of device) {
    if (names.has(item.name)) continue
    if (account.length + added.length >= max) {
      skipped++
      continue
    }
    names.add(item.name)
    added.push(item)
  }
  return { items: [...account, ...added], added, skipped }
}

// O mesmo nome troca o que já existe; passou do limite, nada muda
export function upsertByName<T extends { name: string }>(current: T[], incoming: T[], max: number, label: string): T[] {
  const all = [...new Map([...current, ...incoming].map(i => [i.name, i])).values()]
  if (all.length > max) throw new Error(`Cabem ${max} ${label} e ficariam ${all.length}. Apague algum antes.`)
  return all
}

// Lê uma lista salva (localStorage ou backup) e descarta o que não vale
export function parsePresets(text: string): Preset[] {
  const raw: unknown = JSON.parse(text)
  if (!Array.isArray(raw)) throw new Error('Os presets salvos não são uma lista.')
  return raw.map(p => presetSchema.parse(p))
}
