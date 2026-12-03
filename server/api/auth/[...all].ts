// Rotas das contas (Better Auth): login, cadastro, confirmação de e-mail, senha nova, passkeys e retorno do OAuth
// (/api/auth/callback/google e /api/auth/callback/github). Ver server/utils/auth.ts.
// O Better Auth conta os limites pelo CLIENT_IP_HEADER, sempre reescrito aqui com o IP em que o app confia.
//
// O pedido de senha nova responde igual e no mesmo tempo, tenha o e-mail conta ou não (server/utils/steady.ts).
const RESET_PATH = '/api/auth/request-password-reset'
const resetDone = () =>
  Response.json({ status: true, message: 'If this email exists in our system, check your email for the reset link' })

export default defineEventHandler(event => {
  const request = toWebRequest(event)
  const headers = new Headers(request.headers)
  headers.set(CLIENT_IP_HEADER, clientIp(event).replace(/^::ffff:(?=\d{1,3}(?:\.\d{1,3}){3}$)/i, ''))
  const response = auth().handler(new Request(request, { headers }))
  if (new URL(request.url).pathname !== RESET_PATH) return response
  return steady(
    response.then(r => (r.status >= 500 ? resetDone() : r)),
    resetDone,
    pending => event.waitUntil(pending),
  )
})
