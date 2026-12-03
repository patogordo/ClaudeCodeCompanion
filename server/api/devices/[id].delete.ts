// Desliga o Companion da conta: o servidor esquece a chave e para de mandar comandos para ele
export default defineEventHandler(async event => {
  const { id } = await requireUser(event)
  const result = await cols().devices.deleteOne({ userId: id, deviceId: getRouterParam(event, 'id') })
  if (!result.deletedCount) fail(404, 'Companion não encontrado na sua conta.')
  return { ok: true }
})
