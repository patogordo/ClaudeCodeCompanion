<script setup lang="ts">
// Cabeçalho (logo, navegação, conta), menu do celular (uma folha que o voltar do Android fecha) e rodapé.
const route = useRoute()
const { me, refreshMe } = useMe()
const menu = ref(false)
const GITHUB = 'https://github.com/patogordo/ClaudeCodeCompanion'
const NAV = [
  { to: '/', label: 'Início' },
  { to: '/painel', label: 'Painel' },
  { to: '/#como-funciona', label: 'Como funciona' },
]

onMounted(() => {
  if (!me.value) refreshMe()
})
// Entrou ou saiu em outra página: atualiza ao navegar
watch(
  () => route.path,
  () => refreshMe(),
)
const signInTarget = computed(() => ({
  path: '/entrar',
  query: route.path === '/' || route.path.startsWith('/entrar') ? {} : { voltar: route.fullPath },
}))
</script>

<template>
  <div class="flex min-h-dvh flex-col">
    <header
      class="sticky top-0 z-40 border-b border-line/70 bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur-md supports-[backdrop-filter]:bg-bg/70"
    >
      <div class="wrap flex h-16 items-center gap-3">
        <NuxtLink
          to="/"
          class="-ml-1 flex items-center gap-2.5 rounded-lg p-1"
          aria-label="Claude Code Companion, início"
        >
          <img src="/logo.svg" alt="" width="36" height="36" class="size-9 rounded-[10px]" />
          <span class="display text-lg leading-none" translate="no">Companion</span>
        </NuxtLink>

        <nav class="ml-6 hidden items-center gap-1 md:flex" aria-label="Principal">
          <NuxtLink
            v-for="item in NAV"
            :key="item.to"
            :to="item.to"
            class="rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:text-text"
            :class="route.path === item.to ? 'bg-surface text-text' : 'text-body'"
            :aria-current="route.path === item.to ? 'page' : undefined"
            >{{ item.label }}</NuxtLink
          >
        </nav>

        <div class="ml-auto flex items-center gap-2">
          <a
            :href="GITHUB"
            class="btn-ghost hidden size-11 px-0 sm:inline-flex"
            aria-label="Código no GitHub"
            title="Código no GitHub"
            ><AppIcon name="github"
          /></a>
          <NuxtLink v-if="me?.account" to="/conta" class="btn-ghost max-w-[12rem] px-3" aria-label="Sua conta">
            <span
              class="flex size-7 shrink-0 items-center justify-center rounded-full bg-brand text-xs font-bold text-on-brand"
              aria-hidden="true"
              >{{ (me.account.name || me.account.email).slice(0, 1).toUpperCase() }}</span
            >
            <span class="hidden truncate lg:inline">{{ me.account.name || 'Sua conta' }}</span>
          </NuxtLink>
          <NuxtLink v-else :to="signInTarget" class="btn-primary hidden sm:inline-flex">
            <AppIcon name="login" class="size-4" /> Entrar
          </NuxtLink>
          <button
            type="button"
            class="btn-ghost size-11 px-0 md:hidden"
            :aria-expanded="menu"
            aria-label="Abrir o menu"
            @click="menu = true"
          >
            <AppIcon name="menu" />
          </button>
        </div>
      </div>
    </header>

    <BaseModal v-model:open="menu" title="Menu">
      <nav class="grid gap-1" aria-label="Menu">
        <NuxtLink
          v-for="item in NAV"
          :key="item.to"
          :to="item.to"
          class="flex min-h-12 items-center rounded-xl px-3 text-lg hover:bg-surface"
          @click="menu = false"
          >{{ item.label }}</NuxtLink
        >
        <a :href="GITHUB" class="flex min-h-12 items-center gap-2 rounded-xl px-3 text-lg hover:bg-surface"
          ><AppIcon name="github" /> GitHub</a
        >
      </nav>
      <div class="mt-4 border-t border-line pt-4">
        <NuxtLink v-if="me?.account" to="/conta" class="btn-ghost w-full" @click="menu = false"
          ><AppIcon name="user" class="size-4" /> Sua conta</NuxtLink
        >
        <NuxtLink v-else :to="signInTarget" class="btn-primary w-full" @click="menu = false"
          ><AppIcon name="login" class="size-4" /> Entrar ou criar conta</NuxtLink
        >
      </div>
    </BaseModal>

    <main id="conteudo" class="flex-1" tabindex="-1">
      <slot />
    </main>

    <footer class="border-t border-line bg-surface">
      <div class="wrap grid gap-8 py-10 text-sm text-muted md:grid-cols-[1.4fr_1fr]">
        <div class="max-w-prose">
          <div class="flex items-center gap-2.5 text-text">
            <img src="/logo.svg" alt="" width="28" height="28" class="size-7 rounded-lg" />
            <span class="display text-base" translate="no">Claude Code Companion</span>
          </div>
          <p class="mt-3">
            Projeto pessoal, sem fins comerciais e sem relação com a Anthropic. O mascote e os nomes Claude e Claude
            Code pertencem à Anthropic; se quiserem a remoção de qualquer parte, é só
            <a class="link" href="https://github.com/patogordo/ClaudeCodeCompanion/issues">abrir uma issue</a>.
          </p>
        </div>
        <nav class="grid grid-cols-2 gap-x-6 gap-y-1 md:justify-self-end" aria-label="Rodapé">
          <NuxtLink to="/painel" class="footer-link">Painel</NuxtLink>
          <a :href="GITHUB" class="footer-link">GitHub</a>
          <NuxtLink to="/entrar" class="footer-link">Entrar</NuxtLink>
          <a :href="`${GITHUB}/blob/main/docs/hardware.md`" class="footer-link">Montagem</a>
          <NuxtLink to="/privacidade" class="footer-link">Privacidade</NuxtLink>
          <NuxtLink to="/termos" class="footer-link">Termos de uso</NuxtLink>
        </nav>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.footer-link {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  color: var(--body);
  text-decoration: underline;
  text-decoration-color: transparent;
  text-underline-offset: 4px;
  transition: text-decoration-color 0.15s ease;
}
.footer-link:hover {
  text-decoration-color: currentColor;
}
</style>
