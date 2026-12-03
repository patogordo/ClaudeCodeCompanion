// Instalação do app (PWA). O Chrome/Edge/Android avisam que dá para instalar (beforeinstallprompt) e o
// convite abre com prompt(); no iPhone/iPad não existe esse aviso: lá a instalação é pelo Compartilhar.

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

const DISMISS_KEY = 'companion.install-dismissed'

export function usePwa() {
  const deferred = useState<InstallPromptEvent | null>('install-prompt', () => null)
  const installed = useState('installed', () => false)
  const dismissed = useState('companion.install-dismissed', () => {
    try {
      return localStorage.getItem(DISMISS_KEY) === '1'
    } catch {
      return false
    }
  })

  /** Já está aberto como app (tela cheia, sem a barra do navegador). */
  const standalone = computed(
    () =>
      installed.value ||
      matchMedia('(display-mode: standalone)').matches ||
      (navigator as { standalone?: boolean }).standalone === true,
  )
  const ios =
    /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  // No iOS só o Safari instala (os outros navegadores de lá também usam o Compartilhar, desde o iOS 16.4).
  const mode = computed<'prompt' | 'ios' | null>(() => {
    if (standalone.value || dismissed.value) return null
    if (deferred.value) return 'prompt'
    return ios ? 'ios' : null
  })

  async function install() {
    const event = deferred.value
    if (!event) return false
    deferred.value = null
    await event.prompt()
    const { outcome } = await event.userChoice
    if (outcome === 'accepted') installed.value = true
    return outcome === 'accepted'
  }

  function dismiss() {
    dismissed.value = true
    try {
      localStorage.setItem(DISMISS_KEY, '1')
    } catch {}
  }

  return { mode, standalone, install, dismiss, deferred, installed }
}
