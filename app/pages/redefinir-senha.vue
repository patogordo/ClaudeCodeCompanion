<script setup lang="ts">
// Senha nova: o link do e-mail ("Esqueci a senha") chega aqui com ?token= (ou ?error= se não vale mais)
useHead({ title: 'Senha nova · Claude Code Companion' })
const route = useRoute()
const token = computed(() => (typeof route.query.token === 'string' ? route.query.token : ''))
const password = ref('')
const busy = ref(false)
const done = ref(false)
const error = ref(route.query.error || !token.value ? authError({ code: 'INVALID_TOKEN' }) : '')

async function save() {
  if (busy.value || !token.value) return
  busy.value = true
  error.value = ''
  try {
    const res = await authClient.resetPassword({ newPassword: password.value, token: token.value })
    if (res.error) error.value = authError(res.error)
    else done.value = true
  } catch {
    error.value = 'Não deu certo. Confira a conexão e tente de novo.'
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="wrap flex justify-center py-10 sm:py-16">
    <div class="w-full max-w-md">
      <h1 class="display text-center text-4xl">Senha nova</h1>
      <div class="card mt-8 p-5 sm:p-6">
        <p v-if="done" class="note text-center" role="status">Senha salva. Já dá para entrar com ela.</p>
        <form v-else-if="token && !route.query.error" class="grid gap-4" @submit.prevent="save">
          <div>
            <label class="label" for="reset-password">Senha nova</label>
            <input
              id="reset-password"
              v-model="password"
              name="new-password"
              class="input"
              type="password"
              autocomplete="new-password"
              minlength="8"
              required
            />
            <p class="mt-1.5 text-xs text-muted">Pelo menos 8 caracteres. As outras sessões da conta são encerradas.</p>
          </div>
          <button type="submit" class="btn-primary w-full" :disabled="busy">
            {{ busy ? 'Salvando…' : 'Salvar a senha' }}
          </button>
        </form>
        <p v-if="error" class="error mt-4 text-center" role="alert">{{ error }}</p>
        <NuxtLink to="/entrar" class="btn-ghost mt-4 w-full">Voltar para entrar</NuxtLink>
      </div>
    </div>
  </div>
</template>
