<script setup lang="ts">
// Presets: volume, brilho, olhos invertidos, as duas cores de brincadeira e as cores, animações e sons dos estados,
// salvos com nome. Aplicar manda os comandos ao Companion (presetCommands). Sem conta, no navegador; com conta, na nuvem (useLibrary).
import { MAX_PRESETS, presetCommands, type Preset } from '#shared/presets'
import { presetSchema } from '#shared/library'
import type { Look, Sound, SoundSlot, State } from '#shared/protocol'
import { masks } from '~/utils/masks'

const top = defineModel<string>('top', { required: true })
const bottom = defineModel<string>('bottom', { required: true })
const looks = defineModel<Record<State, Look>>('looks', { required: true })
const sounds = defineModel<Record<SoundSlot, Sound>>('sounds', { required: true })
const notice = defineModel<string>('notice', { required: true })
const { ready, send, volume, brightness, status } = useCompanion()
const { presets, cloud, save, remove } = useLibrary()

const formOpen = ref(false)
const form = reactive({ name: '', vol: '60', bri: '40', left: false, right: false, top: '#ff6a00', bottom: '#2b6bff' })
const formError = ref('')
const saving = ref(false)
const toDelete = ref<string | null>(null)
const confirmOpen = computed({
  get: () => toDelete.value !== null,
  set: v => {
    if (!v) toDelete.value = null
  },
})

// O formulário começa com o que está no Companion (ou na tela) agora
function openForm() {
  const flip = status.value?.flip ?? 0
  Object.assign(form, {
    name: '',
    vol: String(volume.value),
    bri: String(brightness.value),
    left: !!(flip & 1),
    right: !!(flip & 2),
    top: top.value,
    bottom: bottom.value,
  })
  formError.value = ''
  formOpen.value = true
}

async function submit() {
  const parsed = presetSchema.safeParse({
    name: form.name,
    vol: Number(form.vol),
    bri: Number(form.bri),
    flip: +form.left | (+form.right << 1),
    top: form.top,
    bottom: form.bottom,
    looks: looks.value,
    sounds: sounds.value,
  })
  if (!parsed.success) {
    formError.value = parsed.error.issues[0]?.message ?? 'Confira os campos.'
    return
  }
  saving.value = true
  try {
    await save('presets', [parsed.data])
    formOpen.value = false
    notice.value = `Preset "${parsed.data.name}" salvo.`
  } catch (e) {
    formError.value = (e as Error).message
  } finally {
    saving.value = false
  }
}

async function apply(p: Preset) {
  top.value = p.top
  bottom.value = p.bottom
  if (p.looks) looks.value = JSON.parse(JSON.stringify(p.looks)) // uma cópia: mexer no painel não muda o preset
  if (p.sounds) sounds.value = JSON.parse(JSON.stringify(p.sounds))
  await send(...presetCommands(p))
  notice.value = `Preset "${p.name}" aplicado.`
}

async function confirmDelete() {
  const name = toDelete.value!
  try {
    await remove('presets', name)
    notice.value = 'Preset apagado.'
  } catch (e) {
    notice.value = (e as Error).message
  }
}

const flipText = (flip: number) => ['', 'olho esquerdo invertido', 'olho direito invertido', 'os dois invertidos'][flip]
</script>

<template>
  <div>
    <ul v-if="presets.length" class="grid gap-3 sm:grid-cols-2">
      <li v-for="p in presets" :key="p.name" class="preset rounded-2xl border border-line bg-raised p-4">
        <div class="flex items-start gap-3">
          <span class="flex shrink-0 flex-col overflow-hidden rounded-md border border-line" aria-hidden="true">
            <span class="h-4 w-3" :style="{ background: p.top }" />
            <span class="h-4 w-3" :style="{ background: p.bottom }" />
          </span>
          <div class="min-w-0 flex-1">
            <p class="truncate font-semibold">{{ p.name }}</p>
            <p class="text-sm text-muted">
              Volume {{ p.vol }} · brilho {{ p.bri }}<template v-if="p.flip"> · {{ flipText(p.flip) }}</template
              ><template v-if="p.looks"> · cores dos estados</template
              ><template v-if="p.sounds"> · sons dos estados</template>
            </p>
          </div>
        </div>
        <div class="mt-4 flex gap-2">
          <button type="button" class="btn-primary flex-1" :disabled="!ready" @click="apply(p)">Aplicar</button>
          <button
            type="button"
            class="btn-ghost w-11 px-0"
            :aria-label="`Apagar o preset ${p.name}`"
            @click="toDelete = p.name"
          >
            <AppIcon name="trash" class="size-4" />
          </button>
        </div>
      </li>
    </ul>
    <p v-else class="text-body">
      Guarde o jeito de que você gosta: volume, brilho, olhos invertidos e as cores. Um toque aplica tudo de uma vez.
    </p>
    <div class="mt-5 flex flex-wrap items-center gap-3">
      <button type="button" class="btn-ghost" :disabled="presets.length >= MAX_PRESETS" @click="openForm">
        <AppIcon name="bookmark" class="size-4" /> Salvar um preset
      </button>
      <span class="text-sm text-muted">
        {{ presets.length }} de {{ MAX_PRESETS }} · {{ cloud ? 'na sua conta' : 'neste navegador' }}
      </span>
    </div>

    <BaseModal
      v-model:open="formOpen"
      title="Salvar um preset"
      description="Começa com o que está no Companion agora e leva as cores, animações e sons dos estados do painel."
    >
      <form class="grid gap-4" novalidate @submit.prevent="submit">
        <div>
          <label class="label" for="preset-name">Nome</label>
          <input
            id="preset-name"
            v-model="form.name"
            name="preset-name"
            class="input"
            maxlength="60"
            autocomplete="off"
            placeholder="Noite, escritório…"
            required
            data-autofocus
          />
        </div>
        <div class="grid grid-cols-2 gap-3">
          <div>
            <label class="label" for="preset-vol">Volume (0 a 100)</label>
            <input
              id="preset-vol"
              v-model="form.vol"
              v-maska="masks.percent"
              class="input"
              inputmode="numeric"
              autocomplete="off"
            />
          </div>
          <div>
            <label class="label" for="preset-bri">Brilho (5 a 100)</label>
            <input
              id="preset-bri"
              v-model="form.bri"
              v-maska="masks.percent"
              class="input"
              inputmode="numeric"
              autocomplete="off"
            />
          </div>
        </div>
        <div class="grid grid-cols-2 gap-3">
          <ColorField v-model="form.top" label="Cor de cima" />
          <ColorField v-model="form.bottom" label="Cor de baixo" />
        </div>
        <fieldset class="grid gap-1">
          <legend class="label">Olhos invertidos</legend>
          <label class="flex min-h-11 items-center gap-3"
            ><input v-model="form.left" type="checkbox" class="size-5 accent-brand" /> Olho esquerdo</label
          >
          <label class="flex min-h-11 items-center gap-3"
            ><input v-model="form.right" type="checkbox" class="size-5 accent-brand" /> Olho direito</label
          >
        </fieldset>
        <p v-if="formError" class="error" role="alert">{{ formError }}</p>
        <button type="submit" class="btn-primary" :disabled="saving">
          {{ saving ? 'Salvando…' : 'Salvar o preset' }}
        </button>
      </form>
    </BaseModal>
    <ConfirmDialog
      v-model:open="confirmOpen"
      title="Apagar o preset?"
      :text="`“${toDelete}” sai da lista${cloud ? ' da sua conta' : ''}.`"
      action="Apagar"
      danger
      @confirm="confirmDelete"
    />
  </div>
</template>

<style scoped>
.preset {
  transition: border-color 0.15s ease;
}
.preset:hover {
  border-color: var(--muted);
}
</style>
