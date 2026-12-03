<script setup lang="ts">
// Página inicial: o que é o Companion, os estados, como funciona, vídeos, peças e o convite para o painel.
import { SONGS, STATES, STATE_INFO, type State } from '#shared/protocol'

useHead({ title: 'Claude Code Companion · os olhos do Claude Code na sua mesa' })

const GITHUB = 'https://github.com/patogordo/ClaudeCodeCompanion'
const SOUND: Record<State, string> = {
  idle: 'Sem som',
  thinking: 'Sem som',
  done: 'Dois bipes subindo',
  question: 'Três bipes: tum, tum, tim?',
  error: 'Dois bipes descendo',
}

// O rosto do topo passa pelos estados sozinho, com botão de pausa; sob "reduzir movimento", fica parado
const shown = ref<State>('thinking')
const playing = ref(true)
let timer: ReturnType<typeof setInterval> | undefined
onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) playing.value = false
  timer = setInterval(() => {
    if (!playing.value) return
    shown.value = STATES[(STATES.indexOf(shown.value) + 1) % STATES.length]!
  }, 2800)
})
onBeforeUnmount(() => clearInterval(timer))
function pick(s: State) {
  shown.value = s
  playing.value = false
}

const INSTALL = `claude plugin marketplace add patogordo/ClaudeCodeCompanion
claude plugin install companion@companion`
const copied = ref(false)
async function copyInstall() {
  try {
    await navigator.clipboard.writeText(INSTALL)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {}
}

const STEPS = [
  {
    icon: 'terminal',
    title: 'O plugin ouve o Claude Code',
    text: 'Hooks assíncronos mandam o estado a cada passo: prompt, ferramenta, pergunta, erro, fim. O Claude nunca espera.',
  },
  {
    icon: 'plug',
    title: 'A ponte leva até a mesa',
    text: 'Uma conexão só para todas as sessões: pelo cabo USB, se estiver ligado, senão pelo Bluetooth.',
  },
  {
    icon: 'eye',
    title: 'Os olhos mudam de cor',
    text: 'O XIAO ESP32-C3 acende os LEDs atrás do difusor e toca o som do estado no buzzer.',
  },
]

const PARTS = [
  ['Seeed XIAO ESP32-C3', 'Bluetooth, USB-C e carregador da bateria numa placa de 21 × 17,5 mm'],
  ['4 LEDs WS2812B', 'Dois atrás de cada olho, um fio de dados por olho'],
  ['Buzzer piezo de 12 mm', 'Os bipes de pronto, dúvida e erro, e as músicas'],
  ['Botão de 12 × 12 mm', 'Segure 1 s para ligar ou desligar; um toque volta ao repouso'],
  ['Bateria LiPo de 500 a 1000 mAh', 'Carrega pelo USB-C; desliga sozinho com a carga baixa'],
  ['Corpo impresso em 3D', '128 × 80 × 53 mm, sem suporte, com tampa de encaixe ou de parafusos'],
]
</script>

<template>
  <div>
    <!-- Topo -->
    <section class="relative overflow-hidden">
      <div
        class="wrap grid min-h-[calc(100svh-4rem)] grid-cols-1 items-center gap-10 py-12 lg:grid-cols-[1.05fr_1fr] lg:gap-16 lg:py-16"
      >
        <div class="enter">
          <p class="eyebrow">Hardware aberto · plugin do Claude Code</p>
          <h1 class="display mt-4 text-[2.6rem] leading-[1.04] sm:text-6xl lg:text-[4.25rem]">
            Os olhos do Claude Code, na sua mesa.
          </h1>
          <p class="mt-6 max-w-xl text-lg text-body">
            Um mascote em pixel art, impresso em 3D, com LEDs nos olhos. Amarelo e laranja enquanto o Claude pensa,
            verde com dois bipes quando ele termina, azul quando ele tem uma dúvida. Dá para tirar os olhos da tela e
            ainda saber a hora de voltar.
          </p>
          <div class="mt-8 flex flex-col gap-3 sm:flex-row">
            <NuxtLink to="/painel" class="btn-primary px-6 text-base">
              Abrir o painel <AppIcon name="arrow" class="size-4" />
            </NuxtLink>
            <a :href="GITHUB" class="btn-ghost px-6 text-base"><AppIcon name="github" /> Ver o código no GitHub</a>
          </div>
          <ul class="mt-8 flex flex-wrap gap-2" aria-label="Em resumo">
            <li class="chip">5 estados</li>
            <li class="chip">USB-C ou Bluetooth</li>
            <li class="chip">{{ SONGS.length }} músicas embutidas</li>
            <li class="chip">Licença MIT</li>
          </ul>
        </div>

        <div class="enter">
          <div class="stage relative rounded-[2rem] border border-white/5 bg-band p-6 sm:p-10">
            <div class="mx-auto w-full max-w-md pt-6 pb-2">
              <CompanionFace :face="shown" />
            </div>
            <p class="mt-6 text-center text-white" aria-live="polite">
              <span class="display text-2xl">{{ STATE_INFO[shown].label }}</span>
              <span class="block text-sm text-white/65">{{ STATE_INFO[shown].hint }}</span>
            </p>
            <div
              class="mt-6 flex flex-wrap items-center justify-center gap-2"
              role="group"
              aria-label="Escolha um estado"
            >
              <button
                v-for="s in STATES"
                :key="s"
                type="button"
                class="state-pill"
                :aria-pressed="shown === s"
                @click="pick(s)"
              >
                <span class="dot" :class="s" aria-hidden="true" />{{ STATE_INFO[s].label }}
              </button>
              <button
                type="button"
                class="state-pill size-11 justify-center px-0"
                :aria-label="playing ? 'Pausar a troca de estados' : 'Retomar a troca de estados'"
                @click="playing = !playing"
              >
                <AppIcon :name="playing ? 'pause' : 'play'" class="size-4" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Estados -->
    <section id="estados" class="border-t border-line py-20 lg:py-28">
      <div class="wrap grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div>
          <h2 class="display text-4xl leading-tight sm:text-5xl">Cinco estados para ler de relance</h2>
          <p class="mt-4 max-w-lg text-body">
            O olho em repouso é branco: os LEDs ficam apagados atrás do difusor. Cada passo do Claude acende uma cor, e
            os que pedem a sua atenção também tocam um som.
          </p>
          <ul class="mt-8 divide-y divide-line border-y border-line">
            <li v-for="s in STATES" :key="s" class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 py-4">
              <span class="eye-swatch row-span-2 mt-1" :class="s" aria-hidden="true" />
              <p class="flex flex-wrap items-baseline justify-between gap-x-3">
                <strong class="font-semibold">{{ STATE_INFO[s].label }}</strong>
                <span class="text-sm text-muted">{{ SOUND[s] }}</span>
              </p>
              <p class="text-sm text-body">{{ STATE_INFO[s].when }}</p>
            </li>
          </ul>
        </div>
        <div class="photo-frame">
          <img
            src="/images/companion-frente.png"
            alt="O Companion impresso em 3D, de frente: corpo terracota em pixel art, com as duas janelinhas brancas dos olhos"
            width="800"
            height="560"
            loading="lazy"
            class="h-full w-full object-cover"
          />
        </div>
      </div>
    </section>

    <!-- Como funciona -->
    <section id="como-funciona" class="bg-band py-20 text-white lg:py-28">
      <div class="wrap">
        <h2 class="display max-w-2xl text-4xl leading-tight sm:text-5xl">
          Do terminal aos olhos, sem o Claude esperar
        </h2>
        <ol class="relative mt-12 grid gap-4 md:grid-cols-3">
          <li
            v-for="(step, i) in STEPS"
            :key="step.title"
            class="step relative rounded-2xl border border-white/10 bg-white/[0.04] p-6"
          >
            <span class="flex items-center gap-3 text-brand">
              <span class="flex size-11 items-center justify-center rounded-xl bg-brand/15"
                ><AppIcon :name="step.icon"
              /></span>
              <span class="font-mono text-sm text-white/50">0{{ i + 1 }}</span>
            </span>
            <h3 class="mt-5 text-lg font-semibold">{{ step.title }}</h3>
            <p class="mt-2 text-sm leading-relaxed text-white/70">{{ step.text }}</p>
            <span v-if="i < STEPS.length - 1" class="pulse-line hidden md:block" aria-hidden="true" />
          </li>
        </ol>
        <div class="mt-10 grid grid-cols-1 items-start gap-6 lg:grid-cols-[1fr_1.1fr]">
          <p class="max-w-md text-white/75">
            Instale o plugin uma vez e ele vale para todas as sessões. Na primeira, a ponte sobe sozinha em segundo
            plano e procura o Companion. O painel deste site conversa com ele ao mesmo tempo, pelo Bluetooth do
            navegador ou pela própria ponte.
          </p>
          <div class="rounded-2xl border border-white/10 bg-black/40">
            <div class="flex items-center justify-between border-b border-white/10 px-4 py-2">
              <span class="font-mono text-xs text-white/50">terminal</span>
              <button
                type="button"
                class="btn min-h-9 rounded-lg px-3 py-1 text-xs text-white/80 hover:bg-white/10"
                @click="copyInstall"
              >
                <AppIcon :name="copied ? 'check' : 'copy'" class="size-4" />
                <span aria-live="polite">{{ copied ? 'Copiado' : 'Copiar' }}</span>
              </button>
            </div>
            <pre
              class="overflow-x-auto p-4 font-mono text-[13px] leading-relaxed text-white/90"
              translate="no"
            ><code><span class="text-brand">$</span> claude plugin marketplace add patogordo/ClaudeCodeCompanion
<span class="text-brand">$</span> claude plugin install companion@companion</code></pre>
          </div>
        </div>
      </div>
    </section>

    <!-- Vídeos -->
    <section id="videos" class="py-20 lg:py-28">
      <div class="wrap">
        <div class="flex flex-wrap items-end justify-between gap-4">
          <h2 class="display text-4xl leading-tight sm:text-5xl">Veja funcionando</h2>
          <p class="max-w-sm text-body">Cada estado de perto, com o som ligado.</p>
        </div>
        <div class="mt-10"><VideoShowcase /></div>
      </div>
    </section>

    <!-- Peças -->
    <section id="pecas" class="border-t border-line bg-surface py-20 lg:py-28">
      <div class="wrap grid grid-cols-1 items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div class="photo-frame order-last lg:order-first">
          <img
            src="/images/companion-dentro.png"
            alt="O Companion aberto: botão, tampinhas dos LEDs atrás dos olhos, a placa na tampa, a protoboard e o buzzer"
            width="800"
            height="560"
            loading="lazy"
            class="h-full w-full object-cover"
          />
        </div>
        <div>
          <h2 class="display text-4xl leading-tight sm:text-5xl">O que vai dentro</h2>
          <dl class="mt-8 grid gap-x-8 gap-y-5 sm:grid-cols-2">
            <div v-for="[name, what] in PARTS" :key="name">
              <dt class="font-semibold">{{ name }}</dt>
              <dd class="mt-1 text-sm text-body">{{ what }}</dd>
            </div>
          </dl>
          <div class="mt-8 flex flex-col gap-3 sm:flex-row">
            <a :href="`${GITHUB}/blob/main/docs/hardware.md`" class="btn-ghost">Lista completa e ligações</a>
            <a :href="`${GITHUB}/blob/main/docs/impressao-3d.md`" class="btn-ghost">Como imprimir o corpo</a>
          </div>
        </div>
      </div>
    </section>

    <!-- Painel -->
    <section class="py-20 lg:py-28">
      <div class="wrap">
        <div
          class="grid grid-cols-1 gap-10 rounded-[2rem] bg-brand p-8 text-on-brand sm:p-12 lg:grid-cols-[1.2fr_1fr] lg:p-16"
        >
          <div>
            <h2 class="display text-4xl leading-tight sm:text-5xl">O painel do seu Companion, no navegador</h2>
            <p class="mt-4 max-w-lg text-on-brand/80">
              Conecte pelo Bluetooth ou pela ponte, ajuste volume e brilho, teste os estados, toque músicas e crie as
              suas com a ajuda de uma IA. Com uma conta, suas músicas e presets ficam guardados em qualquer aparelho.
            </p>
            <div class="mt-8 flex flex-col gap-3 sm:flex-row">
              <NuxtLink to="/painel" class="btn bg-[#141413] px-6 text-base text-[#faf9f5] hover:bg-[#2a2825]">
                Abrir o painel <AppIcon name="arrow" class="size-4" />
              </NuxtLink>
              <NuxtLink
                to="/entrar?criar=1"
                class="btn border border-on-brand/30 px-6 text-base hover:border-on-brand hover:bg-on-brand/5"
                >Criar uma conta</NuxtLink
              >
            </div>
          </div>
          <ul class="grid content-center gap-3 text-[15px]">
            <li class="flex gap-3">
              <AppIcon name="bluetooth" /> Chrome e Edge pelo Bluetooth; qualquer navegador pela ponte
            </li>
            <li class="flex gap-3"><AppIcon name="music" /> {{ SONGS.length }} músicas embutidas e até 50 suas</li>
            <li class="flex gap-3"><AppIcon name="sliders" /> Presets de volume, brilho e cores</li>
            <li class="flex gap-3"><AppIcon name="cloud" /> Sem conta, tudo fica no navegador</li>
          </ul>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.stage {
  background-image: radial-gradient(60% 50% at 50% 35%, rgb(217 119 87 / 0.16), transparent 70%);
}
.state-pill {
  display: inline-flex;
  min-height: 44px;
  align-items: center;
  gap: 8px;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / 0.14);
  padding: 0 14px;
  font-size: 14px;
  font-weight: 500;
  color: rgb(255 255 255 / 0.85);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    border-color 0.15s ease,
    transform 0.15s ease;
}
.state-pill:hover {
  background: rgb(255 255 255 / 0.08);
}
.state-pill:active {
  transform: scale(0.97);
}
.state-pill[aria-pressed='true'] {
  border-color: var(--brand);
  background: rgb(217 119 87 / 0.18);
  color: #fff;
}
.dot {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.dot.idle,
.eye-swatch.idle {
  background: var(--diffuser);
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.12);
}
.dot.thinking,
.eye-swatch.thinking {
  background: linear-gradient(180deg, var(--yellow), var(--orange));
}
.dot.done,
.eye-swatch.done {
  background: var(--green);
}
.dot.question,
.eye-swatch.question {
  background: var(--blue);
}
.dot.error,
.eye-swatch.error {
  background: var(--red);
}
.eye-swatch {
  width: 14px;
  height: 28px;
  border-radius: 3px;
}
.photo-frame {
  overflow: hidden;
  border-radius: 2rem;
  border: 1px solid var(--line);
  background: #f2f0eb;
  aspect-ratio: 10 / 7;
}
.photo-frame img {
  transition: transform 0.5s cubic-bezier(0.2, 0.7, 0.2, 1);
}
.photo-frame:hover img {
  transform: scale(1.025);
}
.step {
  transition:
    transform 0.2s ease,
    border-color 0.2s ease;
}
.step:hover {
  transform: translateY(-2px);
  border-color: rgb(255 255 255 / 0.2);
}
/* A linha entre os passos, com um pulso que corre de um para o outro */
.pulse-line {
  position: absolute;
  top: 46px;
  right: -17px;
  width: 18px;
  height: 2px;
  background: rgb(255 255 255 / 0.15);
  overflow: hidden;
}
.pulse-line::after {
  content: '';
  position: absolute;
  inset: 0;
  width: 8px;
  background: var(--brand);
  animation: run 1.6s linear infinite;
}
@keyframes run {
  from {
    transform: translateX(-8px);
  }
  to {
    transform: translateX(18px);
  }
}
</style>
