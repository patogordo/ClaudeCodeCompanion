import type { H3Event } from 'h3'
import { LIMITS, joinByName, upsertByName, type Kind, type Library } from '#shared/library'

// Músicas e presets de cada conta, um documento por item (nome único por conta). A validação já passou pelo zod.
const LABEL: Record<Kind, string> = { songs: 'músicas', presets: 'presets' }
const HIDDEN = { projection: { _id: 0, userId: 0, updatedAt: 0 } }

export function kindParam(event: H3Event): Kind {
  const kind = getRouterParam(event, 'kind')
  if (kind !== 'songs' && kind !== 'presets') fail(404, 'Não existe essa lista.')
  return kind
}

const collection = (kind: Kind) => getDb().collection<{ name: string; userId: string }>(kind)

async function readKind(userId: string, kind: Kind) {
  return collection(kind).find({ userId }, HIDDEN).sort({ _id: 1 }).toArray()
}

export async function readLibrary(userId: string): Promise<Library> {
  const [songs, presets] = await Promise.all([readKind(userId, 'songs'), readKind(userId, 'presets')])
  return { songs, presets } as unknown as Library
}

// O mesmo nome troca o que existe; passou do limite, nada muda
export async function upsertItems(userId: string, kind: Kind, items: { name: string }[]) {
  const current = await readKind(userId, kind)
  try {
    upsertByName(current, items, LIMITS[kind], LABEL[kind])
  } catch (e) {
    fail(400, (e as Error).message)
  }
  const now = new Date()
  await collection(kind).bulkWrite(
    items.map(item => ({
      updateOne: {
        filter: { userId, name: item.name },
        update: { $set: { ...item, userId, updatedAt: now } },
        upsert: true,
      },
    })),
  )
}

// Ao entrar: o que estava no aparelho entra sem duplicar (nome repetido fica com o da conta)
export async function joinItems(userId: string, kind: Kind, device: { name: string }[]) {
  if (!device.length) return { added: 0, skipped: 0 }
  const { added, skipped } = joinByName(await readKind(userId, kind), device, LIMITS[kind])
  if (added.length) {
    const now = new Date()
    await collection(kind)
      .insertMany(
        added.map(item => ({ ...item, userId, updatedAt: now })),
        { ordered: false },
      )
      .catch(err => {
        // Duas abas juntando ao mesmo tempo: o índice único segura a cópia
        if ((err as { code?: number }).code !== 11000) throw err
      })
  }
  return { added: added.length, skipped }
}
