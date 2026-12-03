// Suas músicas e seus presets. Sem conta, ficam no localStorage deste navegador; com conta, no MongoDB (/api/library).
// Ao entrar, o que estava no aparelho vai para a conta sem duplicar (nome repetido fica com o da conta) e sai do
// navegador: daí em diante a conta é a fonte, e apagar lá não traz de volta a cópia local.
import { LIMITS, parsePresets, upsertByName, type Kind, type Library } from '#shared/library'
import type { Preset } from '#shared/presets'
import { parseSongs, type Song } from '#shared/songs'

const KEYS: Record<Kind, string> = { songs: 'companion.songs', presets: 'companion.presets' }
const LABEL: Record<Kind, string> = { songs: 'músicas', presets: 'presets' }

const songs = ref<Song[]>([])
const presets = ref<Preset[]>([])
const cloud = ref(false)
const loaded = ref(false)

function readLocal<K extends Kind>(kind: K): Library[K] {
  const saved = localStorage.getItem(KEYS[kind])
  if (!saved) return []
  return (kind === 'songs' ? parseSongs(saved) : parsePresets(saved)) as Library[K]
}

function setAll(library: Library) {
  songs.value = library.songs
  presets.value = library.presets
}

// Devolve um aviso para mostrar (ou '')
async function load(): Promise<string> {
  const { me, refreshMe } = useMe()
  const account = (me.value ?? (await refreshMe()))?.account
  let notice = ''
  let local: Library = { songs: [], presets: [] }
  try {
    local = { songs: readLocal('songs'), presets: readLocal('presets') }
  } catch {
    notice = 'Não consegui ler o que está salvo neste navegador. Continua guardado, sem alteração.'
  }
  if (!account) {
    cloud.value = false
    setAll(local)
  } else if (local.songs.length || local.presets.length) {
    const res = await $fetch<{ library: Library; added: number; skipped: number }>('/api/library/sync', {
      method: 'POST',
      body: local,
    })
    for (const key of Object.values(KEYS)) localStorage.removeItem(key)
    cloud.value = true
    setAll(res.library)
    notice =
      (res.added
        ? `${res.added} ${res.added === 1 ? 'item deste navegador foi' : 'itens deste navegador foram'} para a sua conta.`
        : '') + (res.skipped ? ` ${res.skipped} não couberam no limite e ficaram de fora.` : '')
  } else {
    cloud.value = true
    setAll(await $fetch<Library>('/api/library'))
  }
  loaded.value = true
  return notice.trim()
}

// O mesmo nome troca o que já existe
async function save<K extends Kind>(kind: K, items: Library[K]) {
  if (cloud.value) {
    try {
      setAll(await $fetch<Library>(`/api/library/${kind}`, { method: 'PUT', body: { items } }))
    } catch (err) {
      throw new Error(apiError(err))
    }
    return
  }
  // Relê antes de gravar: outra aba pode ter mudado, e o que não dá para ler não é sobrescrito
  const next = upsertByName(readLocal(kind), items as { name: string }[], LIMITS[kind], LABEL[kind])
  localStorage.setItem(KEYS[kind], JSON.stringify(next))
  ;(kind === 'songs' ? songs : presets).value = next as never
}

async function remove(kind: Kind, name: string) {
  if (cloud.value) {
    try {
      setAll(await $fetch<Library>(`/api/library/${kind}/${encodeURIComponent(name)}`, { method: 'DELETE' }))
    } catch (err) {
      throw new Error(apiError(err))
    }
    return
  }
  const next = (readLocal(kind) as { name: string }[]).filter(i => i.name !== name)
  localStorage.setItem(KEYS[kind], JSON.stringify(next))
  ;(kind === 'songs' ? songs : presets).value = next as never
}

export function useLibrary() {
  return { songs, presets, cloud, loaded, load, save, remove }
}
