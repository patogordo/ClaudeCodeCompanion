<script setup lang="ts">
// A cor e a animação de cada estado. A prévia é na tela; Aplicar manda o look ao Companion, que guarda na flash
// (firmware 1.3.0 ou mais novo). Restaurar volta às de fábrica.
import {
  ANIMS,
  ANIM_INFO,
  DEFAULT_LOOKS,
  STATES,
  STATE_INFO,
  isDefaultLook,
  lookCommand,
  lookResetCommand,
  type Look,
  type State,
} from '#shared/protocol'

const looks = defineModel<Record<State, Look>>({ required: true })
const { ready, send, preview } = useCompanion()
const notice = ref('')

// Sem conexão, o rosto grande do painel mostra o estado que está sendo mexido
function showOnScreen(s: State) {
  if (!ready.value) preview.value = s
}

async function apply(s: State) {
  await send(lookCommand(s, looks.value[s]))
  notice.value = `${STATE_INFO[s].label}: aplicado no Companion.`
}

async function reset(s: State) {
  looks.value = { ...looks.value, [s]: { ...DEFAULT_LOOKS[s] } }
  if (ready.value) await send(lookResetCommand(s))
  notice.value = `${STATE_INFO[s].label}: de volta ao padrão${ready.value ? ' no Companion' : ''}.`
}
</script>

<template>
  <div>
    <p class="text-sm text-body">
      Escolha a animação e a cor de cada estado. A prévia aparece na tela; Aplicar manda ao Companion, que guarda mesmo
      depois de desligar (firmware 1.3.0 ou mais novo).
    </p>
    <p v-if="notice" class="note mt-3" role="status">{{ notice }}</p>
    <ul class="mt-4 grid gap-3">
      <li v-for="s in STATES" :key="s" class="rounded-2xl border border-line bg-raised p-4" @focusin="showOnScreen(s)">
        <div class="flex items-center gap-3">
          <div class="w-14 shrink-0 rounded-xl bg-band p-1.5"><CompanionFace :face="s" :look="looks[s]" /></div>
          <div class="min-w-0 flex-1">
            <h3 class="font-semibold">{{ STATE_INFO[s].label }}</h3>
            <p class="text-sm text-muted">
              {{ ANIM_INFO[looks[s].anim] }}{{ isDefaultLook(s, looks[s]) ? ' · padrão' : '' }}
            </p>
          </div>
        </div>
        <div class="mt-3 grid gap-3 sm:grid-cols-3">
          <div>
            <label class="label" :for="`anim-${s}`">Animação</label>
            <select :id="`anim-${s}`" v-model="looks[s].anim" class="input">
              <option v-for="a in ANIMS" :key="a" :value="a">{{ ANIM_INFO[a] }}</option>
            </select>
          </div>
          <ColorField
            v-if="looks[s].anim !== 'apagado'"
            v-model="looks[s].a"
            :label="looks[s].anim === 'alternar' ? 'Primeira cor' : 'Cor'"
          />
          <ColorField v-if="looks[s].anim === 'alternar'" v-model="looks[s].b" label="Segunda cor" />
        </div>
        <div class="mt-3 flex flex-wrap gap-2">
          <button type="button" class="btn-primary" :disabled="!ready" @click="apply(s)">Aplicar</button>
          <button type="button" class="btn-ghost" :disabled="isDefaultLook(s, looks[s])" @click="reset(s)">
            Restaurar padrão
          </button>
        </div>
      </li>
    </ul>
  </div>
</template>
