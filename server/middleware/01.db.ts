// Conecta ao Mongo antes das rotas da API; se não der, responde 503 com mensagem clara
export default defineEventHandler(async event => {
  if (!(event.path || '').startsWith('/api/')) return
  try {
    await connectMongo()
  } catch (err) {
    console.error('[mongo] sem conexão:', err instanceof Error ? err.message : err)
    fail(503, 'O banco de dados está fora do ar. Tente de novo em instantes.')
  }
})
