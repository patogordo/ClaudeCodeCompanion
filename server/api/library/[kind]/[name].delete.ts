// Apaga uma música ou um preset pelo nome e devolve a biblioteca
export default defineEventHandler(async event => {
  const kind = kindParam(event)
  const { id } = await requireUser(event)
  rateLimit(`library:${id}`, 60, 60_000)
  const name = getRouterParam(event, 'name', { decode: true }) ?? ''
  await getDb().collection(kind).deleteOne({ userId: id, name })
  return readLibrary(id)
})
