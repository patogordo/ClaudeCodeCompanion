import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto'
import mqtt from 'mqtt'
import { parseStatus, type Status } from '#shared/protocol'
import { remoteAllowed, signCommand } from '#shared/remote'

// Acesso pela internet (docs/protocolo.md, "Pela internet"): o Companion ouve companion/<id>/cmd no broker MQTT e
// publica o status retido em companion/<id>/status. Na Vercel não há conexão longa: cada pedido conecta, publica (ou lê
// o status retido) e sai. Variáveis: MQTT_URL (mqtts://host:8883), MQTT_USERNAME e MQTT_PASSWORD.

// A chave de cada Companion fica cifrada no banco (AES-256-GCM, com a chave derivada do BETTER_AUTH_SECRET).
// shortcut: trocar o BETTER_AUTH_SECRET perde as chaves; aí é ligar cada Companion de novo pelo painel.
const secretKey = () => createHash('sha256').update(`companion-devices:${process.env.BETTER_AUTH_SECRET}`).digest()

export function sealKey(key: string): string {
  const iv = randomBytes(12)
  const cipher = createCipheriv('aes-256-gcm', secretKey(), iv)
  const data = Buffer.concat([cipher.update(key, 'utf8'), cipher.final()])
  return [iv, cipher.getAuthTag(), data].map(b => b.toString('base64')).join('.')
}

function openKey(sealed: string): string {
  const [iv, tag, data] = sealed.split('.').map(p => Buffer.from(p, 'base64'))
  const decipher = createDecipheriv('aes-256-gcm', secretKey(), iv!)
  decipher.setAuthTag(tag!)
  return Buffer.concat([decipher.update(data!), decipher.final()]).toString('utf8')
}

export function brokerSettings() {
  const { MQTT_URL, MQTT_USERNAME, MQTT_PASSWORD } = process.env
  if (!MQTT_URL || !MQTT_USERNAME || !MQTT_PASSWORD)
    fail(503, 'O acesso pela internet não está configurado neste servidor.')
  return { url: MQTT_URL, host: new URL(MQTT_URL).hostname, user: MQTT_USERNAME, pass: MQTT_PASSWORD }
}

async function broker() {
  const { url, user, pass } = brokerSettings()
  try {
    return await mqtt.connectAsync(url, {
      username: user,
      password: pass,
      connectTimeout: 5000,
      reconnectPeriod: 0,
      clean: true,
    })
  } catch {
    fail(502, 'Não deu para falar com o servidor MQTT. Tente de novo em instantes.')
  }
}

export async function ownDevice(userId: string, deviceId: string) {
  const device = await cols().devices.findOne({ userId, deviceId })
  if (!device) fail(404, 'Companion não encontrado na sua conta.')
  return device
}

// Assina e publica os comandos, em ordem (QoS 1 numa conexão só). Só passa o que está em remoteAllowed.
export async function sendRemote(userId: string, deviceId: string, commands: string[]) {
  const bad = commands.find(c => !remoteAllowed(c))
  if (bad !== undefined) fail(400, `Comando não permitido pela internet: ${bad.slice(0, 31)}`)
  const device = await ownDevice(userId, deviceId)
  // reserva os contadores de uma vez: dois pedidos ao mesmo tempo nunca repetem um número
  const updated = await cols().devices.findOneAndUpdate(
    { _id: device._id },
    { $inc: { counter: commands.length } },
    { returnDocument: 'after' },
  )
  if (!updated) fail(404, 'Companion não encontrado na sua conta.')
  const key = openKey(updated.key)
  const first = updated.counter - commands.length + 1
  const payloads = await Promise.all(commands.map((c, i) => signCommand(key, first + i, c)))
  const client = await broker()
  try {
    for (const p of payloads) await client.publishAsync(`companion/${deviceId}/cmd`, p, { qos: 1 })
  } finally {
    await client.endAsync().catch(() => {})
  }
}

// O status retido; null se o Companion está fora da internet (ou nunca entrou)
export async function remoteStatus(deviceId: string): Promise<Status | null> {
  const client = await broker()
  try {
    const text = await new Promise<string>(resolve => {
      const timer = setTimeout(() => resolve(''), 3000)
      client.on('message', (_topic, payload) => {
        clearTimeout(timer)
        resolve(payload.toString())
      })
      client.subscribeAsync(`companion/${deviceId}/status`, { qos: 0 }).catch(() => resolve(''))
    })
    return parseStatus(text)
  } finally {
    await client.endAsync().catch(() => {})
  }
}
