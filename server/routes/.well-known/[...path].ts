// Descoberta do OAuth para o conector do Claude, servida pelo Better Auth (plugin mcp em server/utils/auth.ts):
// /.well-known/oauth-protected-resource[/api/mcp] e /.well-known/oauth-authorization-server/api/auth. O emissor fica
// em /api/auth, mas há cliente que procura na raiz: a raiz responde o mesmo documento.
const ROOT: Record<string, string> = {
  '/.well-known/oauth-authorization-server': '/.well-known/oauth-authorization-server/api/auth',
  '/.well-known/openid-configuration': '/api/auth/.well-known/openid-configuration',
}

export default defineEventHandler(event => {
  const request = toWebRequest(event)
  const url = new URL(request.url)
  const to = ROOT[url.pathname]
  return auth().handler(to ? new Request(new URL(to, url), { headers: request.headers }) : request)
})
