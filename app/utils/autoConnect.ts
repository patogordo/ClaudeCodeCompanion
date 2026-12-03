// Conexão automática ao abrir o painel: o que tentar, a partir do último jeito que conectou (guardado neste navegador)
export type Via = 'ble' | 'bridge' | 'internet'

// O Companion da conta para a internet: o último usado, senão o primeiro
export function pickDevice<D extends { id: string }>(devices: D[], lastId: string | null): D | null {
  return devices.find(d => d.id === lastId) ?? devices[0] ?? null
}

// Uma tentativa só por abertura: o último jeito e, se falhar e a conta tiver um Companion, a internet
export function autoPlan(last: Via | null, hasDevice: boolean): Via[] {
  if (!last) return [] // primeira visita: espera o clique
  if (last === 'internet') return hasDevice ? ['internet'] : []
  return hasDevice ? [last, 'internet'] : [last]
}
