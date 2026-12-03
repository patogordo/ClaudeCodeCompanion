<script setup lang="ts">
// Folha (no celular, sobe de baixo) ou diálogo (no computador). O foco entra ao abrir e volta ao fechar, o Tab circula
// dentro, Esc e o clique fora fecham, e o botão voltar do Android/navegador fecha em vez de sair da tela
// (useBackClose).
defineProps<{ title: string; description?: string }>()
const open = defineModel<boolean>('open', { required: true })
useBackClose(open)

const dialog = ref<HTMLElement>()
const titleId = useId()
let lastFocus: HTMLElement | null = null
const FOCUSABLE =
  'button:not([disabled]), [href], input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"])'

watch(open, value => {
  if (value) {
    lastFocus = document.activeElement as HTMLElement | null
    nextTick(() =>
      (
        dialog.value?.querySelector<HTMLElement>('[data-autofocus]') ??
        dialog.value?.querySelector<HTMLElement>(FOCUSABLE)
      )?.focus(),
    )
  } else nextTick(() => lastFocus?.focus?.())
})

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    open.value = false
    return
  }
  if (e.key !== 'Tab' || !dialog.value) return
  const items = [...dialog.value.querySelectorAll<HTMLElement>(FOCUSABLE)]
  if (e.shiftKey && document.activeElement === items[0]) {
    e.preventDefault()
    items.at(-1)?.focus()
  } else if (!e.shiftKey && document.activeElement === items.at(-1)) {
    e.preventDefault()
    items[0]?.focus()
  }
}
</script>

<template>
  <Teleport to="body">
    <Transition name="modal">
      <div
        v-if="open"
        class="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-[2px] sm:items-center sm:p-6"
        @click.self="open = false"
      >
        <div
          ref="dialog"
          role="dialog"
          aria-modal="true"
          :aria-labelledby="titleId"
          class="sheet max-h-[88dvh] w-full overflow-y-auto overscroll-contain rounded-t-3xl border border-line bg-bg p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl sm:max-w-lg sm:rounded-3xl sm:p-6"
          @keydown="onKeydown"
        >
          <div class="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" aria-hidden="true" />
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0">
              <h2 :id="titleId" class="display text-2xl">{{ title }}</h2>
              <p v-if="description" class="mt-1 text-sm text-muted">{{ description }}</p>
            </div>
            <button
              type="button"
              class="btn-ghost -mt-1 -mr-1 size-11 shrink-0 px-0"
              aria-label="Fechar"
              @click="open = false"
            >
              <svg
                viewBox="0 0 24 24"
                class="size-5"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </button>
          </div>
          <div class="mt-4">
            <slot />
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.modal-enter-active,
.modal-leave-active {
  transition: opacity 0.2s ease;
}
.modal-enter-active .sheet,
.modal-leave-active .sheet {
  transition: transform 0.25s cubic-bezier(0.2, 0.7, 0.2, 1);
}
.modal-enter-from,
.modal-leave-to {
  opacity: 0;
}
.modal-enter-from .sheet,
.modal-leave-to .sheet {
  transform: translateY(24px);
}
</style>
