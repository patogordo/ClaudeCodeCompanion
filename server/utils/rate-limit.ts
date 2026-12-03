// Rate limit em memória (janela fixa). shortcut: vale por instância da função; com tráfego de verdade, troque por Redis.
const buckets = new Map<string, { count: number; resetAt: number }>()

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now()
  if (buckets.size > 10_000) for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
  let b = buckets.get(key)
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs }
    buckets.set(key, b)
  }
  if (++b.count > limit) fail(429, 'Muitas requisições seguidas. Espere um pouco e tente de novo.')
}
