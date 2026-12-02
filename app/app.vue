<script setup lang="ts">
// Uma página: conecta ao Companion pelo Web Bluetooth (ou pela ponte local do plugin, que também alcança o simulador),
// mostra o estado (os olhos da tela imitam os de verdade), a bateria e os superpoderes, e ajusta volume e brilho. Os
// comandos são os mesmos do plugin (docs/protocolo.md).
import {
  COMMAND_UUID,
  SERVICE_UUID,
  STATES,
  STATE_INFO,
  SONGS,
  musicCommand,
  STATUS_UUID,
  brightnessCommand,
  colorCommand,
  flipCommand,
  hex,
  parseStatus,
  volumeCommand,
  type State,
  type Status,
} from '#shared/protocol'
import { MAX_SONGS, SONG_PROMPT, mergeSongs, parseSongs, uploadCommands, type Song } from '#shared/songs'

type Conn = 'idle' | 'unsupported' | 'connecting' | 'ready' | 'lost' | 'failed' | 'noBridge' | 'bridgeEmpty'
const CONN_TEXT: Record<Conn, string> = {
  idle: 'Desconectado',
  unsupported:
    'Este navegador não tem Web Bluetooth (use o Chrome ou o Edge), mas a conexão pela ponte funciona em qualquer um.',
  connecting: 'Conectando…',
  ready: 'Conectado',
  lost: 'A conexão caiu. O Companion está ligado e por perto?',
  failed: 'Não deu para conectar. Ligue o Companion (segure o botão por 1 s) e tente de novo.',
  noBridge: 'Ponte não encontrada. Abra o Claude Code com o plugin, ou rode plugin/bin/companion bridge.',
  bridgeEmpty:
    'A ponte está rodando, mas o Companion não respondeu. Ele está ligado? (No simulador, segure o botão por 1 s.)',
}
const BRIDGE = 'http://localhost:47321' // a ponte do plugin (plugin/bin/companion bridge), em HTTP

const conn = ref<Conn>('idle')
const status = ref<Status | null>(null)
const preview = ref<State>('thinking') // sem conexão, os botões mudam só os olhos da tela
const volume = ref(60)
const brightness = ref(40)
let sliding = false // não puxa o controle da mão de quem está arrastando
const { baseURL } = useRuntimeConfig().app
const hasBluetooth = ref(true)
const via = ref<'ble' | 'bridge' | null>(null)
let device: BluetoothDevice | undefined
let commandChar: BluetoothRemoteGATTCharacteristic | undefined
let statusChar: BluetoothRemoteGATTCharacteristic | undefined

const ready = computed(() => conn.value === 'ready')
const face = computed<State | 'off'>(() => (ready.value ? (status.value?.state ?? 'off') : preview.value))
const battery = computed(() => {
  const s = status.value
  if (!s) return ''
  if (s.bat === null) return 'Sem bateria (USB)'
  const volts = (s.mv / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
  return `Bateria ${s.bat}% · ${volts} V`
})

onMounted(() => {
  hasBluetooth.value = !!navigator.bluetooth
  if (!hasBluetooth.value) conn.value = 'unsupported'
  try {
    songs.value = readSongs()
  } catch {
    notice.value = 'Não consegui ler as músicas salvas neste navegador. Elas continuam guardadas, sem alteração.'
  }
})

// O Chrome recusa duas operações GATT ao mesmo tempo: tudo passa por esta fila
let queue: Promise<unknown> = Promise.resolve()
function gatt<T>(op: () => Promise<T>): Promise<T> {
  const next = queue.then(op)
  queue = next.catch(() => {})
  return next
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

// Pela ponte: o portal pergunta o status a cada segundo (a ponte não avisa quando muda) e só dá a conexão por perdida
// depois de 3 perguntas seguidas sem resposta
let misses = 0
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

function onLost() {
  via.value = null
  status.value = null
  conn.value = 'lost'
}

function show(s: Status) {
  status.value = s
  if (!sliding) {
    volume.value = s.vol
    brightness.value = s.bri
  }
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

function missed() {
  if (++misses >= 3) onLost()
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

function setState(s: State) {
  preview.value = s
  send(s)
}

function startSlide() {
  sliding = true
}

function slid(text: string) {
  sliding = false
  send(text)
}

// ---------------- Olhos ----------------
// flip: bit 0 é o olho esquerdo, bit 1 o direito (montados de ponta-cabeça). Vem do status; null no firmware antigo
const flipLeft = computed(() => !!((status.value?.flip ?? 0) & 1))
const flipRight = computed(() => !!((status.value?.flip ?? 0) & 2))
const topColor = ref('#ff6a00')
const bottomColor = ref('#2b6bff')

function setFlip(left: boolean, right: boolean) {
  send(flipCommand(left, right))
}

function powerOff() {
  if (confirm('Desligar o Companion? Para ligar de novo, segure o botão dele por 1 s.')) send('off')
}

// ---------------- Suas músicas ----------------
const SONGS_KEY = 'companion.songs'
const songs = ref<Song[]>([])
const pasted = ref('')
const notice = ref('')
const sending = ref(false) // uma música por vez: duas misturariam as notas no Companion

function readSongs() {
  const saved = localStorage.getItem(SONGS_KEY)
  return saved ? parseSongs(saved) : []
}

// Relê antes de gravar: outra aba pode ter mudado, e o que não dá para ler não é sobrescrito
function changeSongs(change: (current: Song[]) => Song[], done: string) {
  try {
    const next = change(readSongs())
    localStorage.setItem(SONGS_KEY, JSON.stringify(next))
    songs.value = next
    notice.value = done
    return true
  } catch (e) {
    notice.value = (e as Error).message
    return false
  }
}

async function copyPrompt() {
  try {
    await navigator.clipboard.writeText(SONG_PROMPT)
    notice.value = 'Prompt copiado. Cole na IA e escreva o nome da música no final.'
  } catch {
    notice.value = 'O navegador não deixou copiar. Copie pelo texto em "Ver o prompt".'
  }
}

function addPasted() {
  if (changeSongs(current => mergeSongs(current, parseSongs(pasted.value)), 'Música salva.')) pasted.value = ''
}

function removeSong(name: string) {
  if (confirm(`Apagar "${name}"?`)) changeSongs(current => current.filter(s => s.name !== name), 'Música apagada.')
}

async function playSong(song: Song) {
  sending.value = true
  notice.value = `Enviando "${song.name}"…`
  await send(...uploadCommands(song))
  sending.value = false
  notice.value = ''
}

function downloadBackup() {
  const url = URL.createObjectURL(new Blob([JSON.stringify(songs.value, null, 2)], { type: 'application/json' }))
  Object.assign(document.createElement('a'), { href: url, download: 'companion-musicas.json' }).click()
  setTimeout(() => URL.revokeObjectURL(url))
}

async function restoreBackup(event: Event) {
  const input = event.target as HTMLInputElement
  const text = await input.files?.[0]?.text()
  input.value = '' // escolher o mesmo arquivo de novo também conta
  if (text !== undefined) changeSongs(current => mergeSongs(current, parseSongs(text)), 'Backup restaurado.')
}
</script>

<template>
  <main>
    <header class="top">
      <img :src="`${baseURL}logo.svg`" alt="" width="52" height="52" />
      <div>
        <h1>Claude Code Companion</h1>
        <p class="muted">Os olhos do Claude na sua mesa</p>
      </div>
    </header>

    <section class="card hero">
      <!-- o mascote em pixel art: corpo 16×10, olhos de 1×2 com os LEDs atrás de um difusor branco -->
      <svg
        class="clawd"
        :class="face"
        viewBox="-1 -1 18 12"
        role="img"
        :aria-label="`Companion com os olhos ${face === 'off' || face === 'idle' ? 'apagados' : STATE_INFO[face].label.toLowerCase()}`"
      >
        <defs>
          <filter id="glow" x="-300%" y="-150%" width="700%" height="400%">
            <feGaussianBlur stdDeviation="0.35" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <path class="body" d="M2 0h12v4h2v2h-2v2h-1v2h-1v-2h-1v2h-1v-2H6v2H5v-2H4v2H3v-2H2V6H0V4h2z" />
        <rect class="eye" x="4" y="2" width="1" height="2" />
        <rect class="eye" x="11" y="2" width="1" height="2" />
      </svg>
      <p class="state">
        <template v-if="face === 'off'">Olhos apagados</template>
        <template v-else>
          <strong>{{ STATE_INFO[face].label }}</strong>
          <span class="muted"> · {{ STATE_INFO[face].hint }}{{ ready ? '' : ' (prévia)' }}</span>
        </template>
      </p>
      <div class="connect">
        <template v-if="!ready">
          <button :disabled="!hasBluetooth || conn === 'connecting'" @click="connect">Conectar ao Companion</button>
          <button
            class="ghost"
            :disabled="conn === 'connecting'"
            title="Pela ponte do plugin: alcança o simulador do Wokwi e funciona sem Web Bluetooth"
            @click="connectBridge"
          >
            Conectar pela ponte
          </button>
        </template>
        <button v-else class="ghost" @click="disconnect">Desconectar</button>
        <span class="status" :class="conn">{{
          ready && via === 'bridge' ? 'Conectado pela ponte' : CONN_TEXT[conn]
        }}</span>
        <span v-if="battery" class="battery">{{ battery }}</span>
      </div>
    </section>

    <section class="card">
      <h2>Testar os olhos</h2>
      <div class="states">
        <button v-for="s in STATES" :key="s" class="ghost state-btn" :class="{ on: face === s }" @click="setState(s)">
          <span class="dot" :class="s" />{{ STATE_INFO[s].label }}
        </button>
      </div>
      <p v-if="!ready" class="muted hint">Sem conexão, os botões mudam só os olhos da tela.</p>
    </section>

    <section class="card">
      <h2>Som e luz</h2>
      <label class="slider">
        <span>Volume</span>
        <input
          v-model.number="volume"
          type="range"
          min="0"
          max="100"
          :disabled="!ready"
          @input="startSlide"
          @change="slid(volumeCommand(volume))"
        />
        <output>{{ volume }}</output>
      </label>
      <label class="slider">
        <span>Brilho</span>
        <input
          v-model.number="brightness"
          type="range"
          min="5"
          max="100"
          :disabled="!ready"
          @input="startSlide"
          @change="slid(brightnessCommand(brightness))"
        />
        <output>{{ brightness }}</output>
      </label>
      <div class="power-off">
        <button class="danger" :disabled="!ready" @click="powerOff">Desligar o Companion</button>
        <span class="muted">Para ligar, segure o botão dele por 1 s.</span>
      </div>
    </section>

    <section class="card">
      <h2>Corrigir os olhos</h2>
      <p class="muted">
        Cada olho tem duas pupilas, uma em cima da outra. Se um olho foi montado de ponta-cabeça, as animações saem
        invertidas. Ao mudar aqui, a pupila de cima dos dois olhos acende em branco por 2 s: marque o olho em que
        acender a de baixo.
      </p>
      <p v-if="ready && status?.flip === null" class="muted hint">
        Este firmware ({{ status?.fw }}) ainda não corrige os olhos: grave a versão 1.1.0 ou mais nova.
      </p>
      <div v-else class="flips">
        <label
          ><input type="checkbox" :checked="flipLeft" :disabled="!ready" @change="setFlip(!flipLeft, flipRight)" /> Olho
          esquerdo invertido</label
        >
        <label
          ><input type="checkbox" :checked="flipRight" :disabled="!ready" @change="setFlip(flipLeft, !flipRight)" />
          Olho direito invertido</label
        >
        <button class="ghost" :disabled="!ready" @click="setFlip(flipLeft, flipRight)">Testar</button>
      </div>
    </section>

    <section class="card">
      <h2>Cores de brincadeira</h2>
      <p class="muted">
        Uma cor na pupila de cima e outra na de baixo, nos dois olhos. Fica até o próximo estado do Claude Code.
      </p>
      <div class="flips">
        <label><input v-model="topColor" type="color" :disabled="!ready" /> Em cima</label>
        <label><input v-model="bottomColor" type="color" :disabled="!ready" /> Embaixo</label>
        <button :disabled="!ready" @click="send(colorCommand(topColor, bottomColor))">Acender</button>
        <button class="ghost" :disabled="!ready" @click="setState('idle')">Apagar</button>
      </div>
    </section>

    <section class="card">
      <h2>Músicas</h2>
      <p class="muted">Os olhos piscam junto. Um toque no botão do Companion para.</p>
      <div class="songs">
        <button
          v-for="(name, i) in SONGS"
          :key="name"
          class="ghost"
          :disabled="!ready"
          @click="send(musicCommand(i + 1))"
        >
          {{ name }}
        </button>
      </div>
    </section>

    <section class="card">
      <h2>Suas músicas ({{ songs.length }} de {{ MAX_SONGS }})</h2>
      <div v-if="songs.length" class="songs">
        <span v-for="s in songs" :key="s.name" class="song">
          <button class="ghost" :disabled="!ready || sending" @click="playSong(s)">{{ s.name }}</button>
          <button class="ghost" :aria-label="`Apagar ${s.name}`" @click="removeSong(s.name)">×</button>
        </span>
      </div>
      <p v-else class="muted">Peça a uma IA a melodia que quiser e cole a resposta aqui.</p>
      <ol class="steps song-steps">
        <li>
          Copie o prompt, cole numa IA e escreva o nome da música no final. Se tiver o MIDI, anexe.
          <div class="songs">
            <button class="ghost" @click="copyPrompt">Copiar o prompt</button>
          </div>
          <details>
            <summary class="muted">Ver o prompt</summary>
            <pre class="prompt">{{ SONG_PROMPT }}</pre>
          </details>
        </li>
        <li>
          <label for="pasted">Cole a resposta da IA:</label>
          <textarea
            id="pasted"
            v-model="pasted"
            rows="4"
            spellcheck="false"
            placeholder='{"name": "…", "bpm": 120, "notes": "E5:1 …"}'
          />
          <button :disabled="!pasted.trim()" @click="addPasted">Salvar a música</button>
        </li>
      </ol>
      <p class="notice" role="status">{{ notice }}</p>
      <div class="songs">
        <button class="ghost" :disabled="!songs.length" @click="downloadBackup">Baixar backup</button>
        <label class="restore">
          Restaurar backup
          <input type="file" accept=".json,application/json" @change="restoreBackup" />
        </label>
      </div>
      <p class="muted hint">
        As músicas ficam só neste navegador. Para usar em outro dispositivo, baixe o backup e restaure lá; as que já
        estiverem lá continuam, e as de mesmo nome são trocadas.
      </p>
    </section>

    <section class="card">
      <h2>Superpoderes</h2>
      <div class="powers">
        <div>
          <h3>Cabeça</h3>
          <p>
            Três pinos (VLED, dados, GND) que continuam a corrente dos olhos: LEDs endereçáveis ligados ali acendem
            junto. Um chapéu de Natal, uma antena, uma coroa.
          </p>
        </div>
        <div>
          <h3>Costas</h3>
          <p>
            Conector I2C no padrão Qwiic/STEMMA QT (GND, 3V3, SDA no D4, SCL no D5) para sensores e telinhas.
            <span class="muted">
              <template v-if="!status">Conecte para ver o que está ligado.</template>
              <template v-else-if="status.i2c.length">Encontrados: {{ status.i2c.map(hex).join(', ') }}.</template>
              <template v-else>Nada ligado agora.</template>
            </span>
          </p>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>Ligar ao Claude Code</h2>
      <ol class="steps">
        <li>
          Instale o plugin:
          <pre><code>claude plugin marketplace add patogordo/ClaudeCodeCompanion
claude plugin install companion@companion</code></pre>
        </li>
        <li>
          Abra o Claude Code. A ponte Bluetooth sobe sozinha e procura o Companion; no macOS, permita o Bluetooth para o
          terminal na primeira vez.
        </li>
        <li>Os olhos passam a acompanhar o Claude. O portal pode ficar aberto ao mesmo tempo.</li>
      </ol>
      <table>
        <tbody>
          <tr v-for="s in STATES" :key="s">
            <td><span class="dot" :class="s" />{{ STATE_INFO[s].label }}</td>
            <td class="muted">{{ STATE_INFO[s].when }}</td>
          </tr>
        </tbody>
      </table>
    </section>

    <footer class="muted">
      Projeto pessoal, sem fins comerciais e sem relação com a Anthropic. O mascote, Claude e Claude Code são da
      Anthropic; se quiserem a remoção, é só
      <a href="https://github.com/patogordo/ClaudeCodeCompanion/issues">entrar em contato</a>.
      <template v-if="status"> Firmware {{ status.fw }}.</template>
    </footer>
  </main>
</template>

<style>
:root {
  --bg: #111315;
  --surface: #1b1e21;
  --line: #2c3035;
  --text: #e8e6e3;
  --muted: #9aa0a6;
  --brand: #d97757;
  --clawd: #d97757;
  --diffuser: #f4f1ea;
  --ok: #5fc27e;
  --danger: #ff5a5a;
  --yellow: #ffbe00;
  --orange: #ff4800;
  --green: #00e65a;
  --blue: #2f7bff;
  --red: #ff1f1f;
  color-scheme: dark;
}
* {
  box-sizing: border-box;
}
body {
  margin: 0;
  background: var(--bg);
  color: var(--text);
  font:
    16px/1.5 system-ui,
    sans-serif;
}
main {
  max-width: 760px;
  margin: 0 auto;
  padding: 24px 16px 64px;
}
h1 {
  margin: 0;
  font-size: 1.6rem;
}
h2 {
  margin: 0 0 12px;
  font-size: 1.15rem;
}
h3 {
  margin: 0 0 4px;
  font-size: 0.95rem;
  color: var(--brand);
}
p {
  margin: 0;
}
.muted {
  color: var(--muted);
  font-size: 0.9rem;
}
.top {
  display: flex;
  align-items: center;
  gap: 14px;
}
.card {
  background: var(--surface);
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 16px;
  margin-top: 16px;
}
button {
  background: var(--brand);
  color: #1c0f0a;
  border: 0;
  border-radius: 8px;
  padding: 8px 16px;
  font: inherit;
  font-weight: 600;
  cursor: pointer;
}
button:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
button.ghost {
  background: transparent;
  color: var(--text);
  border: 1px solid var(--line);
}
button.danger {
  background: transparent;
  color: var(--danger);
  border: 1px solid var(--danger);
}

/* O mascote: olhos brancos (o difusor) quando apagados, e na cor do estado quando acesos */
.clawd {
  display: block;
  width: min(100%, 340px);
  margin: 8px auto 4px;
  shape-rendering: crispEdges;
}
.clawd .body {
  fill: var(--clawd);
}
.clawd .eye {
  fill: currentColor;
  color: var(--diffuser);
}
.clawd:not(.idle):not(.off) .eye {
  filter: url(#glow);
}
.clawd.thinking .eye {
  animation: think 1.2s ease-in-out infinite;
}
.clawd.done .eye {
  color: var(--green);
}
.clawd.question .eye {
  color: var(--blue);
  animation: pulse 1.6s ease-in-out infinite;
}
.clawd.error .eye {
  color: var(--red);
}
@keyframes think {
  0%,
  100% {
    color: var(--yellow);
  }
  50% {
    color: var(--orange);
  }
}
@keyframes pulse {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 1;
  }
}
@media (prefers-reduced-motion: reduce) {
  .clawd .eye {
    animation: none !important;
  }
}

.state {
  text-align: center;
  margin-bottom: 16px;
}
.connect {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
}
.status.ready {
  color: var(--ok);
}
.status.unsupported,
.status.lost,
.status.failed,
.status.noBridge,
.status.bridgeEmpty {
  color: var(--danger);
}
.battery {
  margin-left: auto;
  font-size: 0.9rem;
}
.states {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.state-btn {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.state-btn.on {
  border-color: var(--brand);
}
.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  margin-right: 8px;
  border-radius: 50%;
  vertical-align: middle;
}
.state-btn .dot {
  margin-right: 0;
}
.dot.idle {
  background: var(--diffuser);
}
.dot.thinking {
  background: linear-gradient(90deg, var(--yellow), var(--orange));
}
.dot.done {
  background: var(--green);
}
.dot.question {
  background: var(--blue);
}
.dot.error {
  background: var(--red);
}
.hint {
  margin-top: 10px;
}
.slider {
  display: grid;
  grid-template-columns: 64px 1fr 36px;
  align-items: center;
  gap: 12px;
  margin-bottom: 8px;
}
.slider input {
  width: 100%;
  accent-color: var(--brand);
}
.slider output {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.flips {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 16px;
  margin-top: 12px;
}
.flips label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.flips input[type='checkbox'] {
  accent-color: var(--brand);
  width: 18px;
  height: 18px;
}
.flips input[type='color'] {
  width: 40px;
  height: 32px;
  padding: 0;
  border: 1px solid var(--line);
  border-radius: 6px;
  background: transparent;
}
.power-off {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-top: 12px;
}
.powers {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 16px;
}
.steps {
  margin: 0 0 16px;
  padding-left: 20px;
}
.steps li + li {
  margin-top: 6px;
}
pre {
  margin: 8px 0;
  padding: 10px 12px;
  background: var(--bg);
  border: 1px solid var(--line);
  border-radius: 8px;
  overflow-x: auto;
  font-size: 0.85rem;
}
table {
  width: 100%;
  border-collapse: collapse;
}
td {
  padding: 8px 0;
  border-top: 1px solid var(--line);
  vertical-align: top;
}
td:first-child {
  white-space: nowrap;
  padding-right: 16px;
}
footer {
  margin-top: 24px;
  text-align: center;
}
footer a {
  color: inherit;
}

.songs {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.song {
  display: inline-flex;
}
.song button:first-child {
  border-radius: 8px 0 0 8px;
}
.song button:last-child {
  border-left: 0;
  border-radius: 0 8px 8px 0;
  padding: 8px 12px;
}
.song-steps {
  margin: 12px 0;
}
.song-steps .songs,
.song-steps details {
  margin-top: 8px;
}
.prompt {
  max-height: 240px;
  white-space: pre-wrap;
}
textarea {
  display: block;
  width: 100%;
  margin: 8px 0;
  padding: 10px 12px;
  background: var(--bg);
  color: var(--text);
  border: 1px solid var(--line);
  border-radius: 8px;
  font:
    0.85rem/1.5 ui-monospace,
    monospace;
  resize: vertical;
}
.notice:not(:empty) {
  margin-bottom: 12px;
}
.restore {
  font-size: 0.9rem;
}
.restore input {
  max-width: 100%;
  font: inherit;
}
</style>
