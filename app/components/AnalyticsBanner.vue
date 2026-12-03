<script setup lang="ts">
// Pergunta, uma vez, se pode medir as visitas com o Google Analytics. Até a resposta, nada do Google carrega.
const { enabled, choice, set } = useAnalytics()
</script>

<template>
  <aside
    v-if="enabled && choice === null"
    class="card fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-2xl flex-wrap items-center gap-3 p-4 shadow-lg"
    aria-label="Estatísticas de visitas"
  >
    <p class="min-w-[14rem] flex-1 text-sm text-body">
      Podemos contar as visitas com o Google Analytics, sem anúncios? Isso usa cookies do Google.
      <NuxtLink to="/privacidade" class="link">Saiba mais</NuxtLink>
    </p>
    <div class="flex gap-2 max-sm:w-full">
      <button type="button" class="btn-ghost max-sm:flex-1" @click="set('nao')">Recusar</button>
      <button type="button" class="btn-primary max-sm:flex-1" @click="set('sim')">Aceitar</button>
    </div>
  </aside>
</template>
