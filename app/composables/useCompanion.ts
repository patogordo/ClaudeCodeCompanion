// A conexão com o Companion, pelo Web Bluetooth, pela ponte local do plugin (que também alcança o simulador do
// Wokwi) ou pela internet (a API do site, que fala com ele por MQTT). Um estado só para o app inteiro: o painel e o cabeçalho veem a mesma conexão. Os comandos são os mesmos do
// plugin (docs/protocolo.md), e o que vem do Companion passa pelo parseStatus antes de ir para a tela.
import {
  COMMAND_UUID,
  SERVICE_UUID,
  STATUS_UUID,
  parsePair,
  parseStatus,
  type State,
  type Status,
} from '#shared/protocol'

export type Conn =
  'idle' | 'unsupported' | 'connecting' | 'ready' | 'lost' | 'failed' | 'noBridge' | 'bridgeEmpty' | 'remoteOff'
export const CONN_TEXT: Record<Conn, string> = {
  idle: 'Desconectado',
  unsupported:
    'Este navegador não tem Web Bluetooth (use o Chrome ou o Edge). A conexão pela ponte funciona em qualquer um.',
  connecting: 'Conectando…',
  ready: 'Conectado',
  lost: 'A conexão caiu. O Companion está ligado e por perto?',
  failed: 'Não deu para conectar. Ligue o Companion (segure o botão por 1 s) e tente de novo.',
  noBridge: 'Ponte não encontrada. Abra o Claude Code com o plugin, ou rode plugin/bin/companion bridge.',
  bridgeEmpty: 'A ponte está rodando, mas o Companion não respondeu. Ele está ligado?',
  remoteOff: 'O Companion está fora da internet. Ele está ligado e no Wi-Fi?',
}
export interface Device {
  id: string
  name: string
}
const BRIDGE = 'http://localhost:47321' // a ponte do plugin (plugin/bin/companion bridge), em HTTP

const conn = ref<Conn>('idle')
const status = ref<Status | null>(null)
const preview = ref<State>('thinking') // sem conexão, os botões mudam só os olhos da tela
const via = ref<'ble' | 'bridge' | 'internet' | null>(null)
const devices = ref<Device[]>([]) // os Companions ligados à conta, para o acesso pela internet
const remote = ref<Device | null>(null) // o que está conectado pela internet
const volume = ref(60)
const brightness = ref(40)
const hasBluetooth = ref(true)
let sliding = false // não puxa o controle da mão de quem está arrastando
let device: BluetoothDevice | undefined
let commandChar: BluetoothRemoteGATTCharacteristic | undefined
let statusChar: BluetoothRemoteGATTCharacteristic | undefined
let misses = 0

// O Chrome recusa duas operações GATT ao mesmo tempo: tudo passa por esta fila
let queue: Promise<unknown> = Promise.resolve()
function gatt<T>(op: () => Promise<T>): Promise<T> {
  const next = queue.then(op)
  queue = next.catch(() => {})
  return next
}

function show(s: Status) {
  status.value = s
  if (!sliding) {
    volume.value = s.vol
    brightness.value = s.bri
  }
}

function onLost() {
  via.value = null
  status.value = null
  conn.value = 'lost'
}

function missed() {
  if (++misses >= 3) onLost()
}

// No BLE, a notificação só avisa que mudou; o JSON vem inteiro pela leitura, qualquer que seja o MTU
async function refresh() {
  if (via.value === 'internet') return refreshRemote()
  try {
    const text =
      via.value === 'bridge'
        ? await (await fetch(`${BRIDGE}/status`)).text()
        : new TextDecoder().decode(await gatt(() => statusChar!.readValue()))
    const s = parseStatus(text)
    if (s) {
      misses = 0
      show(s)
    } else if (via.value === 'bridge') missed() // a ponte não teve resposta do Companion
  } catch {
    if (via.value === 'bridge') missed() // no BLE, quem cuida é o gattserverdisconnected
  }
}

async function connect() {
  conn.value = 'connecting'
  try {
    device = await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE_UUID] }] })
    device.addEventListener('gattserverdisconnected', onLost)
    const server = await device.gatt!.connect()
    const service = await server.getPrimaryService(SERVICE_UUID)
    commandChar = await service.getCharacteristic(COMMAND_UUID)
    statusChar = await service.getCharacteristic(STATUS_UUID)
    statusChar.addEventListener('characteristicvaluechanged', () => refresh())
    await statusChar.startNotifications()
    via.value = 'ble'
    await refresh()
    conn.value = 'ready'
  } catch (e) {
    // fechar a janela de escolha do navegador não é erro
    conn.value = (e as DOMException).name === 'NotFoundError' ? 'idle' : 'failed'
  }
}

// Pela ponte: pergunta o status a cada segundo (a ponte não avisa quando muda) e só dá a conexão por perdida depois de
// 3 perguntas seguidas sem resposta
async function connectBridge() {
  conn.value = 'connecting'
  misses = 0
  try {
    const s = parseStatus(await (await fetch(`${BRIDGE}/status`)).text())
    if (!s) {
      conn.value = 'bridgeEmpty'
      return
    }
    via.value = 'bridge'
    show(s)
    conn.value = 'ready'
    while (via.value === 'bridge') {
      await new Promise(resolve => setTimeout(resolve, 1000))
      if (via.value === 'bridge') await refresh()
    }
  } catch {
    conn.value = 'noBridge'
  }
}

// Pela internet: o status retido no broker, perguntado a cada 4 s
async function refreshRemote() {
  try {
    const r = await $fetch<{ online: boolean; status?: Status }>(`/api/devices/${remote.value!.id}/status`)
    if (r.online && r.status) {
      misses = 0
      show(r.status)
    } else {
      via.value = null
      status.value = null
      conn.value = 'remoteOff'
    }
  } catch {
    missed()
  }
}

async function connectRemote(d: Device) {
  conn.value = 'connecting'
  misses = 0
  remote.value = d
  via.value = 'internet'
  await refreshRemote()
  if (via.value !== 'internet') return
  conn.value = 'ready'
  while (via.value === 'internet') {
    await new Promise(resolve => setTimeout(resolve, 4000))
    if (via.value === 'internet') await refreshRemote()
  }
}

async function loadDevices() {
  try {
    devices.value = await $fetch<Device[]>('/api/devices')
  } catch {
    devices.value = [] // sem conta
  }
}

// Depois do pair, o status local traz o id e a chave por 10 s: lê uma vez e manda tirar
async function pair(): Promise<{ id: string; key: string } | null> {
  await send('pair')
  const text =
    via.value === 'bridge'
      ? await (await fetch(`${BRIDGE}/status`)).text()
      : new TextDecoder().decode(await gatt(() => statusChar!.readValue()))
  await send('unpair')
  return parsePair(text)
}

function disconnect() {
  if (via.value === 'ble') {
    device?.removeEventListener('gattserverdisconnected', onLost)
    device?.gatt?.disconnect()
  }
  via.value = null
  status.value = null
  conn.value = 'idle'
}

async function send(...texts: string[]) {
  try {
    if (via.value === 'internet') {
      await $fetch(`/api/devices/${remote.value!.id}/command`, { method: 'POST', body: { commands: texts } })
      setTimeout(refresh, 1500) // o Companion publica o status novo em seguida
    } else if (via.value === 'bridge') {
      for (const text of texts) await fetch(`${BRIDGE}/send`, { method: 'POST', body: text })
      await refresh() // mostra na hora, sem esperar a próxima pergunta
    } else if (commandChar) {
      for (const text of texts) await gatt(() => commandChar!.writeValueWithResponse(new TextEncoder().encode(text)))
    }
  } catch {
    // a conexão caiu no meio: quem cuida é o refresh ou o gattserverdisconnected
  }
}

export function useCompanion() {
  if (import.meta.client && !navigator.bluetooth) {
    hasBluetooth.value = false
    if (conn.value === 'idle') conn.value = 'unsupported'
  }
  const ready = computed(() => conn.value === 'ready')
  const face = computed<State | 'off'>(() => (ready.value ? (status.value?.state ?? 'off') : preview.value))
  const battery = computed(() => {
    const s = status.value
    if (!s) return ''
    if (s.bat === null) return 'Sem bateria (USB)'
    const volts = (s.mv / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    return `${s.bat}% · ${volts} V`
  })
  const connText = computed(() =>
    ready.value && via.value === 'bridge'
      ? 'Conectado pela ponte'
      : ready.value && via.value === 'internet'
        ? `Conectado pela internet a ${remote.value?.name}`
        : CONN_TEXT[conn.value],
  )
  return {
    conn,
    connText,
    status,
    preview,
    via,
    volume,
    brightness,
    hasBluetooth,
    ready,
    face,
    battery,
    connect,
    connectBridge,
    connectRemote,
    devices,
    loadDevices,
    pair,
    disconnect,
    send,
    setState(s: State) {
      preview.value = s
      return send(s)
    },
    startSlide() {
      sliding = true
    },
    slid(text: string) {
      sliding = false
      return send(text)
    },
  }
}
