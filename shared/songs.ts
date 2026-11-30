// Músicas que a pessoa pede a uma IA (com o SONG_PROMPT) e cola no portal. Ficam no localStorage e viajam num backup
// JSON; o mesmo parseSongs lê a resposta da IA, o backup e o que está salvo.
export interface Song {
  name: string
  bpm: number
  notes: string // 'E5:1 R:0.5 F#5:0.5': nota:duração em tempos
}

export const MAX_SONGS = 50
export const MAX_NOTES = 300 // TUNE_MAX em firmware/firmware.ino (há teste)
const MAX_COMMAND = 31 // bytes por comando (docs/protocolo.md)
const SEMITONE: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }

export const SONG_PROMPT = `Transcreva a melodia principal de uma música para um buzzer que toca uma nota por vez.

De onde tirar a melodia, nesta ordem:
1. Se eu anexei um MIDI, use esse arquivo.
2. Se você consegue navegar e rodar código, procure um MIDI da música e extraia a melodia dele com código.
3. Senão, escreva de memória o trecho que você conhece melhor; pequenas imprecisões não fazem mal. Só peça o MIDI, em vez de responder, se você não conhece a melodia.

Como preparar:
- Use só a melodia (a voz ou o instrumento que a canta). Ignore bateria, baixo e acompanhamento. Se duas notas soarem juntas, fique com a da melodia, quase sempre a mais aguda.
- Escolha o trecho mais reconhecível (o refrão ou o tema), de 10 a 60 segundos, começando e terminando junto com a frase musical.
- No máximo ${MAX_NOTES} itens, contando as pausas.
- Se precisar, mude a melodia inteira de oitava para ela ficar entre C4 e C6. Fora de C3 a C7 não toca.

Formato das notas:
- Cada item é NOTA:DURAÇÃO, separado por espaço. Exemplo: E5:1 F#5:0.5 Bb4:1.5 R:1
- NOTA é a letra de C a B, com # ou b se precisar, e a oitava (C4 é o dó central, A4 é 440 Hz). R é pausa.
- DURAÇÃO é em tempos, com ponto decimal, e a semínima vale 1 (colcheia 0.5, semicolcheia 0.25, tercina de colcheia 0.333). Não use frações como 1/2.
- bpm é quantas semínimas por minuto, no andamento da gravação original.
- Antes de responder, some as durações de cada compasso e confira se fecham.

Responda só com um bloco de código JSON, sem mais nada, exatamente neste formato:
{"name": "Ode à Alegria", "bpm": 120, "notes": "E5:1 E5:1 F5:1 G5:1 G5:1 F5:1 E5:1 D5:1 C5:1 C5:1 D5:1 E5:1 E5:1.5 D5:0.5 D5:2"}

A música que eu quero: `

// [Hz, ms] de cada nota; 0 Hz é pausa
export function songNotes({ bpm, notes }: Song): [number, number][] {
  const items = notes.split(/[\s,|]+/).filter(Boolean)
  if (!items.length) throw new Error('A música não tem notas.')
  if (items.length > MAX_NOTES) throw new Error(`A música tem ${items.length} notas; o máximo é ${MAX_NOTES}.`)
  return items.map(item => {
    const m = item.match(/^(?:R|([A-G])([#b]?)(\d)):(\d*\.?\d+)$/i)
    if (!m) throw new Error(`Não entendi a nota "${item}". O formato é E5:1, F#5:0.5 ou R:1.`)
    const [, letter, accidental, octave, beats] = m
    const ms = Math.round((Number(beats) * 60_000) / bpm)
    // os últimos 20 ms de cada nota são silêncio no firmware
    if (ms < 40 || ms > 15_000) throw new Error(`A duração de "${item}" dá ${ms} ms; vale de 40 a 15000.`)
    if (!letter) return [0, ms]
    const shift = accidental === '#' ? 1 : accidental ? -1 : 0
    const midi = (Number(octave) + 1) * 12 + SEMITONE[letter.toUpperCase()]! + shift
    if (midi < 48 || midi > 96) throw new Error(`A nota "${item}" está fora da faixa de C3 a C7.`)
    return [Math.round(440 * 2 ** ((midi - 69) / 12)), ms]
  })
}

// Uma música ou uma lista delas; aceita texto em volta do JSON (a IA costuma cercar com ```)
export function parseSongs(text: string): Song[] {
  let raw: unknown
  try {
    raw = JSON.parse(text.match(/[[{][\s\S]*[\]}]/)![0])
  } catch {
    throw new Error('Não achei um JSON válido. Copie a resposta inteira da IA, ou peça para ela mandar só o JSON.')
  }
  return (Array.isArray(raw) ? raw : [raw]).map((item: unknown) => {
    const { name, bpm, notes } = (item ?? {}) as Record<string, unknown>
    if (typeof name !== 'string' || !name.trim() || name.trim().length > 60)
      throw new Error('Cada música precisa de um "name" de até 60 letras.')
    const song = { name: name.trim(), bpm: bpm as number, notes: notes as string }
    try {
      if (typeof bpm !== 'number' || !(bpm >= 20 && bpm <= 400)) throw new Error('O "bpm" é um número de 20 a 400.')
      if (typeof notes !== 'string') throw new Error('O "notes" é um texto com as notas.')
      songNotes(song)
    } catch (e) {
      throw new Error(`${song.name}: ${(e as Error).message}`)
    }
    return song
  })
}

// O mesmo nome troca a música que já existe
export function mergeSongs(current: Song[], added: Song[]): Song[] {
  const all = [...new Map([...current, ...added].map(s => [s.name, s])).values()]
  if (all.length > MAX_SONGS)
    throw new Error(`Cabem ${MAX_SONGS} músicas e ficariam ${all.length}. Apague alguma antes.`)
  return all
}

// new limpa, cada + leva as notas que couberem, e tune N só toca se as N chegaram
export function uploadCommands(song: Song): string[] {
  const notes = songNotes(song)
  const commands = ['new']
  let line = '+'
  for (const [hz, ms] of notes) {
    if (`${line} ${hz} ${ms}`.length > MAX_COMMAND) {
      commands.push(line)
      line = '+'
    }
    line += ` ${hz} ${ms}`
  }
  return [...commands, line, `tune ${notes.length}`]
}
