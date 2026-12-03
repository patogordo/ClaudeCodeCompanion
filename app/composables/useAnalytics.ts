// Google Analytics com consentimento (LGPD): nada do Google carrega antes do "Aceitar". A escolha fica neste
// navegador; a página de privacidade deixa mudar. Sem gaId (dev), não faz nada.
type Choice = 'sim' | 'nao' | null
const KEY = 'companion:analytics'

declare global {
  interface Window {
    dataLayer: unknown[]
    gtag: (...args: unknown[]) => void
  }
}

function read(): Choice {
  try {
    const v = localStorage.getItem(KEY)
    return v === 'sim' || v === 'nao' ? v : null
  } catch {
    return null
  }
}

let loaded = false
function load(id: string) {
  if (loaded) return
  loaded = true
  window.dataLayer = window.dataLayer || []
  window.gtag = function () {
    // o gtag.js espera o objeto arguments, não um array
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer.push(arguments)
  }
  window.gtag('js', new Date())
  // Páginas do SPA: a métrica otimizada do GA4 conta as mudanças do histórico
  window.gtag('config', id, { allow_google_signals: false, allow_ad_personalization_signals: false })
  const s = document.createElement('script')
  s.async = true
  s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
  document.head.appendChild(s)
}

export function useAnalytics() {
  const id = useRuntimeConfig().public.gaId as string
  const choice = useState<Choice>('analytics', () => (import.meta.client ? read() : null))

  function set(v: Choice) {
    choice.value = v
    try {
      if (v) localStorage.setItem(KEY, v)
      else localStorage.removeItem(KEY)
    } catch {}
    if (v === 'sim' && id) load(id)
    // Recusou depois de aceitar: recarrega para tirar o script da página
    if (v !== 'sim' && loaded) location.reload()
  }

  onMounted(() => {
    if (choice.value === 'sim' && id) load(id)
  })

  return { enabled: !!id, choice, set }
}
