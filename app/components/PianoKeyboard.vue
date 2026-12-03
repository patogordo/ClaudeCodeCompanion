<script setup lang="ts">
// Teclado de duas oitavas (C4 a C6), pelo mouse, pelo toque ou pelo teclado do computador (com o foco nele). Toca no
// navegador em onda quadrada, como o buzzer; Gravar transforma o que foi tocado em notas (playedToNotes) no formato das
// músicas, até `max` itens contando as pausas. Ouvir no Companion manda as notas como uma música (new, + e tune).
import { noteName, playedToNotes, songNotes, uploadCommands, type Played, type Song } from '#shared/songs'

const props = defineProps<{ max: number }>()
const melody = defineModel<Pick<Song, 'bpm' | 'notes'>>({ required: true })
const { ready, send } = useCompanion()

const RECORD_BPM = 120 // a semicolcheia, o passo da gravação, fica em 125 ms
// Duas fileiras, como nos trackers: Z a M a primeira oitava, Q a U a segunda
const CODES =
  'KeyZ KeyS KeyX KeyD KeyC KeyV KeyG KeyB KeyH KeyN KeyJ KeyM KeyQ Digit2 KeyW Digit3 KeyE KeyR Digit5 KeyT Digit6 KeyY Digit7 KeyU KeyI'.split(
    ' ',
  )
const PT = [
  'Dó',
  'Dó sustenido',
  'Ré',
  'Ré sustenido',
  'Mi',
  'Fá',
  'Fá sustenido',
  'Sol',
  'Sol sustenido',
  'Lá',
  'Lá sustenido',
  'Si',
]
const keys = CODES.map((code, i) => {
  const midi = 60 + i
  return {
    midi,
    code,
    black: noteName(midi).includes('#'),
    hint: code.replace(/^(Key|Digit)/, ''),
    label: `${PT[midi % 12]} ${Math.floor(midi / 12) - 1}`,
  }
})
const whites = keys.filter(k => !k.black)
const blackAfter = (midi: number) => keys.find(k => k.black && k.midi === midi + 1)

const recording = ref(false)
const pressed = ref<number | null>(null)
const message = ref('')
const count = computed(() => melody.value.notes.split(/\s+/).filter(Boolean).length)
let played: Played[] = []
let start = 0
let held: { midi: number; at: number; osc: OscillatorNode } | null = null
let ctx: AudioContext | undefined
let scheduled: OscillatorNode[] = []

// O firmware toca uma oitava acima (onde o piezo soa mais alto): a prévia faz o mesmo
function tone(hz: number, at?: number, until?: number) {
  ctx ??= new AudioContext()
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'square'
  osc.frequency.value = hz * 2
  gain.gain.value = 0.04
  osc.connect(gain).connect(ctx.destination)
  osc.start(at)
  if (until !== undefined) osc.stop(until)
  return osc
}

function down(midi: number) {
  if (held) up()
  pressed.value = midi
  held = { midi, at: performance.now(), osc: tone(Math.round(440 * 2 ** ((midi - 69) / 12))) }
}

function up() {
  if (!held) return
  held.osc.stop()
  pressed.value = null
  if (recording.value) {
    played.push({ midi: held.midi, at: held.at - start, ms: performance.now() - held.at })
    let notes = playedToNotes(played, RECORD_BPM)
    if (notes.split(' ').length > props.max) {
      played.pop()
      notes = playedToNotes(played, RECORD_BPM)
      recording.value = false
      message.value = `Chegou ao limite de ${props.max} notas, contando as pausas.`
    }
    melody.value = { bpm: RECORD_BPM, notes }
  }
  held = null
}

function record() {
  if (recording.value) {
    recording.value = false
    message.value = played.length ? '' : 'Nada gravado.'
    return
  }
  played = []
  start = performance.now()
  melody.value = { bpm: RECORD_BPM, notes: '' }
  message.value = 'Gravando: toque as teclas e depois clique em Parar.'
  recording.value = true
}

function stopListening() {
  for (const osc of scheduled) osc.stop()
  scheduled = []
}

function listen() {
  stopListening()
  try {
    let t = (ctx ??= new AudioContext()).currentTime + 0.05
    for (const [hz, ms] of songNotes(melody.value)) {
      if (hz) scheduled.push(tone(hz, t, t + ms / 1000 - 0.02)) // como no firmware, 20 ms de silêncio separam as notas
      t += ms / 1000
    }
  } catch (e) {
    message.value = (e as Error).message
  }
}

async function listenOnCompanion() {
  try {
    await send(...uploadCommands(melody.value))
  } catch (e) {
    message.value = (e as Error).message
  }
}

function keyOf(e: KeyboardEvent) {
  const target = (e.target as HTMLElement).dataset.midi
  if ((e.code === 'Space' || e.code === 'Enter') && target) return Number(target)
  return keys.find(k => k.code === e.code)?.midi
}
function onKeydown(e: KeyboardEvent) {
  const midi = keyOf(e)
  if (midi === undefined || e.metaKey || e.ctrlKey || e.altKey) return
  e.preventDefault()
  if (!e.repeat) down(midi)
}
function onKeyup(e: KeyboardEvent) {
  if (held && keyOf(e) === held.midi) up()
}

onBeforeUnmount(() => {
  up()
  stopListening()
  ctx?.close()
})
</script>

<template>
  <div>
    <div
      class="overflow-x-auto rounded-xl border border-line bg-band p-2 focus-visible:outline-3 focus-visible:outline-brand"
      tabindex="0"
      role="group"
      aria-label="Teclado: use o mouse, o toque ou as teclas Z a M e Q a I do computador"
      @keydown="onKeydown"
      @keyup="onKeyup"
    >
      <div class="relative flex w-max select-none">
        <div v-for="w in whites" :key="w.midi" class="relative">
          <button
            type="button"
            class="key white"
            :class="{ on: pressed === w.midi }"
            :data-midi="w.midi"
            :aria-label="w.label"
            tabindex="-1"
            @pointerdown.prevent="down(w.midi)"
            @pointerup="up"
            @pointerleave="pressed === w.midi && up()"
            @pointercancel="up"
          >
            <span v-if="w.midi % 12 === 0" class="block text-[11px] font-semibold">C{{ w.midi / 12 - 1 }}</span>
            <span class="block text-[11px] opacity-60">{{ w.hint }}</span>
          </button>
          <button
            v-if="blackAfter(w.midi)"
            type="button"
            class="key black"
            :class="{ on: pressed === w.midi + 1 }"
            :data-midi="w.midi + 1"
            :aria-label="blackAfter(w.midi)!.label"
            tabindex="-1"
            @pointerdown.prevent="down(w.midi + 1)"
            @pointerup="up"
            @pointerleave="pressed === w.midi + 1 && up()"
            @pointercancel="up"
          >
            <span class="text-[10px] opacity-70">{{ blackAfter(w.midi)!.hint }}</span>
          </button>
        </div>
      </div>
    </div>
    <div class="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" :class="recording ? 'btn-danger' : 'btn-ghost'" :aria-pressed="recording" @click="record">
        {{ recording ? 'Parar' : 'Gravar' }}
      </button>
      <button type="button" class="btn-ghost" :disabled="!count || recording" @click="listen">
        <AppIcon name="play" class="size-3.5" /> Ouvir
      </button>
      <button type="button" class="btn-ghost" :disabled="!count || recording || !ready" @click="listenOnCompanion">
        Ouvir no Companion
      </button>
      <span class="text-sm text-muted tabular-nums">{{ count }} de {{ max }} notas</span>
    </div>
    <p v-if="message" class="mt-2 text-sm text-body" role="status">{{ message }}</p>
    <p v-if="count" class="mt-2 font-mono text-xs break-words text-muted" translate="no">{{ melody.notes }}</p>
  </div>
</template>

<style scoped>
.key {
  touch-action: pan-x; /* arrastar para o lado rola o teclado; tocar toca */
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  padding-bottom: 6px;
}
.white {
  width: 56px;
  height: 140px;
  margin-right: 2px;
  border-radius: 0 0 8px 8px;
  background: #f7f3ec;
  color: #2a2622;
}
.black {
  position: absolute;
  z-index: 1;
  top: 0;
  right: -23px;
  width: 44px;
  height: 88px;
  border-radius: 0 0 6px 6px;
  background: #24211e;
  color: #fff;
}
.key.on {
  background: var(--brand);
  color: #fff;
}
</style>
