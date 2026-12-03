// O último status que o Companion publicou (retido no broker), ou { online: false }
export default defineEventHandler(async event => {
  const user = await requireUser(event)
  rateLimit(`status:${user.id}`, 60, 60_000)
  const device = await ownDevice(user.id, getRouterParam(event, 'id') ?? '')
  const status = await remoteStatus(device.deviceId)
  return status ? { online: true, status } : { online: false }
})
