// Índices no boot, sem segurar a subida (em produção, rode também pnpm db:push uma vez)
export default defineNitroPlugin(() => {
  if (!process.env.DATABASE_URL) return
  connectMongo()
    .then(() => ensureIndexes())
    .catch(err => console.error('[mongo] falha ao preparar o banco:', err instanceof Error ? err.message : err))
})
