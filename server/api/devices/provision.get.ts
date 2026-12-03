// O endereço e o usuário do broker MQTT, para o painel mandar ao Companion pela USB ou pelo BLE (nada disso fica no
// firmware nem no repositório). shortcut: o plano do broker tem um usuário só, igual para todos os Companions; a
// assinatura dos comandos (shared/remote.ts) é o que impede um de mandar no outro. Com plano maior, um usuário por conta.
export default defineEventHandler(async event => {
  const { id } = await requireUser(event)
  rateLimit(`provision:${id}`, 10, 60 * 60_000)
  const { host, user, pass } = brokerSettings()
  return { host, user, pass }
})
