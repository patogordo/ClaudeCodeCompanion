import { createAuthClient } from 'better-auth/vue'
import { passkeyClient } from '@better-auth/passkey/client'

// Contas (Better Auth, opcionais): o cliente das rotas /api/auth e quem está no painel (/api/me), compartilhado entre o
// cabeçalho e as páginas.
export const authClient = createAuthClient({ basePath: '/api/auth', plugins: [passkeyClient()] })

export interface Me {
  account: { id: string; name: string; email: string; emailVerified: boolean } | null
  providers: ('google' | 'github')[]
}

export function useMe() {
  const me = useState<Me | null>('me', () => null)
  async function refreshMe(): Promise<Me | null> {
    try {
      me.value = await $fetch<Me>('/api/me')
    } catch {
      // sem servidor ou sem banco: o painel segue sem conta
      me.value ??= { account: null, providers: [] }
    }
    return me.value
  }
  async function signOut() {
    await authClient.signOut().catch(() => {})
    await refreshMe()
    await navigateTo('/')
  }
  return { me, refreshMe, signOut }
}

const AUTH_ERRORS: Record<string, string> = {
  INVALID_EMAIL_OR_PASSWORD: 'E-mail ou senha não conferem.',
  INVALID_EMAIL: 'Esse e-mail não parece válido.',
  INVALID_PASSWORD: 'Senha incorreta.',
  EMAIL_NOT_VERIFIED: 'Confirme o e-mail antes de entrar. Mandamos o link de novo para a sua caixa de entrada.',
  USER_ALREADY_EXISTS: 'Já existe uma conta com esse e-mail. Entre, ou peça uma senha nova.',
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: 'Já existe uma conta com esse e-mail. Entre, ou peça uma senha nova.',
  PASSWORD_TOO_SHORT: 'A senha precisa de pelo menos 8 caracteres.',
  PASSWORD_TOO_LONG: 'A senha é longa demais.',
  INVALID_TOKEN: 'O link venceu ou já foi usado. Peça outro.',
  SESSION_EXPIRED: 'Por segurança, entre de novo e repita a ação.',
  CREDENTIAL_ACCOUNT_NOT_FOUND: 'Esta conta ainda não tem senha. Use "Esqueci a senha" para criar uma.',
  SOCIAL_ACCOUNT_ALREADY_LINKED: 'Essa conta já está ligada a outro usuário.',
  FAILED_TO_UNLINK_LAST_ACCOUNT: 'Essa é a única forma de entrar: ligue outra antes de tirar esta.',
  TOO_MANY_REQUESTS: 'Muitas tentativas seguidas. Espere um minuto e tente de novo.',
}

// Mensagem de um erro do Better Auth em português (pelo código; senão, genérica)
export function authError(error: { code?: string; status?: number; message?: string } | null | undefined): string {
  const code = error?.status === 429 ? 'TOO_MANY_REQUESTS' : error?.code
  return (code && AUTH_ERRORS[code]) || 'Não deu certo. Tente de novo em instantes.'
}

// Erro de $fetch da nossa API: a mensagem já vem em português
export function apiError(err: unknown): string {
  const e = err as { data?: { message?: string; data?: { message?: string } } }
  return e.data?.data?.message ?? e.data?.message ?? 'Não deu certo. Confira a conexão e tente de novo.'
}

// Só caminhos do próprio site (evita redirecionar para fora depois do login)
export function safeRedirect(value: unknown): string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') ? value : '/painel'
}
