<script setup lang="ts">
// Suas músicas: o prompt para a IA, colar a resposta, compor no teclado, tocar (as notas vão ao firmware pelos comandos new, + e tune),
// apagar e o backup em JSON. Sem conta, no navegador; com conta, na nuvem (useLibrary).
import { MAX_NOTES, MAX_SONGS, SONG_PROMPT, parseSongs, uploadCommands, type Song } from '#shared/songs'
import { songSchema } from '#shared/library'

const { ready, send } = useCompanion()
const { songs, cloud, save, remove } = useLibrary()
const notice = defineModel<string>('notice', { required: true })

const pasted = ref('')
const sending = ref(false) // uma música por vez: duas misturariam as notas no Companion
const promptOpen = ref(false)
const toDelete = ref<string | null>(null)
const confirmOpen = computed({
  get: () => toDelete.value !== null,
  set: v => {
    if (!v) toDelete.value = null
  },
})

async function run(action: () => Promise<void>, done: string) {
  try {
    await action()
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
    notice.value = 'O navegador não deixou copiar. Abra "Ver o prompt" e copie de lá.'
  }
}

async function addPasted() {
  if (await run(() => save('songs', parseSongs(pasted.value)), 'Música salva.')) pasted.value = ''
}

// Composta no teclado: o mesmo songSchema da biblioteca confere antes de salvar
const composed = ref({ bpm: 120, notes: '' })
const composedName = ref('')
async function saveComposed() {
  const parsed = songSchema.safeParse({ name: composedName.value, ...composed.value })
  if (!parsed.success) {
    notice.value = parsed.error.issues[0]?.message ?? 'Confira o nome e as notas.'
    return
  }
  if (await run(() => save('songs', [parsed.data]), `"${parsed.data.name}" salva.`)) {
    composedName.value = ''
    composed.value = { bpm: 120, notes: '' }
  }
}

async function playSong(song: Song) {
  sending.value = true
  notice.value = `Enviando "${song.name}"…`
  await send(...uploadCommands(song))
  sending.value = false
  notice.value = `"${song.name}" tocando. Um toque no botão do Companion para.`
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
  if (text !== undefined) await run(() => save('songs', parseSongs(text)), 'Backup restaurado.')
}
</script>

<template>
  <div>
    <div v-if="songs.length" class="flex flex-wrap gap-2">
      <span v-for="s in songs" :key="s.name" class="inline-flex max-w-full">
        <button
          type="button"
          class="btn-ghost min-w-0 rounded-r-none"
          :disabled="!ready || sending"
          :title="ready ? `Tocar ${s.name}` : 'Conecte para tocar'"
          @click="playSong(s)"
        >
          <AppIcon name="play" class="size-3.5" /><span class="truncate">{{ s.name }}</span>
        </button>
        <button
          type="button"
          class="btn-ghost w-11 shrink-0 rounded-l-none border-l-0 px-0"
          :aria-label="`Apagar ${s.name}`"
          @click="toDelete = s.name"
        >
          <AppIcon name="trash" class="size-4" />
        </button>
      </span>
    </div>
    <p v-else class="text-body">Nenhuma ainda. Peça a uma IA a melodia que quiser e cole a resposta aqui.</p>

    <ol class="mt-6 grid gap-5">
      <li class="grid grid-cols-[auto_1fr] gap-3">
        <span class="step-num">1</span>
        <div>
          <p>Copie o prompt, cole numa IA e escreva o nome da música no final. Se tiver o MIDI, anexe.</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button type="button" class="btn-ghost" @click="copyPrompt">
              <AppIcon name="copy" class="size-4" /> Copiar o prompt
            </button>
            <button type="button" class="btn-ghost" @click="promptOpen = true">Ver o prompt</button>
          </div>
        </div>
      </li>
      <li class="grid grid-cols-[auto_1fr] gap-3">
        <span class="step-num">2</span>
        <div class="min-w-0">
          <label for="pasted" class="block">Cole a resposta da IA:</label>
          <textarea
            id="pasted"
            v-model="pasted"
            name="song-json"
            rows="4"
            spellcheck="false"
            autocomplete="off"
            class="input mt-2 font-mono text-sm"
            placeholder='{"name": "…", "bpm": 120, "notes": "E5:1 …"}'
          />
          <button type="button" class="btn-primary mt-3" :disabled="!pasted.trim()" @click="addPasted">
            Salvar a música
          </button>
        </div>
      </li>
    </ol>

    <details class="mt-6 rounded-2xl border border-line bg-raised p-4">
      <summary class="flex min-h-11 cursor-pointer items-center font-semibold">Ou componha no teclado</summary>
      <p class="mt-2 text-sm text-body">
        Clique em Gravar e toque: o que você tocar vira notas, até {{ MAX_NOTES }} contando as pausas. Dê um nome e
        salve.
      </p>
      <PianoKeyboard v-model="composed" class="mt-3" :max="MAX_NOTES" />
      <form class="mt-4 flex flex-wrap items-end gap-2" novalidate @submit.prevent="saveComposed">
        <div class="min-w-0 flex-1 basis-48">
          <label class="label" for="composed-name">Nome</label>
          <input id="composed-name" v-model="composedName" class="input" maxlength="60" autocomplete="off" />
        </div>
        <button type="submit" class="btn-primary" :disabled="!composed.notes || !composedName.trim()">
          Salvar a música
        </button>
      </form>
    </details>

    <div class="mt-6 flex flex-wrap items-center gap-2 border-t border-line pt-5">
      <button type="button" class="btn-ghost" :disabled="!songs.length" @click="downloadBackup">
        <AppIcon name="download" class="size-4" /> Baixar backup
      </button>
      <label class="btn-ghost focus-within:outline-3 focus-within:outline-brand">
        <AppIcon name="upload" class="size-4" /> Restaurar backup
        <input type="file" accept=".json,application/json" class="sr-only" @change="restoreBackup" />
      </label>
      <span class="text-sm text-muted">{{ songs.length }} de {{ MAX_SONGS }}</span>
    </div>
    <p class="mt-3 text-sm text-muted">
      {{
        cloud
          ? 'Salvas na sua conta: aparecem em qualquer aparelho em que você entrar.'
          : 'Salvas só neste navegador. Entre numa conta para levar a qualquer aparelho, ou use o backup.'
      }}
      O mesmo nome troca a música que já existe.
    </p>

    <BaseModal
      v-model:open="promptOpen"
      title="O prompt para a IA"
      description="Cole numa IA e escreva o nome da música no final."
    >
      <pre
        class="max-h-[50dvh] overflow-auto rounded-xl border border-line bg-surface p-4 text-sm whitespace-pre-wrap"
        >{{ SONG_PROMPT }}</pre>
      <button type="button" class="btn-primary mt-4 w-full" @click="copyPrompt">
        <AppIcon name="copy" class="size-4" /> Copiar o prompt
      </button>
    </BaseModal>
    <ConfirmDialog
      v-model:open="confirmOpen"
      title="Apagar a música?"
      :text="`“${toDelete}” sai da lista${cloud ? ' da sua conta' : ''}. Se tiver um backup, dá para restaurar.`"
      action="Apagar"
      danger
      @confirm="
        () => {
          const name = toDelete!
          run(() => remove('songs', name), 'Música apagada.')
        }
      "
    />
  </div>
</template>

<style scoped>
.step-num {
  display: flex;
  width: 28px;
  height: 28px;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: var(--surface-2);
  font-size: 13px;
  font-weight: 600;
}
</style>
