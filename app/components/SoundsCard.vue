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
const summary = (s: SoundSlot) => {
  const v = sounds.value[s]
  return typeof v === 'number' ? SOUNDS[v] : 'Melodia sua'
}

function pick(s: SoundSlot, value: string) {
  sounds.value[s] = value === 'melodia' ? { bpm: 120, notes: '' } : Number(value)
}

function copySong(s: SoundSlot, event: Event) {
  const select = event.target as HTMLSelectElement
  const song = songs.value.find(x => x.name === select.value)
  select.value = ''
  if (!song) return
  const n = songNotes(song).length
  if (n > SOUND_MAX) {
    notice.value = `"${song.name}" tem ${n} notas; o som de um estado leva até ${SOUND_MAX}. Grave uma no teclado.`
    return
  }
  sounds.value[s] = { bpm: song.bpm, notes: song.notes }
  notice.value = `${SOUND_SLOT_LABEL[s]}: "${song.name}" copiada. Falta aplicar.`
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
      Escolha um som de fábrica, silêncio ou componha uma melodia de até {{ SOUND_MAX }} notas no teclado. Aplicar manda
      ao Companion, que guarda mesmo depois de desligar (firmware 1.4.0 ou mais novo). Pronto e erro tocam sempre; os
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
            <select
              :id="`sound-${s}`"
              class="input"
              :value="typeof sounds[s] === 'number' ? String(sounds[s]) : 'melodia'"
              @change="pick(s, ($event.target as HTMLSelectElement).value)"
            >
              <option v-for="(name, i) in SOUNDS" :key="name" :value="String(i)">{{ name }}</option>
              <option value="melodia">Melodia sua (no teclado)</option>
            </select>
          </div>
          <div v-if="typeof sounds[s] !== 'number' && songs.length">
            <label class="label" :for="`copy-${s}`">Copiar de uma música salva</label>
            <select :id="`copy-${s}`" class="input" value="" @change="copySong(s, $event)">
              <option value="" disabled>Escolha uma</option>
              <option v-for="song in songs" :key="song.name" :value="song.name">{{ song.name }}</option>
            </select>
          </div>
        </div>
        <PianoKeyboard
          v-if="typeof sounds[s] !== 'number'"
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
