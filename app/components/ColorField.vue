<script setup lang="ts">
// Cor por seletor ou por código (#ff6a00, com máscara). O código só vale quando está completo.
import { HEX_COLOR } from '#shared/presets'
import { masks } from '~/utils/masks'

defineProps<{ label: string; disabled?: boolean }>()
const model = defineModel<string>({ required: true })
const text = ref(model.value)
const id = useId()
watch(model, v => (text.value = v))
function typed() {
  if (HEX_COLOR.test(text.value)) model.value = text.value.toLowerCase()
}
</script>

<template>
  <div>
    <label class="label" :for="id">{{ label }}</label>
    <div class="flex items-center gap-2">
      <input
        v-model="model"
        type="color"
        class="h-11 w-12 shrink-0 cursor-pointer rounded-xl border border-line bg-raised p-1 disabled:cursor-not-allowed"
        :disabled="disabled"
        :aria-label="`${label}: seletor de cor`"
      />
      <input
        :id="id"
        v-model="text"
        v-maska="masks.hex"
        class="input font-mono uppercase"
        inputmode="text"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        maxlength="7"
        placeholder="#FF6A00"
        :disabled="disabled"
        @input="typed"
        @blur="text = model"
      />
    </div>
  </div>
</template>
