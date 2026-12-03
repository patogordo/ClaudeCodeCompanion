<script setup lang="ts">
// Confirmação antes de uma ação que não dá para desfazer (no lugar do confirm() do navegador)
defineProps<{ title: string; text: string; action: string; danger?: boolean }>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ confirm: [] }>()
</script>

<template>
  <BaseModal v-model:open="open" :title="title">
    <p class="text-body">{{ text }}</p>
    <div class="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <button type="button" class="btn-ghost" data-autofocus @click="open = false">Cancelar</button>
      <button
        type="button"
        :class="danger ? 'btn-danger' : 'btn-primary'"
        @click="
          () => {
            emit('confirm')
            open = false
          }
        "
      >
        {{ action }}
      </button>
    </div>
  </BaseModal>
</template>
