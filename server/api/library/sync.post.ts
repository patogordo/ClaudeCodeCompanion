import { syncBody } from '#shared/library'

// Ao entrar: junta à conta o que estava salvo no aparelho, sem duplicar, e devolve a biblioteca com as contas
export default defineEventHandler(async event => {
  const { id } = await requireUser(event)
  rateLimit(`library:${id}`, 60, 60_000)
  const { songs, presets } = await parseBody(event, syncBody)
  const [s, p] = await Promise.all([joinItems(id, 'songs', songs), joinItems(id, 'presets', presets)])
  return { library: await readLibrary(id), added: s.added + p.added, skipped: s.skipped + p.skipped }
})
