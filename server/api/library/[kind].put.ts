import { presetsBody, songsBody } from '#shared/library'

// Salva músicas ou presets (o mesmo nome troca o que já existe) e devolve a biblioteca
export default defineEventHandler(async event => {
  const kind = kindParam(event)
  const { id } = await requireUser(event)
  rateLimit(`library:${id}`, 60, 60_000)
  const { items } = await parseBody(event, kind === 'songs' ? songsBody : presetsBody)
  await upsertItems(id, kind, items)
  return readLibrary(id)
})
