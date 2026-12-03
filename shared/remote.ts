// Comandos pela internet (docs/protocolo.md, "Pela internet"): o servidor só repassa os comandos desta lista, cada um
// assinado com a chave do Companion. Web Crypto, para rodar igual no Node e nos testes.
import { SOUND_SLOTS, STATES } from './protocol.ts'

const states = STATES.join('|')
const REMOTE = [
  new RegExp(`^(${states}|off|new)$`),
  /^(vol|bri|flip|music|tune) \d{1,3}$/,
  /^color [0-9a-f]{6} [0-9a-f]{6}$/,
  new RegExp(`^look (${states}) (reset|\\d( [0-9a-f]{6}){0,2})$`),
  new RegExp(`^sound (${SOUND_SLOTS.join('|')}) (reset|\\d|tune \\d{1,2})$`),
  /^\+( \d{1,5} \d{1,5})+$/,
  /^remind (reset|\d{1,2} \d{1,2})$/,
]
// Nada de wifi, mqtt, pair ou status: a configuração da rede e a chave só pela USB ou pelo BLE (o firmware também recusa)
export const remoteAllowed = (cmd: string) => cmd.length <= 31 && REMOTE.some(r => r.test(cmd))

const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, '0')).join('')

// "<contador> <HMAC> <comando>": HMAC-SHA256 de "<contador> <comando>" com a chave (64 dígitos hexadecimais), os 16
// primeiros bytes em hexadecimal. O firmware confere o HMAC e só aceita contador maior que o último (onMqtt).
export async function signCommand(keyHex: string, counter: number, cmd: string): Promise<string> {
  const raw = new Uint8Array(keyHex.match(/../g)!.map(h => parseInt(h, 16)))
  const key = await crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${counter} ${cmd}`))
  return `${counter} ${hex(mac).slice(0, 32)} ${cmd}`
}
