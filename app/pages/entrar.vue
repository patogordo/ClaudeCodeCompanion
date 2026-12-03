<script setup lang="ts">
// Entrar ou criar conta (Better Auth): passkey, Google, GitHub ou e-mail e senha. A conta é opcional; ao entrar, as
// músicas e os presets deste navegador vão para ela. `?voltar=` diz para onde ir depois.
useHead({ title: 'Entrar · Claude Code Companion' })
const route = useRoute()
const { me, refreshMe } = useMe()
const tab = ref<'signIn' | 'signUp' | 'forgot'>(route.query.criar ? 'signUp' : 'signIn')
const redirect = computed(() => safeRedirect(route.query.voltar))
// Vindo do OAuth (o conector do Claude): depois de entrar, volta ao authorize com os mesmos parâmetros, sem a assinatura
// que o Better Auth acrescentou ao mandar para cá
const oauthBack = computed(() => {
  if (!route.query.sig || !route.query.client_id) return ''
  const q = new URLSearchParams(location.search)
  for (const k of [...q.keys()]) if (k === 'sig' || k === 'exp' || k.startsWith('ba_')) q.delete(k)
  return `/api/auth/oauth2/authorize?${q}`
})

const name = ref('')
const email = ref('')
const password = ref('')
const busy = ref(false)
const error = ref(route.query.error ? 'Não deu para entrar por esse caminho. Tente de novo.' : '')
const notice = ref(
  route.query.verificado && !route.query.error ? 'E-mail confirmado. Agora entre com a sua senha.' : '',
)
const hasPasskeys = ref(false)

onMounted(async () => {
  hasPasskeys.value = 'PublicKeyCredential' in window
  const current = await refreshMe()
  if (current?.account && oauthBack.value) location.replace(oauthBack.value)
  else if (current?.account) await navigateTo(route.query.voltar ? redirect.value : '/conta', { replace: true })
})

function show(next: typeof tab.value) {
  tab.value = next
  error.value = ''
  notice.value = ''
}

type AuthResult = { error?: { code?: string; status?: number } | null } | undefined | void
async function run(action: () => Promise<AuthResult>): Promise<boolean> {
  if (busy.value) return false
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const res = await action()
    if (res && res.error) error.value = authError(res.error)
    return !res?.error
  } catch {
    error.value = 'Não deu certo. Confira a conexão e tente de novo.'
    return false
  } finally {
    busy.value = false
  }
}

async function signedIn() {
  if (oauthBack.value) return location.assign(oauthBack.value)
  await refreshMe()
  await navigateTo(redirect.value)
}

async function signIn() {
  if (await run(() => authClient.signIn.email({ email: email.value.trim(), password: password.value })))
    await signedIn()
}

async function signUp() {
  const address = email.value.trim()
  const ok = await run(() =>
    authClient.signUp.email({
      email: address,
      password: password.value,
      name: name.value.trim(),
      callbackURL: oauthBack.value
        ? `${route.fullPath}&verificado=1`
        : `/entrar?verificado=1${route.query.voltar ? `&voltar=${encodeURIComponent(redirect.value)}` : ''}`,
    }),
  )
  if (ok) {
    notice.value = `Mandamos um link para ${address}. Abra o e-mail, confirme e depois entre com a sua senha.`
    password.value = ''
  }
}

async function forgot() {
  const ok = await run(() =>
    authClient.requestPasswordReset({ email: email.value.trim(), redirectTo: '/redefinir-senha' }),
  )
  if (ok) notice.value = 'Se esse e-mail tiver conta, chega um link para criar a senha nova em alguns minutos.'
}

async function passkey() {
  if (await run(() => authClient.signIn.passkey())) await signedIn()
}

async function social(provider: 'github' | 'google') {
  await run(() =>
    authClient.signIn.social({ provider, callbackURL: oauthBack.value || redirect.value, errorCallbackURL: '/entrar' }),
  )
}
</script>

<template>
  <div class="wrap flex justify-center py-10 sm:py-16">
    <div class="w-full max-w-md">
      <div class="text-center">
        <img src="/logo.svg" alt="" width="56" height="56" class="mx-auto size-14 rounded-2xl" />
        <h1 class="display mt-5 text-4xl">
          {{ tab === 'signUp' ? 'Criar uma conta' : tab === 'forgot' ? 'Senha nova' : 'Entrar' }}
        </h1>
        <p class="mt-2 text-body">Para guardar suas músicas e presets e usar em qualquer aparelho.</p>
      </div>

      <div class="card mt-8 p-5 sm:p-6">
        <div
          v-if="tab !== 'forgot'"
          class="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-line bg-bg p-1"
          role="tablist"
        >
          <button
            v-for="item in [
              ['signIn', 'Entrar'],
              ['signUp', 'Criar conta'],
            ] as const"
            :key="item[0]"
            type="button"
            role="tab"
            :aria-selected="tab === item[0]"
            class="min-h-10 rounded-lg text-sm font-semibold transition-colors"
            :class="tab === item[0] ? 'bg-raised text-text shadow-sm' : 'text-muted hover:text-text'"
            @click="show(item[0])"
          >
            {{ item[1] }}
          </button>
        </div>

        <template v-if="tab !== 'forgot'">
          <div class="grid gap-2">
            <button
              v-if="tab === 'signIn' && hasPasskeys"
              type="button"
              class="btn-ghost w-full"
              :disabled="busy"
              @click="passkey"
            >
              <AppIcon name="fingerprint" /> Entrar com passkey
            </button>
            <button
              v-if="me?.providers.includes('google')"
              type="button"
              class="btn-ghost w-full"
              :disabled="busy"
              @click="social('google')"
            >
              <AppIcon name="google" /> Continuar com o Google
            </button>
            <button
              v-if="me?.providers.includes('github')"
              type="button"
              class="btn-ghost w-full"
              :disabled="busy"
              @click="social('github')"
            >
              <AppIcon name="github" /> Continuar com o GitHub
            </button>
          </div>
          <p class="my-5 flex items-center gap-3 text-xs text-muted uppercase">
            <span class="h-px flex-1 bg-line" />ou com e-mail<span class="h-px flex-1 bg-line" />
          </p>
        </template>

        <form v-if="tab === 'signIn'" class="grid gap-4" @submit.prevent="signIn">
          <div>
            <label class="label" for="email">E-mail</label>
            <input
              id="email"
              v-model="email"
              name="email"
              class="input"
              type="email"
              inputmode="email"
              autocomplete="username webauthn"
              autocapitalize="off"
              spellcheck="false"
              placeholder="voce@exemplo.com"
              required
            />
          </div>
          <div>
            <div class="flex items-baseline justify-between">
              <label class="label" for="password">Senha</label>
              <button type="button" class="link -my-2 py-2 text-xs" @click="show('forgot')">Esqueci a senha</button>
            </div>
            <input
              id="password"
              v-model="password"
              name="password"
              class="input"
              type="password"
              autocomplete="current-password"
              required
            />
          </div>
          <button type="submit" class="btn-primary w-full" :disabled="busy">{{ busy ? 'Entrando…' : 'Entrar' }}</button>
        </form>

        <form v-else-if="tab === 'signUp'" class="grid gap-4" @submit.prevent="signUp">
          <div>
            <label class="label" for="name">Seu nome</label>
            <input id="name" v-model="name" name="name" class="input" autocomplete="name" maxlength="60" required />
          </div>
          <div>
            <label class="label" for="new-email">E-mail</label>
            <input
              id="new-email"
              v-model="email"
              name="email"
              class="input"
              type="email"
              inputmode="email"
              autocomplete="email"
              autocapitalize="off"
              spellcheck="false"
              placeholder="voce@exemplo.com"
              required
            />
          </div>
          <div>
            <label class="label" for="new-password">Senha</label>
            <input
              id="new-password"
              v-model="password"
              name="new-password"
              class="input"
              type="password"
              autocomplete="new-password"
              minlength="8"
              aria-describedby="password-help"
              required
            />
            <p id="password-help" class="mt-1.5 text-xs text-muted">Pelo menos 8 caracteres.</p>
          </div>
          <button type="submit" class="btn-primary w-full" :disabled="busy">
            {{ busy ? 'Criando…' : 'Criar a conta' }}
          </button>
          <p class="text-xs text-muted">
            Ao criar a conta, você concorda com os <NuxtLink to="/termos" class="link">termos de uso</NuxtLink> e a
            <NuxtLink to="/privacidade" class="link">política de privacidade</NuxtLink>.
          </p>
        </form>

        <form v-else class="grid gap-4" @submit.prevent="forgot">
          <p class="text-sm text-body">Escreva o e-mail da conta. Chega um link para criar uma senha nova.</p>
          <div>
            <label class="label" for="reset-email">E-mail</label>
            <input
              id="reset-email"
              v-model="email"
              name="email"
              class="input"
              type="email"
              inputmode="email"
              autocomplete="email"
              autocapitalize="off"
              spellcheck="false"
              required
            />
          </div>
          <button type="submit" class="btn-primary w-full" :disabled="busy">
            {{ busy ? 'Enviando… (leva alguns segundos)' : 'Mandar o link' }}
          </button>
          <button type="button" class="btn-ghost w-full" @click="show('signIn')">Voltar para entrar</button>
        </form>

        <p v-if="error" class="error mt-4 text-center" role="alert">{{ error }}</p>
        <p v-if="notice" class="note mt-4 text-center" role="status">{{ notice }}</p>
      </div>
      <p class="mt-5 text-center text-sm text-muted">
        Sem conta, o painel funciona do mesmo jeito; suas músicas ficam só neste navegador.
      </p>
    </div>
  </div>
</template>
