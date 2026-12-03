<script setup lang="ts">
// O som de cada estado e do lembrete "estou aqui": um de fábrica, silêncio ou uma melodia curta, composta no teclado ou
// copiada de uma música salva. Aplicar manda ao Companion, que guarda na flash (firmware 1.4.0 ou mais novo).
import {
  DEFAULT_SOUNDS,
  REMIND_DEFAULT,
  remindCommand,
  SOUNDS,
  SOUND_MAX,
  SOUND_SLOTS,
  SOUND_SLOT_LABEL,
  soundResetCommand,
  type Sound,
  type SoundSlot,
} from '#shared/protocol'
import { songNotes, soundCommands } from '#shared/songs'
import { masks } from '~/utils/masks'

const sounds = defineModel<Record<SoundSlot, Sound>>({ required: true })
const { ready, send, status } = useCompanion()
const { songs } = useLibrary()
const notice = ref('')
// De quanto em quanto tempo a risadinha toca e quantas vezes; vem do status (firmware 1.6.0 ou mais novo)
const remind = ref({ ...REMIND_DEFAULT })
watch(
  () => status.value?.remind,
  r => r && (remind.value = { ...r }),
  { immediate: true },
)
const remindOk = computed(() => {
  const { min, times } = remind.value
  return Number.isInteger(min) && min >= 1 && min <= 60 && Number.isInteger(times) && times >= 0 && times <= 10
})

async function applyRemind() {
  try {
    await send(remindCommand(remind.value))
    notice.value =
      remind.value.times === 0
        ? 'Lembrete desligado no Companion.'
        : `Lembrete: a cada ${remind.value.min} min, até ${remind.value.times} ${remind.value.times === 1 ? 'vez' : 'vezes'}.`
  } catch (e) {
    notice.value = (e as Error).message
  }
}

const isDefault = (s: SoundSlot) => JSON.stringify(sounds.value[s]) === JSON.stringify(DEFAULT_SOUNDS[s])
// A música salva que está neste som (copiada dela e sem mudanças no teclado)
const songOf = (s: SoundSlot) => {
  const v = sounds.value[s]
  return typeof v === 'number' ? undefined : songs.value.find(x => x.bpm === v.bpm && x.notes === v.notes)
}
const summary = (s: SoundSlot) => {
  const v = sounds.value[s]
  return typeof v === 'number' ? SOUNDS[v] : (songOf(s)?.name ?? 'Melodia sua')
}
// Até o firmware 1.6.0, o som de um estado levava só 24 notas
const oldFirmware = computed(() => {
  const [a = 0, b = 0] = (status.value?.fw ?? '').split('.').map(Number)
  return !!status.value && a * 100 + b < 107
})

// O valor do seletor: um som de fábrica ("3"), uma música salva ("song:Nome") ou a melodia do teclado
const choice = (s: SoundSlot) => {
  const v = sounds.value[s]
  if (typeof v === 'number') return String(v)
  const song = songOf(s)
  return song ? `song:${song.name}` : 'melodia'
}

function pick(s: SoundSlot, event: Event) {
  const select = event.target as HTMLSelectElement
  if (select.value.startsWith('song:')) return useSong(s, select.value.slice(5), select)
  sounds.value[s] = select.value === 'melodia' ? { bpm: 120, notes: '' } : Number(select.value)
}

async function useSong(s: SoundSlot, name: string, select: HTMLSelectElement) {
  const song = songs.value.find(x => x.name === name)
  if (!song) return
  const n = songNotes(song).length
  if (n > SOUND_MAX || (ready.value && oldFirmware.value && n > 24)) {
    notice.value = oldFirmware.value
      ? `"${song.name}" tem ${n} notas; este firmware (${status.value?.fw}) leva até 24 no som de um estado. Grave a versão 1.7.0 ou mais nova.`
      : `"${song.name}" tem ${n} notas; o som de um estado leva até ${SOUND_MAX}.`
    select.value = choice(s)
    return
  }
  sounds.value[s] = { bpm: song.bpm, notes: song.notes }
  if (ready.value) await apply(s)
  else notice.value = `${SOUND_SLOT_LABEL[s]}: "${song.name}" escolhida. Conecte o Companion e toque em Aplicar.`
}

async function apply(s: SoundSlot) {
  try {
    await send(...soundCommands(s, sounds.value[s]))
    notice.value = `${SOUND_SLOT_LABEL[s]}: aplicado no Companion.`
  } catch (e) {
    notice.value = (e as Error).message
  }
}

async function reset(s: SoundSlot) {
  sounds.value = { ...sounds.value, [s]: DEFAULT_SOUNDS[s] }
  if (ready.value) await send(soundResetCommand(s))
  notice.value = `${SOUND_SLOT_LABEL[s]}: de volta ao padrão${ready.value ? ' no Companion' : ''}.`
}
</script>

<template>
  <div>
    <p class="text-sm text-body">
      Escolha um som de fábrica, silêncio, uma das suas músicas ou componha uma melodia no teclado. Aplicar manda ao
      Companion, que guarda mesmo depois de desligar (firmware 1.4.0 ou mais novo). Pronto e erro tocam sempre; os
      outros, só ao entrar no estado.
    </p>
    <p v-if="notice" class="note mt-3" role="status">{{ notice }}</p>
    <ul class="mt-4 grid grid-cols-1 gap-3">
      <li v-for="s in SOUND_SLOTS" :key="s" class="rounded-2xl border border-line bg-raised p-4">
        <h3 class="font-semibold">{{ SOUND_SLOT_LABEL[s] }}</h3>
        <p class="text-sm text-muted">{{ summary(s) }}{{ isDefault(s) ? ' · padrão' : '' }}</p>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <div>
            <label class="label" :for="`sound-${s}`">Som</label>
            <select :id="`sound-${s}`" class="input" :value="choice(s)" @change="pick(s, $event)">
              <optgroup label="De fábrica">
                <option v-for="(name, i) in SOUNDS" :key="name" :value="String(i)">{{ name }}</option>
              </optgroup>
              <optgroup v-if="songs.length" label="Suas músicas">
                <option v-for="song in songs" :key="song.name" :value="`song:${song.name}`">{{ song.name }}</option>
              </optgroup>
              <option value="melodia">Compor no teclado</option>
            </select>
          </div>
        </div>
        <PianoKeyboard
          v-if="choice(s) === 'melodia'"
          :model-value="sounds[s] as { bpm: number; notes: string }"
          @update:model-value="sounds[s] = $event"
          class="mt-3"
          :max="SOUND_MAX"
        />
        <div class="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            class="btn-primary"
            :disabled="!ready || (typeof sounds[s] !== 'number' && !(sounds[s] as { notes: string }).notes)"
            @click="apply(s)"
          >
            Aplicar
          </button>
          <button type="button" class="btn-ghost" :disabled="isDefault(s)" @click="reset(s)">Restaurar padrão</button>
        </div>
        <form v-if="s === 'here'" class="mt-4 border-t border-line pt-4" @submit.prevent="applyRemind">
          <p class="text-sm text-body">
            Parado em pronto, dúvida ou erro, o Companion dá a risadinha de tempos em tempos. 0 vezes desliga.
          </p>
          <p v-if="ready && !status?.remind" class="note mt-2">
            Este firmware ({{ status?.fw }}) toca a cada 2 min, até 3 vezes: grave a versão 1.6.0 ou mais nova para
            mudar.
          </p>
          <div class="mt-3 grid grid-cols-2 gap-3">
            <div>
              <label class="label" for="remind-min">A cada (1 a 60 min)</label>
              <input
                id="remind-min"
                v-model.number="remind.min"
                v-maska="masks.count"
                class="input"
                inputmode="numeric"
                autocomplete="off"
              />
            </div>
            <div>
              <label class="label" for="remind-times">Quantas vezes (0 a 10)</label>
              <input
                id="remind-times"
                v-model.number="remind.times"
                v-maska="masks.count"
                class="input"
                inputmode="numeric"
                autocomplete="off"
              />
            </div>
          </div>
          <button type="submit" class="btn-primary mt-3" :disabled="!ready || !status?.remind || !remindOk">
            Aplicar lembrete
          </button>
        </form>
      </li>
    </ul>
  </div>
</template>
