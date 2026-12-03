<script setup lang="ts">
// Wi-Fi e acesso remoto: conectado pela USB ou pelo BLE, o painel manda o Wi-Fi e o broker MQTT ao Companion
// (netCommands), lê o id e a chave pelo pair e liga o Companion à conta. Depois, de qualquer lugar, o painel (e o
// Claude, pelo conector MCP) manda nele pela internet. As senhas vão só para o Companion; o site guarda a chave dele.
import { NET_TEXT, netCommands } from '#shared/protocol'
import type { Device } from '~/composables/useCompanion'

const { ready, via, status, send, pair, devices, loadDevices, connectRemote, conn } = useCompanion()
const { me } = useMe()
const ssid = ref('')
const pass = ref('')
const showPass = ref(false)
const name = ref('Meu Companion')
const busy = ref(false)
const notice = ref('')
const removing = ref<Device | null>(null)
const local = computed(() => ready.value && via.value !== 'internet')
const linked = computed(() => devices.value.some(d => d.id === status.value?.id))

watch(
  () => me.value?.account?.id,
  id => (id ? loadDevices() : (devices.value = [])),
  { immediate: true },
)

async function save() {
  busy.value = true
  notice.value = ''
  try {
    const broker = await $fetch<{ host: string; user: string; pass: string }>('/api/devices/provision')
    await send(
      ...netCommands({ ssid: ssid.value, pass: pass.value, host: broker.host, user: broker.user, mpass: broker.pass }),
    )
    const p = await pair()
    if (!p) throw new Error('O Companion não respondeu ao pareamento. Confira se o firmware é o 1.5.0 ou mais novo.')
    await $fetch('/api/devices', { method: 'POST', body: { ...p, name: name.value } })
    await loadDevices()
    pass.value = ''
    notice.value = 'Salvo. O Companion entra no Wi-Fi em alguns segundos e fica ligado à sua conta.'
  } catch (e) {
    notice.value = e instanceof Error && !('data' in e) ? e.message : apiError(e)
  }
  busy.value = false
}

async function forget() {
  await send('wifi forget')
  notice.value = 'O Companion esqueceu o Wi-Fi.'
}

async function unlink() {
  const d = removing.value
  if (!d) return
  try {
    await $fetch(`/api/devices/${d.id}`, { method: 'DELETE' })
    await loadDevices()
    notice.value = `${d.name} saiu da sua conta.`
  } catch (e) {
    notice.value = apiError(e)
  }
}
</script>

<template>
  <div>
    <p v-if="!me?.account" class="text-sm text-body">
      Com o Companion no Wi-Fi, você manda nele de qualquer lugar, pelo painel ou pelo app do Claude.
      <NuxtLink to="/entrar?voltar=/painel" class="link">Entre na sua conta</NuxtLink> para começar.
    </p>
    <template v-else>
      <p v-if="notice" class="note" role="status">{{ notice }}</p>
      <p v-if="local && status?.net === null" class="note mt-3">
        Este firmware ({{ status?.fw }}) ainda não tem Wi-Fi: grave a versão 1.5.0 ou mais nova.
      </p>
      <form v-else-if="local" class="mt-3 grid gap-3" @submit.prevent="save">
        <p class="text-sm text-body">
          <AppIcon name="wifi" class="mr-1 inline size-4 align-[-2px]" />
          {{ status?.net ? NET_TEXT[status.net] : '' }}{{ status?.rssi ? ` (sinal ${status.rssi} dBm)` : '' }}
          <template v-if="linked"> · ligado à sua conta</template>
        </p>
        <div>
          <label class="label" for="wifi-ssid">Nome da rede (2,4 GHz)</label>
          <input id="wifi-ssid" v-model="ssid" class="input" maxlength="32" autocomplete="off" required />
        </div>
        <div>
          <label class="label" for="wifi-pass">Senha do Wi-Fi</label>
          <div class="flex gap-2">
            <input
              id="wifi-pass"
              v-model="pass"
              class="input"
              :type="showPass ? 'text' : 'password'"
              maxlength="64"
              autocomplete="off"
            />
            <button
              type="button"
              class="btn-ghost shrink-0"
              :aria-pressed="showPass"
              :aria-label="showPass ? 'Esconder a senha' : 'Mostrar a senha'"
              @click="showPass = !showPass"
            >
              <AppIcon name="eye" class="size-4" />
            </button>
          </div>
        </div>
        <div>
          <label class="label" for="device-name">Nome do Companion</label>
          <input id="device-name" v-model="name" class="input" maxlength="40" required />
        </div>
        <div class="flex flex-wrap gap-2">
          <button type="submit" class="btn-primary" :disabled="busy">
            <AppIcon name="wifi" class="size-4" /> {{ busy ? 'Salvando…' : 'Salvar no Companion' }}
          </button>
          <button v-if="status?.net !== 'off'" type="button" class="btn-ghost" @click="forget">Esquecer o Wi-Fi</button>
        </div>
        <p class="text-xs text-muted">
          A senha vai só para o Companion, pelo {{ via === 'ble' ? 'Bluetooth' : 'cabo' }}; o site não guarda.
        </p>
      </form>
      <p v-else class="mt-1 text-sm text-body">
        Para pôr o Companion no Wi-Fi, conecte pelo Bluetooth ou pela ponte (cabo USB).
      </p>

      <ul v-if="devices.length" class="mt-4 grid gap-2">
        <li
          v-for="d in devices"
          :key="d.id"
          class="flex flex-wrap items-center gap-2 rounded-2xl border border-line bg-raised p-3"
        >
          <span class="min-w-0 flex-1 font-medium">{{ d.name }}</span>
          <button
            v-if="!ready"
            type="button"
            class="btn-ghost"
            :disabled="conn === 'connecting'"
            @click="connectRemote(d)"
          >
            <AppIcon name="cloud" class="size-4" /> Conectar pela internet
          </button>
          <button type="button" class="btn-ghost" :aria-label="`Tirar ${d.name} da conta`" @click="removing = d">
            <AppIcon name="trash" class="size-4" />
          </button>
        </li>
      </ul>
    </template>

    <ConfirmDialog
      :open="!!removing"
      title="Tirar o Companion da conta?"
      text="O site esquece a chave dele e para de mandar comandos pela internet, inclusive pelo Claude. Para ligar de novo, salve o Wi-Fi com ele conectado."
      action="Tirar"
      danger
      @update:open="v => !v && (removing = null)"
      @confirm="unlink"
    />
  </div>
</template>
