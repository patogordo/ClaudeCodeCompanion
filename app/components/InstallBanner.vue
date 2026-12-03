<script setup lang="ts">
// Convite para instalar o app: botão "Instalar" onde o navegador permite (Chrome, Edge, Android) e o passo a passo no
// iPhone e no iPad. Some se já está instalado ou se a pessoa dispensou.
const { mode, install, dismiss } = usePwa()
const busy = ref(false)

async function onInstall() {
  busy.value = true
  try {
    await install()
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <aside
    v-if="mode"
    class="card relative flex flex-wrap items-center gap-x-4 gap-y-3 p-4 pr-14"
    aria-label="Instalar o app"
  >
    <img src="/icon-192.png" alt="" width="48" height="48" class="size-12 shrink-0 rounded-xl" />
    <div class="min-w-[12rem] flex-1">
      <p class="font-semibold">Tenha o painel na tela inicial</p>
      <p class="text-sm text-muted">
        {{
          mode === 'ios'
            ? 'No Safari, toque em Compartilhar e depois em "Adicionar à Tela de Início".'
            : 'Abre em tela cheia, como um app, e funciona sem internet pelo Bluetooth.'
        }}
      </p>
    </div>
    <button
      v-if="mode === 'prompt'"
      type="button"
      class="btn-primary shrink-0 max-sm:w-full"
      :disabled="busy"
      @click="onInstall"
    >
      <AppIcon name="phone" class="size-4" /> Instalar o app
    </button>
    <button type="button" class="btn-ghost absolute top-2 right-2 size-11 px-0" aria-label="Dispensar" @click="dismiss">
      <AppIcon name="x" class="size-4" />
    </button>
  </aside>
</template>
