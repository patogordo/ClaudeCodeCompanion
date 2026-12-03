<script setup lang="ts">
// O painel: conecta ao Companion pelo Web Bluetooth (ou pela ponte local do plugin), mostra os olhos ao vivo, a bateria
// e os superpoderes, ajusta volume e brilho, testa os estados, toca músicas e guarda presets. Funciona sem conta; com
// conta, suas músicas e presets ficam na nuvem.
import {
  ANIM_INFO,
  DEFAULT_LOOKS,
  DEFAULT_SOUNDS,
  SONGS,
  STATES,
  STATE_INFO,
  brightnessCommand,
  colorCommand,
  flipCommand,
  hex,
  isDefaultLook,
  musicCommand,
  volumeCommand,
  type Look,
  type Sound,
  type SoundSlot,
  type State,
} from '#shared/protocol'
import { looksSchema, soundsSchema } from '#shared/library'

useHead({ title: 'Painel · Claude Code Companion' })

const c = useCompanion()
const { conn, connText, status, ready, face, battery, volume, brightness, hasBluetooth, via, devices, remoteId, hint } =
  c
const { me } = useMe()
const { cloud, load, loaded } = useLibrary()

const topColor = ref('#ff6a00')
const bottomColor = ref('#2b6bff')
const songNotice = ref('')
const presetNotice = ref('')
const libraryNotice = ref('')
const powerOpen = ref(false)

// A cor e a animação de cada estado. O status não traz os looks: o painel guarda a sua cópia neste navegador.
const LOOKS_KEY = 'companion.looks'
const looks = ref<Record<State, Look>>(structuredClone(DEFAULT_LOOKS))
onMounted(() => {
  const saved = looksSchema.safeParse(JSON.parse(localStorage.getItem(LOOKS_KEY) ?? 'null'))
  if (saved.success) looks.value = saved.data
})
watch(looks, v => localStorage.setItem(LOOKS_KEY, JSON.stringify(v)), { deep: true })
// O som de cada estado, do mesmo jeito: o status não traz, o painel guarda a sua cópia
const SOUNDS_KEY = 'companion.sounds'
const sounds = ref<Record<SoundSlot, Sound>>({ ...DEFAULT_SOUNDS })
onMounted(() => {
  const saved = soundsSchema.safeParse(JSON.parse(localStorage.getItem(SOUNDS_KEY) ?? 'null'))
  if (saved.success) sounds.value = saved.data
})
watch(sounds, v => localStorage.setItem(SOUNDS_KEY, JSON.stringify(v)), { deep: true })
// Na tela, as cores de fábrica são as do site; o look só entra quando foi mudado
const faceLook = computed(() =>
  face.value !== 'off' && !isDefaultLook(face.value, looks.value[face.value]) ? looks.value[face.value] : undefined,
)

const flipLeft = computed(() => !!((status.value?.flip ?? 0) & 1))
const flipRight = computed(() => !!((status.value?.flip ?? 0) & 2))
const bad = computed(() => ['lost', 'failed', 'bridgeEmpty', 'remoteOff'].includes(conn.value))
const hinted = 'ring-2 ring-white/80 ring-offset-2 ring-offset-band'

// Os Companions da conta (para a internet) e, quando a conta já se sabe, a conexão automática
watch(
  () => (me.value ? (me.value.account?.id ?? '') : null),
  async id => {
    if (id === null) return
    if (id) await c.loadDevices()
    else devices.value = []
    c.autoConnect()
  },
  { immediate: true },
)
function connectInternet() {
  const d = devices.value.find(x => x.id === remoteId.value)
  if (d) c.connectRemote(d)
}

async function loadLibrary() {
  try {
    libraryNotice.value = await load()
  } catch (err) {
    libraryNotice.value = apiError(err)
  }
}
onMounted(loadLibrary)
// Entrou ou saiu em outra aba/página: recarrega da fonte certa
watch(
  () => me.value?.account?.id ?? null,
  (now, before) => loaded.value && now !== before && loadLibrary(),
)

const SECTIONS = [
  { id: 'olhos', label: 'Olhos' },
  { id: 'estados', label: 'Estados' },
  { id: 'sons', label: 'Sons' },
  { id: 'presets', label: 'Presets' },
  { id: 'musicas', label: 'Músicas' },
  { id: 'suas-musicas', label: 'Suas músicas' },
  { id: 'superpoderes', label: 'Superpoderes' },
  { id: 'claude-code', label: 'Claude Code' },
]
</script>

<template>
  <!-- No desktop, o painel ocupa a tela abaixo do cabeçalho e cada coluna rola sozinha; o rodapé fica logo abaixo.
       No celular, uma coluna só, com a rolagem da página. -->
  <div class="wrap py-6 lg:flex lg:h-[calc(100dvh-4rem-1px)] lg:flex-col lg:pt-8 lg:pb-4">
    <div class="flex shrink-0 flex-wrap items-end justify-between gap-4">
      <div class="min-w-0">
        <h1 class="display text-4xl sm:text-5xl">Painel</h1>
        <p class="mt-2 flex items-start gap-2 text-sm text-muted">
          <AppIcon :name="cloud ? 'cloud' : 'phone'" class="mt-0.5 size-4" />
          <span v-if="cloud">Músicas e presets salvos na sua conta</span>
          <span v-else
            >Músicas e presets salvos neste navegador ·
            <NuxtLink to="/entrar?voltar=/painel" class="link">entre para guardar na nuvem</NuxtLink></span
          >
        </p>
      </div>
      <nav
        class="-mx-4 flex w-[calc(100%+2rem)] gap-1 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:w-[calc(100%+3rem)] sm:px-6 lg:hidden"
        aria-label="Seções do painel"
      >
        <a v-for="s in SECTIONS" :key="s.id" :href="`#${s.id}`" class="chip shrink-0 py-2 hover:text-text">{{
          s.label
        }}</a>
      </nav>
    </div>
    <p v-if="libraryNotice" class="note mt-4 shrink-0" role="status">{{ libraryNotice }}</p>

    <div
      class="mt-6 grid grid-cols-1 items-start gap-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]"
    >
      <!-- O Companion: rosto, conexão, som e luz -->
      <aside
        class="grid grid-cols-1 gap-4 lg:relative lg:max-h-full lg:overflow-y-auto lg:overscroll-contain"
        aria-label="Seu Companion"
      >
        <section class="overflow-hidden rounded-3xl bg-band text-white">
          <div class="device-stage px-8 pt-8 pb-4">
            <div class="mx-auto max-w-[280px]"><CompanionFace :face="face" :look="faceLook" /></div>
          </div>
          <div class="px-6 pb-6">
            <p class="text-center" aria-live="polite">
              <template v-if="face === 'off'">Olhos apagados</template>
              <template v-else>
                <span class="display text-2xl">{{ STATE_INFO[face].label }}</span>
                <span class="block text-sm text-white/65">
                  {{ faceLook ? ANIM_INFO[faceLook.anim] : STATE_INFO[face].hint
                  }}{{ ready ? '' : ' (prévia na tela)' }}
                </span>
              </template>
            </p>
            <div class="mt-5 grid gap-2">
              <button
                v-if="conn === 'connecting'"
                type="button"
                class="btn border border-white/20 text-white hover:bg-white/10"
                @click="c.disconnect"
              >
                Cancelar
              </button>
              <template v-else-if="!ready">
                <button
                  type="button"
                  class="btn-primary"
                  :class="hint === 'ble' && hinted"
                  :disabled="!hasBluetooth"
                  @click="c.connect"
                >
                  <AppIcon name="bluetooth" class="size-4" /> Conectar pelo Bluetooth
                </button>
                <button
                  type="button"
                  class="btn border border-white/20 text-white hover:bg-white/10"
                  :class="hint === 'bridge' && hinted"
                  @click="c.connectBridge"
                >
                  <AppIcon name="plug" class="size-4" /> Conectar pela ponte
                </button>
                <template v-if="devices.length">
                  <select
                    v-if="devices.length > 1"
                    v-model="remoteId"
                    class="input border-white/20 bg-transparent text-white"
                    aria-label="Companion para conectar pela internet"
                  >
                    <option v-for="d in devices" :key="d.id" :value="d.id" class="text-text">{{ d.name }}</option>
                  </select>
                  <button
                    type="button"
                    class="btn border border-white/20 text-white hover:bg-white/10"
                    :class="hint === 'internet' && hinted"
                    @click="connectInternet"
                  >
                    <AppIcon name="cloud" class="size-4" /> Conectar pela internet
                  </button>
                </template>
              </template>
              <button
                v-else
                type="button"
                class="btn border border-white/20 text-white hover:bg-white/10"
                @click="c.disconnect"
              >
                Desconectar
              </button>
            </div>
            <p
              class="mt-4 text-center text-sm"
              :class="ready ? 'text-[#7fe0a0]' : bad ? 'text-[#ffb4a8]' : 'text-white/65'"
              role="status"
            >
              {{ connText }}
            </p>
            <dl v-if="status" class="mt-4 grid grid-cols-2 gap-2 text-sm">
              <div class="rounded-xl bg-white/[0.06] px-3 py-2">
                <dt class="text-white/55">Bateria</dt>
                <dd class="font-medium tabular-nums">{{ battery }}</dd>
              </div>
              <div class="rounded-xl bg-white/[0.06] px-3 py-2">
                <dt class="text-white/55">Firmware</dt>
                <dd class="font-medium tabular-nums">{{ status.fw }}</dd>
              </div>
            </dl>
            <p v-if="!ready" class="mt-4 text-center text-xs text-white/50">
              A ponte é a do plugin e alcança também o simulador do Wokwi. O navegador pode pedir para acessar a rede
              local.
            </p>
          </div>
        </section>

        <section class="card p-5" aria-labelledby="som-e-luz">
          <h2 id="som-e-luz" class="text-lg font-semibold">Som e luz</h2>
          <div class="mt-4 grid gap-4">
            <label class="slider">
              <span>Volume</span>
              <input
                v-model.number="volume"
                type="range"
                min="0"
                max="100"
                :disabled="!ready"
                @input="c.startSlide"
                @change="c.slid(volumeCommand(volume))"
              />
              <output class="tabular-nums">{{ volume }}</output>
            </label>
            <label class="slider">
              <span>Brilho</span>
              <input
                v-model.number="brightness"
                type="range"
                min="5"
                max="100"
                :disabled="!ready"
                @input="c.startSlide"
                @change="c.slid(brightnessCommand(brightness))"
              />
              <output class="tabular-nums">{{ brightness }}</output>
            </label>
          </div>
          <div class="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
            <button type="button" class="btn-danger" :disabled="!ready" @click="powerOpen = true">
              <AppIcon name="power" class="size-4" /> Desligar
            </button>
            <span class="text-sm text-muted">Para ligar, segure o botão dele por 1 s.</span>
          </div>
        </section>

        <section class="card p-5" aria-labelledby="internet-h">
          <h2 id="internet-h" class="text-lg font-semibold">Wi-Fi e acesso remoto</h2>
          <div class="mt-3"><RemoteCard /></div>
        </section>
      </aside>

      <!-- Seções -->
      <div class="grid min-w-0 grid-cols-1 gap-6 lg:relative lg:max-h-full lg:overflow-y-auto">
        <section id="olhos" class="card p-5 sm:p-6" aria-labelledby="olhos-h">
          <h2 id="olhos-h" class="display text-2xl">Olhos</h2>
          <h3 class="mt-5 font-semibold">Testar os estados</h3>
          <div class="mt-3 flex flex-wrap gap-2">
            <button
              v-for="s in STATES"
              :key="s"
              type="button"
              class="btn-ghost"
              :class="{ '!border-brand !bg-brand/10': face === s }"
              :aria-pressed="face === s"
              @click="c.setState(s)"
            >
              <span class="dot" :class="s" aria-hidden="true" />{{ STATE_INFO[s].label }}
            </button>
          </div>
          <p v-if="!ready" class="mt-2 text-sm text-muted">Sem conexão, os botões mudam só os olhos da tela.</p>

          <h3 class="mt-8 font-semibold">Cores de brincadeira</h3>
          <p class="mt-1 text-sm text-body">
            Uma cor na pupila de cima e outra na de baixo, nos dois olhos. Fica até o próximo estado do Claude Code.
          </p>
          <div class="mt-4 grid gap-3 sm:grid-cols-2">
            <ColorField v-model="topColor" label="Em cima" :disabled="!ready" />
            <ColorField v-model="bottomColor" label="Embaixo" :disabled="!ready" />
          </div>
          <div class="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              class="btn-primary"
              :disabled="!ready"
              @click="c.send(colorCommand(topColor, bottomColor))"
            >
              <AppIcon name="palette" class="size-4" /> Acender
            </button>
            <button type="button" class="btn-ghost" :disabled="!ready" @click="c.setState('idle')">Apagar</button>
          </div>

          <h3 class="mt-8 font-semibold">Corrigir os olhos</h3>
          <p class="mt-1 text-sm text-body">
            Cada olho tem duas pupilas, uma em cima da outra. Se um olho foi montado de ponta-cabeça, as animações saem
            invertidas. Ao mudar aqui, a pupila de cima dos dois olhos acende em branco por 2 s: marque o olho em que
            acender a de baixo.
          </p>
          <p v-if="ready && status?.flip === null" class="note mt-3">
            Este firmware ({{ status?.fw }}) ainda não corrige os olhos: grave a versão 1.1.0 ou mais nova.
          </p>
          <div v-else class="mt-3 flex flex-wrap items-center gap-x-6 gap-y-1">
            <label class="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                class="size-5 accent-brand"
                :checked="flipLeft"
                :disabled="!ready"
                @change="c.send(flipCommand(!flipLeft, flipRight))"
              />
              Olho esquerdo invertido
            </label>
            <label class="flex min-h-11 items-center gap-3">
              <input
                type="checkbox"
                class="size-5 accent-brand"
                :checked="flipRight"
                :disabled="!ready"
                @change="c.send(flipCommand(flipLeft, !flipRight))"
              />
              Olho direito invertido
            </label>
            <button
              type="button"
              class="btn-ghost"
              :disabled="!ready"
              @click="c.send(flipCommand(flipLeft, flipRight))"
            >
              Testar
            </button>
          </div>
        </section>

        <section id="estados" class="card p-5 sm:p-6" aria-labelledby="estados-h">
          <h2 id="estados-h" class="display text-2xl">Cores e animações dos estados</h2>
          <div class="mt-3"><LooksCard v-model="looks" /></div>
        </section>

        <section id="sons" class="card p-5 sm:p-6" aria-labelledby="sons-h">
          <h2 id="sons-h" class="display text-2xl">Sons dos estados</h2>
          <div class="mt-3"><SoundsCard v-model="sounds" /></div>
        </section>

        <section id="presets" class="card p-5 sm:p-6" aria-labelledby="presets-h">
          <h2 id="presets-h" class="display text-2xl">Presets</h2>
          <p v-if="presetNotice" class="note mt-3" role="status">{{ presetNotice }}</p>
          <div class="mt-4">
            <PresetsCard
              v-model:top="topColor"
              v-model:bottom="bottomColor"
              v-model:looks="looks"
              v-model:sounds="sounds"
              v-model:notice="presetNotice"
            />
          </div>
        </section>

        <section id="musicas" class="card p-5 sm:p-6" aria-labelledby="musicas-h">
          <h2 id="musicas-h" class="display text-2xl">Músicas</h2>
          <p class="mt-1 text-sm text-body">Os olhos piscam junto. Um toque no botão do Companion para.</p>
          <div class="mt-4 flex flex-wrap gap-2">
            <button
              v-for="(name, i) in SONGS"
              :key="name"
              type="button"
              class="btn-ghost"
              :disabled="!ready"
              @click="c.send(musicCommand(i + 1))"
            >
              {{ name }}
            </button>
          </div>
        </section>

        <section id="suas-musicas" class="card p-5 sm:p-6" aria-labelledby="suas-h">
          <h2 id="suas-h" class="display text-2xl">Suas músicas</h2>
          <p v-if="songNotice" class="note mt-3" role="status">{{ songNotice }}</p>
          <div class="mt-4"><MySongsCard v-model:notice="songNotice" /></div>
        </section>

        <section id="superpoderes" class="card p-5 sm:p-6" aria-labelledby="poderes-h">
          <h2 id="poderes-h" class="display text-2xl">Superpoderes</h2>
          <div class="mt-4 grid gap-4 sm:grid-cols-2">
            <div class="rounded-2xl border border-line bg-raised p-4">
              <h3 class="font-semibold text-brand-ink">Cabeça</h3>
              <p class="mt-1 text-sm text-body">
                Três pinos (VLED, dados, GND) que continuam a corrente dos olhos: LEDs endereçáveis ligados ali acendem
                junto. Um chapéu de Natal, uma antena, uma coroa.
              </p>
            </div>
            <div class="rounded-2xl border border-line bg-raised p-4">
              <h3 class="font-semibold text-brand-ink">Costas</h3>
              <p class="mt-1 text-sm text-body">
                Conector I2C no padrão Qwiic/STEMMA QT (GND, 3V3, SDA no D4, SCL no D5) para sensores e telinhas.
              </p>
              <p class="mt-2 text-sm text-muted">
                <template v-if="!status">Conecte para ver o que está ligado.</template>
                <template v-else-if="status.i2c.length">Encontrados: {{ status.i2c.map(hex).join(', ') }}.</template>
                <template v-else>Nada ligado agora.</template>
              </p>
            </div>
          </div>
        </section>

        <section id="claude-code" class="card p-5 sm:p-6" aria-labelledby="cc-h">
          <h2 id="cc-h" class="display text-2xl">Ligar ao Claude Code</h2>
          <ol class="mt-4 grid list-decimal grid-cols-1 gap-2 pl-5 text-body marker:text-muted">
            <li>
              Instale o plugin:
              <pre
                class="mt-2 overflow-x-auto rounded-xl border border-line bg-raised p-3 font-mono text-[13px]"
                translate="no"
              >
claude plugin marketplace add patogordo/ClaudeCodeCompanion
claude plugin install companion@companion</pre>
            </li>
            <li>
              Abra o Claude Code. A ponte sobe sozinha e procura o Companion, pelo cabo USB ou pelo Bluetooth; no macOS,
              permita o Bluetooth para o terminal na primeira vez.
            </li>
            <li>Os olhos passam a acompanhar o Claude. Este painel pode ficar aberto ao mesmo tempo.</li>
          </ol>
          <table class="mt-5 w-full text-sm">
            <caption class="sr-only">
              Quando cada estado aparece
            </caption>
            <tbody>
              <tr v-for="s in STATES" :key="s" class="border-t border-line">
                <th scope="row" class="py-2.5 pr-4 text-left font-medium whitespace-nowrap">
                  <span class="dot mr-2 inline-block align-middle" :class="s" aria-hidden="true" />{{
                    STATE_INFO[s].label
                  }}
                </th>
                <td class="py-2.5 text-body">{{ STATE_INFO[s].when }}</td>
              </tr>
            </tbody>
          </table>
          <p v-if="via === 'bridge'" class="mt-3 text-sm text-muted">Você está conectado pela ponte do plugin.</p>
        </section>

        <InstallBanner />
      </div>
    </div>

    <ConfirmDialog
      v-model:open="powerOpen"
      title="Desligar o Companion?"
      text="Os olhos fecham e ele para de ouvir o Claude Code. Para ligar de novo, segure o botão dele por 1 s."
      action="Desligar"
      danger
      @confirm="c.send('off')"
    />
  </div>
</template>

<style scoped>
.device-stage {
  background-image: radial-gradient(70% 60% at 50% 45%, rgb(217 119 87 / 0.18), transparent 70%);
}
.slider {
  display: grid;
  grid-template-columns: 64px 1fr 36px;
  align-items: center;
  gap: 12px;
  min-height: 44px;
}
.slider input {
  width: 100%;
  accent-color: var(--brand);
}
.slider output {
  text-align: right;
}
.dot {
  display: inline-block;
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.dot.idle {
  background: var(--diffuser);
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.2);
}
.dot.thinking {
  background: linear-gradient(90deg, var(--yellow), var(--orange));
}
.dot.done {
  background: var(--green);
}
.dot.question {
  background: var(--blue);
}
.dot.error {
  background: var(--red);
}
section[id] {
  scroll-margin-top: 5.5rem;
}
</style>
