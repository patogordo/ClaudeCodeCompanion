import { requireMcpAuth } from '@better-auth/mcp'
import {
  SONGS,
  STATES,
  colorCommand,
  brightnessCommand,
  musicCommand,
  remindCommand,
  volumeCommand,
} from '#shared/protocol'
import { uploadCommands } from '#shared/songs'

// Servidor MCP (Streamable HTTP, só POST e respostas em JSON, sem sessão) para o conector do Claude: o app do celular
// ou o claude.ai mandam no Companion pela internet. O token vem do OAuth do Better Auth (plugin mcp); sem token, 401
// com o WWW-Authenticate que leva o Claude ao login. Os comandos passam pelo mesmo sendRemote do painel.
const VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25']
const SITE = process.env.NUXT_SITE_URL || 'https://companion.imrocha.dev'
const HEX = '^#?[0-9a-fA-F]{6}$'
const companion = { type: 'string', description: 'Nome ou id do Companion; sem ele, o primeiro da conta' }

const TOOLS = [
  { name: 'listar_companions', description: 'Lista os Companions ligados à sua conta.', properties: {} },
  {
    name: 'status',
    description: 'Mostra o estado, o volume, o brilho e a bateria do Companion, ou se ele está fora da internet.',
    properties: { companion },
  },
  {
    name: 'mudar_estado',
    description:
      'Muda os olhos do Companion: idle (repouso), thinking (pensando), done (pronto), question (dúvida) ou error (erro).',
    properties: { estado: { type: 'string', enum: [...STATES] }, companion },
    required: ['estado'],
  },
  {
    name: 'cor_dos_olhos',
    description: 'Acende uma cor na pupila de cima e outra na de baixo, até o próximo estado. Cores em #RRGGBB.',
    properties: {
      em_cima: { type: 'string', pattern: HEX },
      embaixo: { type: 'string', pattern: HEX, description: 'Sem ela, a mesma de cima' },
      companion,
    },
    required: ['em_cima'],
  },
  {
    name: 'volume',
    description: 'Volume de 0 (mudo) a 100.',
    properties: { valor: { type: 'integer', minimum: 0, maximum: 100 }, companion },
    required: ['valor'],
  },
  {
    name: 'brilho',
    description: 'Brilho dos olhos de 5 a 100.',
    properties: { valor: { type: 'integer', minimum: 5, maximum: 100 }, companion },
    required: ['valor'],
  },
  {
    name: 'lembrete',
    description:
      'De quanto em quanto tempo a risadinha "estou aqui" toca com o Companion parado em pronto, dúvida ou erro, e quantas vezes (0 desliga). Precisa do firmware 1.6.0.',
    properties: {
      minutos: { type: 'integer', minimum: 1, maximum: 60 },
      vezes: { type: 'integer', minimum: 0, maximum: 10 },
      companion,
    },
    required: ['minutos', 'vezes'],
  },
  {
    name: 'tocar_musica',
    description: `Toca uma música com os olhos piscando: uma das de fábrica (${SONGS.join(', ')}) ou uma das suas músicas salvas, pelo nome.`,
    properties: { nome: { type: 'string' }, companion },
    required: ['nome'],
  },
  {
    name: 'desligar',
    description: 'Desliga o Companion. Para ligar de novo, é preciso segurar o botão dele por 1 s.',
    properties: { companion },
  },
].map(({ name, description, properties, required }) => ({
  name,
  description,
  inputSchema: { type: 'object', properties, required: required ?? [] },
}))

type Args = Record<string, unknown>
const plain = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

async function pick(userId: string, args: Args) {
  const all = await cols().devices.find({ userId }).sort({ createdAt: 1 }).toArray()
  const want = typeof args.companion === 'string' ? plain(args.companion) : ''
  const device = want ? all.find(d => d.deviceId === want || plain(d.name) === want) : all[0]
  if (!device)
    throw new Error(
      all.length
        ? 'Não achei esse Companion na sua conta.'
        : 'Nenhum Companion ligado à conta: ligue um pelo painel (companion.imrocha.dev/painel).',
    )
  return device
}

async function run(userId: string, tool: string, args: Args): Promise<string> {
  if (tool === 'listar_companions') {
    const all = await cols().devices.find({ userId }).sort({ createdAt: 1 }).toArray()
    return all.length ? all.map(d => `${d.name} (${d.deviceId})`).join('\n') : 'Nenhum Companion ligado à conta.'
  }
  const device = await pick(userId, args)
  const send = async (commands: string[], done: string) => {
    await sendRemote(userId, device.deviceId, commands)
    return `${device.name}: ${done}`
  }
  const int = (v: unknown, min: number, max: number) => {
    if (!Number.isInteger(v) || (v as number) < min || (v as number) > max)
      throw new Error(`Use um número de ${min} a ${max}.`)
    return v as number
  }
  const color = (v: unknown) => {
    if (typeof v !== 'string' || !new RegExp(HEX).test(v)) throw new Error('Cor no formato #RRGGBB.')
    return v.replace('#', '')
  }
  switch (tool) {
    case 'status': {
      const s = await remoteStatus(device.deviceId)
      if (!s) return `${device.name} está fora da internet (desligado ou sem Wi-Fi).`
      const bat = s.bat === null ? 'sem bateria (USB)' : `bateria ${s.bat}%`
      return `${device.name}: estado ${s.state}, volume ${s.vol}, brilho ${s.bri}, ${bat}, firmware ${s.fw}.`
    }
    case 'mudar_estado':
      if (!STATES.includes(args.estado as never)) throw new Error(`Estado inválido: use ${STATES.join(', ')}.`)
      return send([args.estado as string], `estado ${args.estado}.`)
    case 'cor_dos_olhos': {
      const top = color(args.em_cima)
      return send([colorCommand(top, args.embaixo === undefined ? top : color(args.embaixo))], 'cores acesas.')
    }
    case 'volume':
      return send([volumeCommand(int(args.valor, 0, 100))], `volume ${args.valor}.`)
    case 'brilho':
      return send([brightnessCommand(int(args.valor, 5, 100))], `brilho ${args.valor}.`)
    case 'lembrete': {
      const r = { min: int(args.minutos, 1, 60), times: int(args.vezes, 0, 10) }
      return send(
        [remindCommand(r)],
        r.times ? `risadinha a cada ${r.min} min, até ${r.times}x.` : 'risadinha desligada.',
      )
    }
    case 'tocar_musica': {
      const name = plain(String(args.nome ?? ''))
      const builtIn = SONGS.findIndex(s => plain(s) === name)
      if (builtIn >= 0) return send([musicCommand(builtIn + 1)], `tocando ${SONGS[builtIn]}.`)
      const songs = await cols().songs.find({ userId }).toArray()
      const song = songs.find(s => plain(s.name) === name)
      if (!song) {
        const partial = SONGS.findIndex(s => plain(s).includes(name))
        if (name && partial >= 0) return send([musicCommand(partial + 1)], `tocando ${SONGS[partial]}.`)
        throw new Error(`Não achei "${args.nome}". Suas músicas: ${songs.map(s => s.name).join(', ') || 'nenhuma'}.`)
      }
      return send(uploadCommands(song), `tocando ${song.name}.`)
    }
    case 'desligar':
      return send(['off'], 'desligando.')
  }
  throw new Error(`Ferramenta desconhecida: ${tool}`)
}

interface Rpc {
  jsonrpc: '2.0'
  id?: string | number | null
  method?: string
  params?: Args
}

async function answer(msg: Rpc, userId: string): Promise<object> {
  const ok = (result: object) => ({ jsonrpc: '2.0', id: msg.id, result })
  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '')
      return ok({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS.at(-1),
        capabilities: { tools: {} },
        serverInfo: {
          name: 'claude-code-companion',
          title: 'Claude Code Companion',
          version: '1.0.0',
          websiteUrl: SITE,
          icons: [
            { src: `${SITE}/icon-192.png`, mimeType: 'image/png', sizes: ['192x192'] },
            { src: `${SITE}/logo.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
          ],
        },
        instructions: 'Controla o Claude Code Companion, o robozinho de mesa com olhos de LED, pela internet.',
      })
    }
    case 'ping':
      return ok({})
    case 'tools/list':
      return ok({ tools: TOOLS })
    case 'tools/call': {
      const name = String(msg.params?.name ?? '')
      try {
        const text = await run(userId, name, (msg.params?.arguments as Args) ?? {})
        return ok({ content: [{ type: 'text', text }] })
      } catch (e) {
        // erro da ferramenta volta como resultado, para o Claude explicar à pessoa
        const text = (e as { data?: { message?: string } }).data?.message ?? (e as Error).message
        return ok({ content: [{ type: 'text', text }], isError: true })
      }
    }
  }
  return { jsonrpc: '2.0', id: msg.id ?? null, error: { code: -32601, message: `Método desconhecido: ${msg.method}` } }
}

export default defineEventHandler(event => {
  const handler = requireMcpAuth(
    auth(),
    async (request, claims) => {
      if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } }) // sem stream do servidor (GET)
      const msg = (await request.json().catch(() => null)) as Rpc | null
      if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0')
        return Response.json(
          { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON-RPC inválido' } },
          { status: 400 },
        )
      if (msg.id === undefined) return new Response(null, { status: 202 }) // notificação (initialized, cancelled)
      return Response.json(await answer(msg, String(claims.sub)))
    },
    { resource: mcpResource() },
  )
  return handler(toWebRequest(event))
})
