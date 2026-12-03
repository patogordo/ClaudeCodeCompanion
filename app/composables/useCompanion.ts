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
import type { Via } from '~/utils/autoConnect'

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
  noBridge:
    'A ponte não respondeu neste aparelho. Ela roda no computador com o Claude Code e o plugin (ou plugin/bin/companion bridge).',
  bridgeEmpty: 'A ponte está rodando, mas o Companion não respondeu. Ele está ligado?',
  remoteOff: 'O Companion está fora da internet. Ele está ligado e no Wi-Fi?',
}
const VIA_TEXT: Record<Via, string> = { ble: 'pelo Bluetooth', bridge: 'pela ponte', internet: 'pela internet' }
const VIA_KEY = 'companion.via' // o último jeito que conectou, neste navegador
const DEVICE_KEY = 'companion.device' // o último Companion usado pela internet
export interface Device {
  id: string
  name: string
}
const BRIDGE = 'http://localhost:47321' // a ponte do plugin (plugin/bin/companion bridge), em HTTP

const conn = ref<Conn>('idle')
const status = ref<Status | null>(null)
const preview = ref<State>('thinking') // sem conexão, os botões mudam só os olhos da tela
const via = ref<Via | null>(null)
const pending = ref<Via | null>(null) // o jeito que está tentando conectar
const devices = ref<Device[]>([]) // os Companions ligados à conta, para o acesso pela internet
const remoteId = ref('') // o escolhido para conectar pela internet
const remote = ref<Device | null>(null) // o que está conectado pela internet
const autoNote = ref('') // a conexão automática não deu: espera o clique
const hint = ref<Via | null>(null) // o botão do último jeito, em destaque
let autoDone = false // uma tentativa automática por abertura da página
let cancelled = false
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

function start(v: Via) {
  pending.value = v
  autoNote.value = ''
  hint.value = null
  status.value = null
  conn.value = 'connecting'
}

function remember(v: Via) {
  localStorage.setItem(VIA_KEY, v)
  if (v === 'internet') localStorage.setItem(DEVICE_KEY, remote.value!.id)
}

async function connect() {
  start('ble')
  try {
    await attach(await navigator.bluetooth.requestDevice({ filters: [{ services: [SERVICE_UUID] }] }))
  } catch (e) {
    // fechar a janela de escolha do navegador não é erro
    conn.value = (e as DOMException).name === 'NotFoundError' ? 'idle' : 'failed'
  }
}

// Sem clique, o Web Bluetooth só alcança um Companion já permitido (getDevices, que nem todo navegador tem) e só
// depois de vê-lo anunciando
async function knownBle(): Promise<BluetoothDevice | null> {
  const [known] = (await navigator.bluetooth?.getDevices?.().catch(() => [])) ?? []
  return known?.watchAdvertisements ? known : null
}

async function connectKnownBle(known: BluetoothDevice) {
  start('ble')
  const stop = new AbortController()
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(reject, 8000)
      known.addEventListener('advertisementreceived', () => (clearTimeout(timer), resolve()), { once: true })
      known.watchAdvertisements({ signal: stop.signal }).catch(reject)
    })
    stop.abort()
    if (conn.value === 'connecting') await attach(known) // senão, foi cancelado
  } catch {
    stop.abort()
    if (conn.value === 'connecting') conn.value = 'failed'
  }
}

async function attach(d: BluetoothDevice) {
  device = d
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
  remember('ble')
}

// Pela ponte: pergunta o status a cada segundo (a ponte não avisa quando muda) e só dá a conexão por perdida depois de
// 3 perguntas seguidas sem resposta
async function connectBridge() {
  start('bridge')
  misses = 0
  try {
    const s = parseStatus(await (await fetch(`${BRIDGE}/status`)).text())
    if (conn.value !== 'connecting') return // cancelado
    if (!s) {
      conn.value = 'bridgeEmpty'
      return
    }
    via.value = 'bridge'
    show(s)
    conn.value = 'ready'
    remember('bridge')
  } catch {
    if (conn.value === 'connecting') conn.value = 'noBridge'
    return
  }
  void poll('bridge', 1000)
}

// Pergunta o status enquanto a conexão é a mesma; com a aba escondida, não pergunta
async function poll(v: Via, ms: number) {
  while (via.value === v) {
    await new Promise(resolve => setTimeout(resolve, ms))
    if (via.value === v && !document.hidden) await refresh()
  }
}

// Pela internet: o status retido no broker, perguntado a cada 10 s (o plano gratuito do broker conta as mensagens)
async function refreshRemote() {
  try {
    const r = await $fetch<{ online: boolean; status?: Status }>(`/api/devices/${remote.value!.id}/status`)
    if (via.value !== 'internet') return // cancelado ou desconectado enquanto esperava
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
  start('internet')
  misses = 0
  remote.value = d
  via.value = 'internet'
  await refreshRemote()
  if (via.value !== 'internet') return
  if (!status.value) {
    // a API não respondeu
    via.value = null
    conn.value = 'failed'
    return
  }
  conn.value = 'ready'
  remember('internet')
  void poll('internet', 10_000)
}

async function loadDevices() {
  try {
    devices.value = await $fetch<Device[]>('/api/devices')
  } catch {
    devices.value = [] // sem conta
  }
  remoteId.value = pickDevice(devices.value, remoteId.value || localStorage.getItem(DEVICE_KEY))?.id ?? ''
}

// Ao abrir o painel, tenta uma vez o último jeito que conectou (e a internet, se ele falhar). Não deu: fica uma
// mensagem calma e o botão em destaque, sem novas tentativas
async function autoConnect() {
  if (autoDone || via.value || conn.value === 'connecting') return
  autoDone = true
  cancelled = false
  const last = localStorage.getItem(VIA_KEY) as Via | null
  const d = devices.value.find(x => x.id === remoteId.value)
  const ble = last === 'ble' ? await knownBle() : null
  const plan = autoPlan(last, !!d, !!ble)
  hint.value = last === 'ble' && !ble ? 'ble' : null // sem getDevices, o Bluetooth precisa do clique
  for (const v of plan) {
    if (cancelled) return
    if (v === 'ble') await connectKnownBle(ble!)
    if (v === 'bridge') await connectBridge()
    if (v === 'internet') await connectRemote(d!)
    if (via.value) return // conectou
  }
  if (cancelled || !last || !plan.length) return
  conn.value = 'idle' // o erro de uma tentativa automática não aparece
  autoNote.value = `Não conectou automaticamente ${VIA_TEXT[plan[0]!]}. Escolha como conectar.`
  hint.value = last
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

// Também cancela uma tentativa em andamento
function disconnect() {
  cancelled = true
  if (via.value === 'ble' || pending.value === 'ble') {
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
    autoNote.value
      ? autoNote.value
      : ready.value && via.value
        ? `Conectado ${VIA_TEXT[via.value]}${via.value === 'internet' ? ` a ${remote.value?.name}` : ''}`
        : conn.value === 'connecting' && pending.value
          ? `Conectando ${VIA_TEXT[pending.value]}…`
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
    autoConnect,
    devices,
    remoteId,
    hint,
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
