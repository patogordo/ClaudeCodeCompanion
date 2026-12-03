import type { H3Event } from 'h3'
import { betterAuth } from 'better-auth'
import { mongodbAdapter } from 'better-auth/adapters/mongodb'
import { passkey } from '@better-auth/passkey'
import { jwt } from 'better-auth/plugins'
import { mcp } from '@better-auth/mcp'

// Contas (Better Auth), opcionais: e-mail e senha (com confirmação do e-mail e senha nova por SMTP), Google, GitHub e
// passkeys. Rotas em /api/auth/* (server/api/auth/[...all].ts); o retorno do OAuth em /api/auth/callback/<provedor>.
//
// Variáveis: BETTER_AUTH_SECRET (obrigatória), BETTER_AUTH_URL (endereço público: define o domínio das passkeys e os
// links dos e-mails), GOOGLE_CLIENT_ID/SECRET e GITHUB_CLIENT_ID/SECRET (cada provedor só aparece se estiver definido).
// BETTER_AUTH_TRUSTED_ORIGINS: outros endereços aceitos, separados por vírgula.

function providers() {
  const env = process.env
  return {
    ...(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
      ? { github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET } }
      : {}),
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            clientId: env.GOOGLE_CLIENT_ID,
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            prompt: 'select_account' as const,
          },
        }
      : {}),
  }
}

export function authProviders(): ('github' | 'google')[] {
  return Object.keys(providers()) as ('github' | 'google')[]
}

function createAuth() {
  const env = process.env
  const trusted = [env.NUXT_SITE_URL, ...(env.BETTER_AUTH_TRUSTED_ORIGINS ?? '').split(',')]
    .map(o => o?.trim())
    .filter((o): o is string => !!o)
  return betterAuth({
    appName: 'Claude Code Companion',
    basePath: '/api/auth',
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: trusted,
    secret: env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(getDb(), { client: getMongo() }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }, request) => {
        await sendActionMail('reset', user.email, url, mailClient(request))
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      // O link pode ser aberto em outro aparelho: confirmar não entra na conta, a pessoa entra com a senha depois
      autoSignInAfterVerification: false,
      sendVerificationEmail: async ({ user, url }, request) => {
        await sendActionMail('verify', user.email, url, mailClient(request))
      },
    },
    socialProviders: providers(),
    // Google e GitHub com o mesmo e-mail caem na mesma conta
    account: { accountLinking: { enabled: true, trustedProviders: ['google', 'github'] } },
    user: {
      deleteUser: {
        enabled: true,
        // A biblioteca vai junto com a conta
        afterDelete: async user => {
          const c = cols()
          await Promise.all([
            c.songs.deleteMany({ userId: user.id }),
            c.presets.deleteMany({ userId: user.id }),
            c.devices.deleteMany({ userId: user.id }),
          ])
        },
      },
    },
    session: {
      expiresIn: 30 * 24 * 60 * 60,
      updateAge: 24 * 60 * 60,
      cookieCache: { enabled: true, maxAge: 5 * 60 },
    },
    // Os limites contam pelo IP em que o app confia (server/api/auth/[...all].ts), nunca por um cabeçalho do cliente
    advanced: { cookiePrefix: 'companion', ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] } },
    plugins: [
      passkey({ rpName: 'Claude Code Companion' }),
      // OAuth 2.1 para o conector do Claude (server/api/mcp.ts): registro dinâmico do cliente, login no /entrar e a
      // permissão no /autorizar. Os tokens são JWT presos ao recurso /api/mcp.
      jwt(),
      mcp({
        resource: mcpResource(),
        loginPage: '/entrar',
        consentPage: '/autorizar',
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
      }),
    ],
  })
}

export const mcpResource = () => `${process.env.BETTER_AUTH_URL}/api/mcp`

type Auth = ReturnType<typeof createAuth>
let instance: Auth | null = null

export function auth(): Auth {
  return (instance ??= createAuth())
}

export interface AccountUser {
  id: string
  name: string
  email: string
  emailVerified: boolean
}

// Conta da requisição, ou null (o painel funciona sem conta)
export async function sessionUser(event: H3Event): Promise<AccountUser | null> {
  if (!getRequestHeader(event, 'cookie')?.includes('companion.session_token')) return null
  const result = await auth()
    .api.getSession({ headers: event.headers, returnHeaders: true })
    .catch(() => null)
  if (!result?.response) return null
  // Cookies renovados pelo Better Auth vão junto da resposta
  for (const cookie of result.headers.getSetCookie()) appendResponseHeader(event, 'set-cookie', cookie)
  const { id, name, email, emailVerified } = result.response.user
  return { id, name, email, emailVerified }
}

export async function requireUser(event: H3Event): Promise<AccountUser> {
  const user = await sessionUser(event)
  if (!user) fail(401, 'Entre na sua conta para salvar na nuvem.')
  return user
}
