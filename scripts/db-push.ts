// Cria os índices (únicos e TTL) no banco do DATABASE_URL, com a mesma definição do servidor (server/utils/db.ts).
// Pode rodar quantas vezes quiser. Uso: pnpm db:push (lê o .env) ou pnpm db:push:prod (lê o .env.production).
import { cols, ensureIndexes, getMongo } from '../server/utils/db.ts'

const url = process.env.DATABASE_URL
if (!url) {
  console.error('DATABASE_URL não definida.')
  process.exit(1)
}

console.log(`Conectando em ${url.replace(/\/\/[^@/]*@/, '//***@')}…`)
try {
  await getMongo().db().command({ ping: 1 })
  await ensureIndexes()
  for (const c of Object.values(cols())) {
    const indexes = await c.listIndexes().toArray()
    console.log(`✔ ${c.collectionName}: ${indexes.map(i => i.name).join(', ')}`)
  }
  console.log('Banco pronto.')
} catch (err) {
  console.error('Falhou:', err instanceof Error ? err.message : err)
  process.exitCode = 1
} finally {
  await getMongo().close()
}
