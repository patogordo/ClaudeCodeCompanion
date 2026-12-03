// A conexão com o Companion, pelo Web Bluetooth ou pela ponte local do plugin (que também alcança o simulador do
// Wokwi). Um estado só para o app inteiro: o painel e o cabeçalho veem a mesma conexão. Os comandos são os mesmos do
// plugin (docs/protocolo.md), e o que vem do Companion passa pelo parseStatus antes de ir para a tela.
import { COMMAND_UUID, SERVICE_UUID, STATUS_UUID, parseStatus, type State, type Status } from '#shared/protocol'

export type Conn = 'idle' | 'unsupported' | 'connecting' | 'ready' | 'lost' | 'failed' | 'noBridge' | 'bridgeEmpty'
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
}
const BRIDGE = 'http://localhost:47321' // a ponte do plugin (plugin/bin/companion bridge), em HTTP

const conn = ref<Conn>('idle')
const status = ref<Status | null>(null)
const preview = ref<State>('thinking') // sem conexão, os botões mudam só os olhos da tela
const via = ref<'ble' | 'bridge' | null>(null)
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
    if (via.value === 'bridge') {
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
    ready.value && via.value === 'bridge' ? 'Conectado pela ponte' : CONN_TEXT[conn.value],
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
