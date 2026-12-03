import { z } from 'zod'

// Manda comandos ao Companion pela internet: os mesmos do painel (shared/remote.ts), assinados e em ordem
const body = z.object({ commands: z.array(z.string().max(31)).min(1).max(120) })

export default defineEventHandler(async event => {
  const user = await requireUser(event)
  rateLimit(`command:${user.id}`, 60, 60_000)
  const { commands } = await parseBody(event, body)
  await sendRemote(user.id, getRouterParam(event, 'id') ?? '', commands)
  return { ok: true }
})
