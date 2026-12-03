import { randomInt } from 'node:crypto'

// Resposta de tempo constante: o tempo não pode contar o que aconteceu lá dentro (ex.: se um e-mail tem conta, que é
// quando o envio pelo SMTP demora). Cada resposta sai num instante sorteado entre `min` e `min + spread`; se o trabalho
// demorar mais que isso, sai quando ele acabar, até `max`. Passou de `max` (ou o trabalho falhou), responde com
// `fallback()`, e o trabalho que ainda corre vai para `keep` (no servidor, event.waitUntil, para não ser cortado).
export async function steady<T>(
  work: Promise<T>,
  fallback: () => T,
  keep: (pending: Promise<unknown>) => void,
  { min = 8000, spread = 4000, max = 15000 } = {},
): Promise<T> {
  const start = Date.now()
  const target = min + randomInt(spread + 1)
  const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))
  const settled = work.then(
    value => ({ value }),
    () => ({ value: fallback() }),
  )
  const outcome = await Promise.race([settled, sleep(max).then(() => null)])
  if (!outcome) {
    keep(settled)
    return fallback()
  }
  const wait = target - (Date.now() - start)
  if (wait > 0) await sleep(wait)
  return outcome.value
}
