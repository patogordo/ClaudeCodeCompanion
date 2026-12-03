<script setup lang="ts">
// Moldura das páginas de texto (privacidade, termos)
defineProps<{ title: string; updated: string }>()
</script>

<template>
  <article class="wrap py-10 sm:py-16">
    <div class="legal mx-auto max-w-2xl">
      <h1 class="display text-4xl sm:text-5xl">{{ title }}</h1>
      <p class="mt-3 text-sm text-muted">Atualizada em {{ updated }}</p>
      <slot />
    </div>
  </article>
</template>

<style scoped>
.legal :deep(h2) {
  margin-top: 2.5rem;
  font-family: var(--font-display);
  font-size: 1.6rem;
  line-height: 1.2;
}
.legal :deep(p),
.legal :deep(li) {
  color: var(--body);
}
.legal :deep(p) {
  margin-top: 1rem;
}
.legal :deep(ul) {
  margin-top: 1rem;
  padding-left: 1.25rem;
  list-style: disc;
  display: grid;
  gap: 0.5rem;
}
.legal :deep(a) {
  color: var(--brand-ink);
  text-decoration: underline;
  text-underline-offset: 4px;
}
</style>
