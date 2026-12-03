<script setup lang="ts">
// Permissão do OAuth: o conector do Claude (ou outro app MCP) pede para mandar nos seus Companions pela internet. O
// Better Auth manda para cá com a consulta assinada; a resposta vai para /api/auth/oauth2/consent, que devolve o
// endereço de volta ao app.
useHead({ title: 'Permitir acesso · Claude Code Companion' })
const busy = ref(false)
const error = ref('')

const { refreshMe } = useMe()
onMounted(async () => {
  if (!(await refreshMe())?.account) location.replace(`/entrar${location.search}`)
})

async function answer(accept: boolean) {
  busy.value = true
  error.value = ''
  try {
    const r = await $fetch<{ url: string }>('/api/auth/oauth2/consent', {
      method: 'POST',
      body: { accept, oauth_query: location.search.slice(1) },
    })
    location.assign(r.url)
  } catch {
    error.value = 'O pedido venceu ou não vale mais. Volte ao app e conecte de novo.'
    busy.value = false
  }
}
</script>

<template>
  <div class="wrap flex justify-center py-10 sm:py-16">
    <div class="w-full max-w-md">
      <div class="text-center">
        <img src="/logo.svg" alt="" width="56" height="56" class="mx-auto size-14 rounded-2xl" />
        <h1 class="display mt-5 text-4xl">Permitir acesso?</h1>
      </div>
      <div class="card mt-8 grid gap-4 p-5 sm:p-6">
        <p class="text-body">
          Um app (como o conector do Claude) quer usar a sua conta para mandar nos seus Companions pela internet: ver o
          status, mudar os olhos, o volume e o brilho, tocar músicas e desligar.
        </p>
        <p class="text-sm text-muted">Ele não vê a sua senha. Para cortar o acesso, tire o conector no app.</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn-ghost" :disabled="busy" @click="answer(false)">Recusar</button>
          <button type="button" class="btn-primary" :disabled="busy" @click="answer(true)">Permitir</button>
        </div>
      </div>
    </div>
  </div>
</template>
