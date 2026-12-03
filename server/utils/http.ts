import type { H3Event } from 'h3'
import type { z } from 'zod'

// Erro com a mensagem em português, que o cliente mostra como veio
export function fail(statusCode: number, message: string): never {
  throw createError({ statusCode, message, data: { message } })
}

export async function parseBody<T extends z.ZodType>(event: H3Event, schema: T): Promise<z.output<T>> {
  let body: unknown
  try {
    body = await readBody(event)
  } catch {
    fail(400, 'O corpo da requisição não é um JSON válido.')
  }
  const result = schema.safeParse(body ?? {})
  if (!result.success) fail(400, result.error.issues[0]?.message ?? 'Dados inválidos.')
  return result.data
}

// NUXT_TRUST_PROXY=1: atrás de um proxy que reescreve os X-Forwarded-* (a Vercel). Texto, porque o Nitro converte "1"
export function trustsProxy(event?: H3Event): boolean {
  return String(useRuntimeConfig(event).trustProxy) === '1'
}

export function clientIp(event: H3Event): string {
  return getRequestIP(event, { xForwardedFor: trustsProxy(event) }) ?? 'unknown'
}
