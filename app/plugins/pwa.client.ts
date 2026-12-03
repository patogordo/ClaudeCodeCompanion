// PWA: registra o service worker (só no build de produção: em dev ele atrapalharia o HMR) e guarda o
// aviso de "pode instalar" do navegador, que chega cedo, antes da página que mostra o convite.
export default defineNuxtPlugin(() => {
  const { deferred, installed } = usePwa()

  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault()
    deferred.value = event as typeof deferred.value
  })
  window.addEventListener('appinstalled', () => {
    deferred.value = null
    installed.value = true
  })

  if (import.meta.dev || !('serviceWorker' in navigator)) return
  // Depois do carregamento, para não disputar banda com a primeira tela (o app pode iniciar depois do `load`).
  const register = () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(err => {
      console.warn('[pwa] service worker não registrado:', err)
    })
  }
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
