// Cabeçalhos de segurança, CSP e, na API, proteção CSRF e limite do corpo.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const MAX_BODY = 8 * 1024
// A biblioteca recebe até 50 músicas de uma vez (300 notas cada)
const MAX_LIBRARY_BODY = 512 * 1024
// O conector do Claude chama de servidor para servidor, sem cookie nem Origin: o MCP com o token no Authorization e o
// OAuth com o PKCE ou a credencial do cliente. Sem cookie, não há CSRF a temer.
const MACHINE = /^\/api\/(mcp|auth\/oauth2\/(token|register|revoke|introspect))$/

const CSP = [
  `default-src 'self'`,
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com`,
  `style-src 'self' 'unsafe-inline'`,
  `img-src 'self' data: blob: https://*.google-analytics.com https://*.googletagmanager.com`,
  `font-src 'self' data:`,
  // A ponte do plugin (plugin/bin/companion bridge) e o Google Analytics, só com o consentimento
  `connect-src 'self' http://localhost:47321 http://127.0.0.1:47321 https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com`,
  `media-src 'self'`,
  `worker-src 'self'`,
  `manifest-src 'self'`,
  `object-src 'none'`,
  `base-uri 'self'`,
  `form-action 'self'`,
  `frame-ancestors 'none'`,
].join('; ')

export default defineEventHandler(event => {
  setResponseHeaders(event, {
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  })
  // Em dev o Vite precisa de inline e websocket próprios
  if (!import.meta.dev) setResponseHeader(event, 'Content-Security-Policy', CSP)

  const path = event.path || ''
  if (!path.startsWith('/api/')) return
  setResponseHeader(event, 'Cache-Control', 'no-store')
  if (SAFE_METHODS.has(event.method.toUpperCase())) return
  const length = Number(getRequestHeader(event, 'content-length') ?? 0)
  if (length > (path.startsWith('/api/library') ? MAX_LIBRARY_BODY : MAX_BODY)) fail(413, 'Dados grandes demais.')
  if (MACHINE.test(path.split('?')[0]!)) return

  // CSRF: escrita só do próprio site
  const site = getRequestHeader(event, 'sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'none') fail(403, 'Origem não permitida.')
  const origin = getRequestHeader(event, 'origin')
  const host = getRequestHost(event, { xForwardedHost: trustsProxy(event) })
  let originHost: string | null = null
  try {
    originHost = origin ? new URL(origin).host : null
  } catch {}
  if (!originHost || originHost !== host) fail(403, 'Origem não permitida.')

  if (length > 0 && !(getRequestHeader(event, 'content-type') ?? '').toLowerCase().startsWith('application/json'))
    fail(415, 'Mande os dados em JSON.')
  if (getRequestHeader(event, 'transfer-encoding')) fail(411, 'Falta o tamanho do corpo.')
})
