import { z } from 'zod'

// Liga um Companion à conta com o id e a chave que o painel leu pelo pair (USB ou BLE): quem tem o Companion na mão é
// o dono. Ligar de novo (na mesma conta ou em outra) troca o dono e o nome; o contador recomeça do relógio, sempre
// acima do último que o Companion aceitou.
const body = z.object({
  id: z.string().regex(/^[0-9a-f]{32}$/, 'Id inválido.'),
  key: z.string().regex(/^[0-9a-f]{64}$/, 'Chave inválida.'),
  name: z.string().trim().min(1, 'Dê um nome ao Companion.').max(40, 'Nome longo demais.'),
})

export default defineEventHandler(async event => {
  const user = await requireUser(event)
  rateLimit(`devices:${user.id}`, 20, 60_000)
  const { id, key, name } = await parseBody(event, body)
  if ((await cols().devices.countDocuments({ userId: user.id, deviceId: { $ne: id } })) >= 10)
    fail(400, 'Uma conta liga até 10 Companions.')
  await cols().devices.updateOne(
    { deviceId: id },
    {
      $set: { userId: user.id, key: sealKey(key), name, counter: Date.now() },
      $setOnInsert: { createdAt: new Date() },
    },
    { upsert: true },
  )
  return { id, name }
})
