// Os Companions ligados à conta, para o acesso pela internet
export default defineEventHandler(async event => {
  const { id } = await requireUser(event)
  const devices = await cols()
    .devices.find({ userId: id }, { projection: { deviceId: 1, name: 1, createdAt: 1 } })
    .sort({ createdAt: 1 })
    .toArray()
  return devices.map(d => ({ id: d.deviceId, name: d.name, createdAt: d.createdAt }))
})
