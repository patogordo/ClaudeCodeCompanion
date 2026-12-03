<script setup lang="ts">
// Sua conta: nome e e-mail, senha, passkeys, contas Google/GitHub ligadas, sair e excluir a conta.
useHead({ title: 'Sua conta · Claude Code Companion' })
const { me, refreshMe, signOut } = useMe()
const loaded = ref(false)
const account = computed(() => me.value?.account ?? null)

const name = ref('')
const nameMsg = ref('')
const accounts = ref<{ id: string; providerId: string }[]>([])
const linked = computed(() => accounts.value.map(a => a.providerId))
const passkeys = ref<{ id: string; name?: string | null; createdAt: Date | string }[]>([])
const msg = reactive({ password: '', passkey: '', links: '', danger: '' })
const busy = ref(false)
const current = ref('')
const next = ref('')
const deleteOpen = ref(false)
const deletePassword = ref('')
const removeKey = ref<string | null>(null)
const removeKeyOpen = computed({
  get: () => removeKey.value !== null,
  set: v => {
    if (!v) removeKey.value = null
  },
})

const hasPassword = computed(() => linked.value.includes('credential'))
const connectable = computed(() => (me.value?.providers ?? []).filter(p => !linked.value.includes(p)))
const PROVIDER: Record<string, string> = { google: 'Google', github: 'GitHub', credential: 'E-mail e senha' }

async function loadAll() {
  const [list, keys] = await Promise.all([
    authClient.listAccounts().catch(() => null),
    authClient.passkey.listUserPasskeys().catch(() => null),
  ])
  accounts.value = (list?.data ?? []).map(a => ({ id: a.id, providerId: a.providerId }))
  passkeys.value = (keys?.data ?? []) as typeof passkeys.value
}

onMounted(async () => {
  await refreshMe()
  loaded.value = true
  if (!account.value) return
  name.value = account.value.name
  await loadAll()
})

async function step(key: keyof typeof msg, action: () => Promise<{ error?: unknown } | undefined | void>, ok: string) {
  busy.value = true
  msg[key] = ''
  try {
    const res = await action()
    msg[key] = res && res.error ? authError(res.error as { code?: string }) : ok
    return !(res && res.error)
  } catch {
    msg[key] = 'Não deu certo. Confira a conexão e tente de novo.'
    return false
  } finally {
    busy.value = false
  }
}

async function saveName() {
  nameMsg.value = ''
  const res = await authClient.updateUser({ name: name.value.trim() }).catch(() => null)
  nameMsg.value = res && !res.error ? 'Nome salvo.' : authError(res?.error)
  await refreshMe()
}

async function changePassword() {
  const ok = await step(
    'password',
    () =>
      authClient.changePassword({ currentPassword: current.value, newPassword: next.value, revokeOtherSessions: true }),
    'Senha trocada. As outras sessões foram encerradas.',
  )
  if (ok) current.value = next.value = ''
}

function createPassword() {
  return step(
    'password',
    () => authClient.requestPasswordReset({ email: account.value!.email, redirectTo: '/redefinir-senha' }),
    `Mandamos um link para ${account.value!.email} para criar a senha.`,
  )
}

async function addPasskey() {
  if (
    await step(
      'passkey',
      () => authClient.passkey.addPasskey({ name: navigator.platform || 'Este aparelho' }),
      'Passkey criada.',
    )
  )
    await loadAll()
}

async function deletePasskey() {
  const id = removeKey.value!
  if (await step('passkey', () => authClient.passkey.deletePasskey({ id }), 'Passkey removida.')) await loadAll()
}

function connect(provider: 'google' | 'github') {
  return step('links', () => authClient.linkSocial({ provider, callbackURL: '/conta' }), '')
}

async function unlink(accountId: string) {
  if (await step('links', () => authClient.unlinkAccount({ accountId }), 'Desligada.')) await loadAll()
}

async function deleteAccount() {
  const ok = await step(
    'danger',
    () => authClient.deleteUser(hasPassword.value ? { password: deletePassword.value } : {}),
    'Conta excluída.',
  )
  if (ok) {
    deleteOpen.value = false
    await refreshMe()
    await navigateTo('/')
  }
}

const date = (d: Date | string) => new Intl.DateTimeFormat('pt-BR', { dateStyle: 'medium' }).format(new Date(d))
</script>

<template>
  <div class="wrap py-8 sm:py-12">
    <div class="mx-auto max-w-2xl">
      <h1 class="display text-4xl sm:text-5xl">Sua conta</h1>

      <p v-if="!loaded" class="py-16 text-center text-muted" aria-busy="true">Carregando…</p>

      <div v-else-if="!account" class="card mt-8 p-6 text-center">
        <p class="text-body">Você não entrou numa conta.</p>
        <NuxtLink to="/entrar" class="btn-primary mt-4">Entrar</NuxtLink>
      </div>

      <div v-else class="mt-8 grid gap-5">
        <section class="card p-5 sm:p-6" aria-labelledby="dados">
          <h2 id="dados" class="text-lg font-semibold">Seus dados</h2>
          <p class="mt-2 flex flex-wrap items-center gap-2 text-body">
            <span class="break-all">{{ account.email }}</span>
            <span class="chip" :class="account.emailVerified ? 'border-ok/40 text-ok' : ''">
              {{ account.emailVerified ? 'Confirmado' : 'Não confirmado' }}
            </span>
          </p>
          <form class="mt-5" @submit.prevent="saveName">
            <label class="label" for="account-name">Nome</label>
            <div class="flex gap-2">
              <input
                id="account-name"
                v-model="name"
                name="name"
                class="input"
                autocomplete="name"
                maxlength="60"
                required
              />
              <button type="submit" class="btn-primary shrink-0" :disabled="!name.trim()">Salvar</button>
            </div>
            <p v-if="nameMsg" class="mt-2 text-sm text-muted" role="status">{{ nameMsg }}</p>
          </form>
        </section>

        <section class="card p-5 sm:p-6" aria-labelledby="senha">
          <h2 id="senha" class="text-lg font-semibold">Senha</h2>
          <form v-if="hasPassword" class="mt-4 grid gap-4" @submit.prevent="changePassword">
            <input
              type="email"
              name="email"
              :value="account.email"
              autocomplete="username"
              class="sr-only"
              tabindex="-1"
              aria-hidden="true"
              readonly
            />
            <div>
              <label class="label" for="current-password">Senha atual</label>
              <input
                id="current-password"
                v-model="current"
                name="current-password"
                class="input"
                type="password"
                autocomplete="current-password"
                required
              />
            </div>
            <div>
              <label class="label" for="next-password">Senha nova</label>
              <input
                id="next-password"
                v-model="next"
                name="new-password"
                class="input"
                type="password"
                autocomplete="new-password"
                minlength="8"
                required
              />
            </div>
            <button type="submit" class="btn-ghost justify-self-start" :disabled="busy">Trocar a senha</button>
          </form>
          <div v-else class="mt-2">
            <p class="text-body">
              Você entra pelo Google, GitHub ou passkey. Se quiser também entrar com e-mail e senha, crie uma.
            </p>
            <button type="button" class="btn-ghost mt-4" :disabled="busy" @click="createPassword">
              Criar uma senha
            </button>
          </div>
          <p v-if="msg.password" class="mt-3 text-sm text-muted" role="status">{{ msg.password }}</p>
        </section>

        <section class="card p-5 sm:p-6" aria-labelledby="passkeys">
          <h2 id="passkeys" class="text-lg font-semibold">Passkeys</h2>
          <p class="mt-1 text-sm text-body">Entre com a digital, o rosto ou o PIN do aparelho, sem digitar senha.</p>
          <ul v-if="passkeys.length" class="mt-4 grid gap-2">
            <li
              v-for="k in passkeys"
              :key="k.id"
              class="flex items-center gap-3 rounded-xl border border-line bg-raised px-4 py-2"
            >
              <AppIcon name="fingerprint" class="text-muted" />
              <div class="min-w-0 flex-1">
                <p class="truncate font-medium">{{ k.name || 'Passkey' }}</p>
                <p class="text-xs text-muted">Criada em {{ date(k.createdAt) }}</p>
              </div>
              <button
                type="button"
                class="btn-ghost w-11 px-0"
                :aria-label="`Remover a passkey ${k.name || ''}`"
                @click="removeKey = k.id"
              >
                <AppIcon name="trash" class="size-4" />
              </button>
            </li>
          </ul>
          <button type="button" class="btn-ghost mt-4" :disabled="busy" @click="addPasskey">
            <AppIcon name="fingerprint" class="size-4" /> Criar uma passkey neste aparelho
          </button>
          <p v-if="msg.passkey" class="mt-3 text-sm text-muted" role="status">{{ msg.passkey }}</p>
        </section>

        <section class="card p-5 sm:p-6" aria-labelledby="logins">
          <h2 id="logins" class="text-lg font-semibold">Formas de entrar</h2>
          <ul class="mt-4 grid gap-2">
            <li
              v-for="a in accounts"
              :key="a.id"
              class="flex min-h-12 items-center gap-3 rounded-xl border border-line bg-raised px-4 py-1.5"
            >
              <AppIcon :name="a.providerId === 'credential' ? 'key' : a.providerId" />
              <span class="flex-1 font-medium">{{ PROVIDER[a.providerId] ?? a.providerId }}</span>
              <button
                v-if="a.providerId !== 'credential' && accounts.length > 1"
                type="button"
                class="btn-ghost min-h-11 px-3 text-xs"
                :disabled="busy"
                @click="unlink(a.id)"
              >
                Desligar
              </button>
            </li>
          </ul>
          <div v-if="connectable.length" class="mt-3 grid gap-2 sm:grid-cols-2">
            <button
              v-for="p in connectable"
              :key="p"
              type="button"
              class="btn-ghost"
              :disabled="busy"
              @click="connect(p)"
            >
              <AppIcon :name="p" /> Ligar o {{ PROVIDER[p] }}
            </button>
          </div>
          <p v-if="msg.links" class="mt-3 text-sm text-muted" role="status">{{ msg.links }}</p>
        </section>

        <section class="card flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
          <div>
            <h2 class="text-lg font-semibold">Sair</h2>
            <p class="text-sm text-body">Suas músicas e presets continuam na conta.</p>
          </div>
          <button type="button" class="btn-ghost" @click="signOut">
            <AppIcon name="logout" class="size-4" /> Sair da conta
          </button>
        </section>

        <section class="rounded-2xl border border-danger/40 p-5 sm:p-6" aria-labelledby="excluir">
          <h2 id="excluir" class="text-lg font-semibold text-danger">Excluir a conta</h2>
          <p class="mt-1 text-sm text-body">
            Apaga a conta, as formas de entrar, as passkeys, as músicas e os presets salvos nela. Não dá para desfazer.
          </p>
          <button type="button" class="btn-danger mt-4" @click="deleteOpen = true">Excluir a conta</button>
        </section>
      </div>
    </div>

    <BaseModal
      v-model:open="deleteOpen"
      title="Excluir a conta?"
      description="Tudo o que está salvo nela some, sem volta."
    >
      <form class="grid gap-4" @submit.prevent="deleteAccount">
        <div v-if="hasPassword">
          <label class="label" for="delete-password">Confirme com a sua senha</label>
          <input
            id="delete-password"
            v-model="deletePassword"
            name="password"
            class="input"
            type="password"
            autocomplete="current-password"
            required
          />
        </div>
        <p v-else class="text-sm text-body">Se você entrou há mais de um dia, saia e entre de novo antes de excluir.</p>
        <p v-if="msg.danger" class="error" role="alert">{{ msg.danger }}</p>
        <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="btn-ghost" @click="deleteOpen = false">Cancelar</button>
          <button type="submit" class="btn-danger" :disabled="busy">Excluir para sempre</button>
        </div>
      </form>
    </BaseModal>
    <ConfirmDialog
      v-model:open="removeKeyOpen"
      title="Remover a passkey?"
      text="Ela deixa de servir para entrar. Apague também do gerenciador de senhas do aparelho, se quiser."
      action="Remover"
      danger
      @confirm="deletePasskey"
    />
  </div>
</template>
