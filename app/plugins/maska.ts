import { vMaska } from 'maska/vue'

// Máscaras dos campos (v-maska), como no portal da AltPay; as opções ficam em app/utils/masks.ts
export default defineNuxtPlugin(nuxtApp => {
  nuxtApp.vueApp.directive('maska', vMaska)
})
