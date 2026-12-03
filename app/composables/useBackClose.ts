// Botão voltar (Android, navegador) fecha o que está aberto por cima da tela em vez de sair dela.
// Abrir empilha uma entrada no histórico com a mesma URL; voltar tira a de cima e fecha a camada dela.
// O roteador não vê essas entradas: enquanto há camada aberta ou volta nossa a caminho, ele não escuta o popstate.
interface Layer {
  alive: boolean
  close: () => void
}
const stack: Layer[] = []
let pending = 0 // voltas que nós pedimos e o navegador ainda não fez
let waiting: (() => void)[] = []
let href = ''
let router: ReturnType<typeof useRouter> | null = null

// O listener do roteador roda antes do nosso, então ele é desligado antes de o popstate chegar.
function sync() {
  if (router) router.listening = !stack.length && !pending
}

function settle() {
  sync()
  if (pending) return
  const run = waiting
  waiting = []
  run.forEach(f => f())
}
function whenIdle(f: () => void) {
  if (pending) waiting.push(f)
  else f()
}
function goBack(n: number) {
  if (n < 1) return
  pending++
  sync()
  history.go(-n)
  // Se o navegador não avisar a volta, nada fica preso esperando.
  setTimeout(() => {
    if (!pending) return
    pending = 0
    settle()
  }, 1000)
}
function push(l: Layer) {
  stack.push(l)
  sync()
  href = location.href
  history.pushState({ ...history.state, layers: stack.length }, '')
}
function drop(l: Layer) {
  l.alive = false
  const i = stack.indexOf(l)
  if (i < 0) return
  stack.splice(i, 1)
  if (i === stack.length && history.state?.layers === i + 1) goBack(1)
  sync()
}
// Trocar de tela com algo aberto: fecha tudo e tira as entradas antes de a nova tela entrar no histórico.
function unwind() {
  const n = history.state?.layers ?? 0
  while (stack.length) {
    const l = stack.pop()!
    l.alive = false
    l.close()
  }
  sync()
  goBack(n)
}

function setup() {
  if (router) return
  router = useRouter()
  window.addEventListener('popstate', () => {
    if (pending) {
      pending--
      settle()
      return
    }
    if (!stack.length) return
    const same = location.href === href
    const keep = same ? (history.state?.layers ?? 0) : 0
    while (stack.length > keep) {
      const l = stack.pop()!
      l.alive = false
      l.close()
    }
    sync()
    // Pulou para outra URL (histórico longo do navegador) com algo aberto: o roteador não ouviu, então segue aqui.
    if (!same) router!.replace(location.pathname + location.search + location.hash)
  })
  router.beforeEach(async () => {
    if (stack.length) unwind()
    if (pending) await new Promise<void>(r => waiting.push(r))
  })
}

export function useBackClose(open: Ref<boolean>) {
  if (import.meta.server) return
  setup()
  let layer: Layer | null = null
  const off = () => {
    if (layer) drop(layer)
    layer = null
  }
  watch(
    open,
    v => {
      if (!v) return off()
      if (layer) return
      const l: Layer = {
        alive: true,
        close: () => {
          if (layer === l) layer = null
          open.value = false
        },
      }
      layer = l
      whenIdle(() => l.alive && push(l))
    },
    { immediate: true },
  )
  onBeforeUnmount(off)
}
