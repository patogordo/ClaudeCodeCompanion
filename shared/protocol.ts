// O protocolo do Companion (docs/protocolo.md). Os mesmos UUIDs e estados estão no firmware e na ponte do plugin;
// tests/protocol.test.ts confere.
export const SERVICE_UUID = '5d1e0000-23fd-4dbe-89ca-ba268b36c947'
export const COMMAND_UUID = '5d1e0001-23fd-4dbe-89ca-ba268b36c947'
export const STATUS_UUID = '5d1e0002-23fd-4dbe-89ca-ba268b36c947'

export const STATES = ['idle', 'thinking', 'done', 'question', 'error'] as const
export type State = (typeof STATES)[number]

// `when`: o que faz o plugin mandar cada estado (plugin/hooks/hooks.json)
export const STATE_INFO: Record<State, { label: string; hint: string; when: string }> = {
  idle: {
    label: 'Repouso',
    hint: 'Apagados: o difusor deixa os olhos brancos',
    when: 'A sessão abre ou fecha, ou você dá um toque curto no botão',
  },
  thinking: {
    label: 'Pensando',
    hint: 'Alternando entre amarelo e laranja',
    when: 'Você manda um prompt e a cada ferramenta que o Claude usa',
  },
  done: { label: 'Pronto', hint: 'Verde, com som', when: 'O Claude termina a resposta' },
  question: {
    label: 'Dúvida',
    hint: 'Azul pulsando, com som',
    when: 'O Claude pede permissão, faz uma pergunta ou apresenta um plano',
  },
  error: { label: 'Erro', hint: 'Vermelho, com som', when: 'Um comando falha ou a API dá erro' },
}

export interface Status {
  fw: string
  state: State
  vol: number
  bri: number
  flip: number | null // bit 0: olho esquerdo de ponta-cabeça, bit 1: o direito; null: firmware anterior ao 1.1.0
  bat: number | null // null: sem bateria (só USB)
  mv: number
  i2c: number[]
  net: Net | null // Wi-Fi e internet (firmware 1.5.0 ou mais novo); null: firmware anterior
  rssi: number | null // sinal do Wi-Fi em dBm; null: sem Wi-Fi
  id: string | null // identidade do Companion na internet (hexadecimal, 32 dígitos)
  remind: Remind | null // a risadinha (firmware 1.6.0 ou mais novo); null: firmware anterior
}
export const NETS = ['off', 'wifi', 'mqtt'] as const
export type Net = (typeof NETS)[number]
export const NET_TEXT: Record<Net, string> = {
  off: 'Sem Wi-Fi',
  wifi: 'No Wi-Fi, sem acesso remoto',
  mqtt: 'Na internet: acesso remoto ligado',
}
const DEVICE_ID = /^[0-9a-f]{32}$/
const DEVICE_KEY = /^[0-9a-f]{64}$/

const isInt = (v: unknown, min: number, max: number): v is number =>
  Number.isInteger(v) && (v as number) >= min && (v as number) <= max

// O JSON que vem do Companion passa por aqui antes de ir para a tela
export function parseStatus(text: string): Status | null {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return null
  }
  if (!raw || typeof raw !== 'object') return null
  const { fw, state, vol, bri, flip, bat, mv, i2c, net, rssi, id, remind } = raw as Record<string, unknown>
  if (typeof fw !== 'string' || !STATES.includes(state as State)) return null
  if (!isInt(vol, 0, 100) || !isInt(bri, 0, 100) || !isInt(bat, -1, 100) || !isInt(mv, 0, 10_000)) return null
  if (flip !== undefined && !isInt(flip, 0, 3)) return null
  if (!Array.isArray(i2c) || !i2c.every(a => isInt(a, 0, 127))) return null
  if (net !== undefined && !NETS.includes(net as Net)) return null
  if (rssi !== undefined && !isInt(rssi, -127, 0)) return null
  if (id !== undefined && !(typeof id === 'string' && DEVICE_ID.test(id))) return null
  const r = remind as unknown[] | undefined
  if (r !== undefined && !(Array.isArray(r) && r.length === 2 && isInt(r[0], 1, 60) && isInt(r[1], 0, 10))) return null
  return {
    fw,
    state: state as State,
    vol,
    bri,
    flip: flip === undefined ? null : (flip as number),
    bat: bat < 0 ? null : bat,
    mv,
    i2c,
    net: net === undefined ? null : (net as Net),
    rssi: net === undefined || net === 'off' ? null : (rssi as number),
    id: id === undefined ? null : (id as string),
    remind: r === undefined ? null : { min: r[0] as number, times: r[1] as number },
  }
}

// Depois do pair, o status local (USB ou BLE) traz a chave por 10 s: é com ela que o servidor assina os comandos
export function parsePair(text: string): { id: string; key: string } | null {
  try {
    const { id, key } = JSON.parse(text) as Record<string, unknown>
    return typeof id === 'string' && DEVICE_ID.test(id) && typeof key === 'string' && DEVICE_KEY.test(key)
      ? { id, key }
      : null
  } catch {
    return null
  }
}

// Wi-Fi e broker pela USB ou pelo BLE, um comando de até 31 bytes por vez: cada valor vai no "wifi ssid ..." (ou
// pass, mqtt host/user/pass) e o resto em "wifi + ...", cortado sem partir um caractere; o "wifi on" guarda e conecta
export interface NetSettings {
  ssid: string
  pass: string
  host: string
  user: string
  mpass: string
}
export function netCommands(s: NetSettings): string[] {
  const bytes = (t: string) => new TextEncoder().encode(t).length
  const commands: string[] = []
  const fields: [string, string][] = [
    ['wifi ssid ', s.ssid],
    ['wifi pass ', s.pass],
    ['mqtt host ', s.host],
    ['mqtt user ', s.user],
    ['mqtt pass ', s.mpass],
  ]
  for (const [prefix, value] of fields) {
    let line = prefix
    for (const ch of value) {
      if (bytes(line + ch) > MAX_COMMAND) {
        commands.push(line)
        line = 'wifi + '
      }
      line += ch
    }
    commands.push(line)
  }
  return [...commands, 'wifi on']
}
export const MAX_COMMAND = 31 // bytes por comando

const clamp = (v: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, v)))
export const volumeCommand = (v: number) => `vol ${clamp(v, 0, 100)}`
export const brightnessCommand = (v: number) => `bri ${clamp(v, 5, 100)}`
export const flipCommand = (left: boolean, right: boolean) => `flip ${+left | (+right << 1)}`
// '#ff8800' do <input type="color"> vira 'ff8800'; o firmware lê em hexadecimal
const rrggbb = (c: string) => c.replace('#', '').toLowerCase()
export const colorCommand = (top: string, bottom: string) => `color ${rrggbb(top)} ${rrggbb(bottom)}`

// Cor e animação de cada estado (look), guardadas na flash do Companion. Mesma ordem do enum Anim do firmware (há
// teste): o comando leva o número. A segunda cor só vale no alternar.
export const ANIMS = ['apagado', 'fixo', 'pulsar', 'alternar', 'piscar'] as const
export type Anim = (typeof ANIMS)[number]
export const ANIM_INFO: Record<Anim, string> = {
  apagado: 'Apagado',
  fixo: 'Fixo',
  pulsar: 'Pulsando',
  alternar: 'Alternando',
  piscar: 'Piscando',
}
export interface Look {
  anim: Anim
  a: string // '#rrggbb'
  b: string // '#rrggbb', só no alternar
}
// As de fábrica, como no firmware (DEFAULT_LOOKS): verde e vermelho puros, que no LED saem certos
export const DEFAULT_LOOKS: Record<State, Look> = {
  idle: { anim: 'apagado', a: '#ffffff', b: '#ffffff' },
  thinking: { anim: 'alternar', a: '#ffbe00', b: '#ff4800' },
  done: { anim: 'fixo', a: '#00ff00', b: '#00ff00' },
  question: { anim: 'pulsar', a: '#1e6eff', b: '#1e6eff' },
  error: { anim: 'fixo', a: '#ff0000', b: '#ff0000' },
}
export const lookCommand = (s: State, l: Look) => `look ${s} ${ANIMS.indexOf(l.anim)} ${rrggbb(l.a)} ${rrggbb(l.b)}`
export const lookResetCommand = (s: State) => `look ${s} reset`
export const isDefaultLook = (s: State, l: Look) => lookCommand(s, l) === lookCommand(s, DEFAULT_LOOKS[s])

// O som de cada estado e da risadinha "estou aqui" (sound), guardado na flash do Companion (firmware 1.4.0 ou mais
// novo). Mesma ordem de SLOT_NAMES e SOUNDS no firmware (há teste). Um som é o número de um de fábrica ou uma melodia
// curta no formato das músicas, que vai pelos comandos new e + antes do sound.
export const SOUND_SLOTS = [...STATES, 'here'] as const
export type SoundSlot = (typeof SOUND_SLOTS)[number]
export const SOUND_SLOT_LABEL: Record<SoundSlot, string> = {
  idle: 'Repouso',
  thinking: 'Pensando',
  done: 'Pronto',
  question: 'Dúvida',
  error: 'Erro',
  here: 'Estou aqui (o lembrete)',
}
export const SOUNDS = ['Silêncio', 'Pronto', 'Erro', 'Dúvida', 'Risadinha', 'Bipe', 'Ligar', 'Desligar'] as const
export const SOUND_MAX = 300 // notas da melodia de um estado (firmware 1.7.0; antes, 24); SOUND_MAX no firmware
export type Sound = number | { bpm: number; notes: string }
export const DEFAULT_SOUNDS: Record<SoundSlot, Sound> = {
  idle: 0,
  thinking: 0,
  done: 1,
  question: 3,
  error: 2,
  here: 4,
}
export const soundResetCommand = (s: SoundSlot) => `sound ${s} reset`

// De quanto em quanto tempo a risadinha toca parado em pronto, dúvida ou erro, e quantas vezes (remind, firmware
// 1.6.0). REMIND_DEFAULT_MIN e REMIND_DEFAULT_MAX no firmware (há teste).
export interface Remind {
  min: number // 1 a 60
  times: number // 0 a 10; 0 desliga
}
export const REMIND_DEFAULT: Remind = { min: 2, times: 3 }
export const remindCommand = (r: Remind) => `remind ${r.min} ${r.times}`

// Mesma ordem de SONG_LIST em firmware/songs.h (há teste).
export const SONGS = [
  'Korobeiniki',
  'Ode à Alegria',
  'Für Elise',
  'Parabéns a Você',
  'Brilha, Brilha Estrelinha',
  'Jingle Bells',
  'Frère Jacques',
  'Pequena Serenata Noturna',
  'Quinta Sinfonia',
  'When the Saints',
  'Marcha Nupcial',
  'We are Charlie Kirk',
  "Zelda's Lullaby",
  "Epona's Song",
  "Saria's Song",
  "Sun's Song",
  'Song of Time',
  'Song of Storms',
  'Minuet of Forest',
  'Bolero of Fire',
  'Serenade of Water',
  'Nocturne of Shadow',
  'Requiem of Spirit',
  'Prelude of Light',
  'Meu Amigo Totoro',
  'Sanpo (Totoro)',
  'O Caminho do Vento (Totoro)',
  'Merry-Go-Round of Life (O Castelo Animado)',
  'Always With Me (A Viagem de Chihiro)',
  'Carrying You (O Castelo no Céu)',
  'Princesa Mononoke',
  'Ashitaka e San (Princesa Mononoke)',
  'A Town with an Ocean View (Kiki)',
  'Réquiem de Nausicaä',
]
export const musicCommand = (n: number) => `music ${n}`

export const hex = (address: number) => '0x' + address.toString(16).toUpperCase().padStart(2, '0')
