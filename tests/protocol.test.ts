// node --test (Node 22.18+ roda TypeScript direto). O protocolo mora em três lugares (firmware, plugin e portal):
// estes testes conferem que eles não divergem.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  COMMAND_UUID,
  SERVICE_UUID,
  STATES,
  STATUS_UUID,
  brightnessCommand,
  colorCommand,
  flipCommand,
  hex,
  parseStatus,
  volumeCommand,
  SONGS,
  ANIMS,
  DEFAULT_LOOKS,
  isDefaultLook,
  lookCommand,
  lookResetCommand,
  SOUNDS,
  SOUND_MAX,
  SOUND_SLOTS,
  DEFAULT_SOUNDS,
  soundResetCommand,
  REMIND_DEFAULT,
  remindCommand,
  netCommands,
  parsePair,
} from '../shared/protocol.ts'

const read = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const firmware = read('firmware/firmware.ino')
const bridge = read('plugin/bin/companion')
const hooks = JSON.parse(read('plugin/hooks/hooks.json'))

test('firmware e ponte usam os mesmos UUIDs do portal', () => {
  for (const uuid of [SERVICE_UUID, COMMAND_UUID, STATUS_UUID]) {
    assert.ok(firmware.includes(`"${uuid}"`), `firmware: ${uuid}`)
    assert.ok(bridge.includes(`"${uuid}"`), `ponte: ${uuid}`)
  }
})

test('firmware e ponte conhecem os mesmos estados, na mesma ordem', () => {
  const quoted = STATES.map(s => `"${s}"`).join(', ')
  assert.ok(firmware.includes(`{${quoted}}`), 'STATE_NAMES do firmware')
  assert.ok(bridge.includes(`(${quoted})`), 'STATES da ponte')
})

test('os hooks só mandam comandos que o firmware entende', () => {
  const commands = Object.values(hooks.hooks)
    .flat()
    .flatMap((group: any) => group.hooks.map((h: any) => h.command as string))
  assert.ok(commands.length > 0)
  for (const command of commands) {
    const m = command.match(/^"\$\{CLAUDE_PLUGIN_ROOT\}\/bin\/companion" (start|send (\w+))$/)
    assert.ok(m, command)
    if (m[2]) assert.ok((STATES as readonly string[]).includes(m[2]), command)
  }
})

test('parseStatus aceita o JSON do firmware', () => {
  assert.deepEqual(
    parseStatus('{"fw":"1.1.0","state":"done","vol":60,"bri":40,"flip":2,"bat":87,"mv":4012,"i2c":[60]}'),
    {
      fw: '1.1.0',
      state: 'done',
      vol: 60,
      bri: 40,
      flip: 2,
      bat: 87,
      mv: 4012,
      i2c: [60],
      net: null,
      rssi: null,
      id: null,
      remind: null,
    },
  )
  const net = parseStatus(
    '{"fw":"1.5.0","state":"idle","vol":60,"bri":40,"flip":0,"bat":-1,"mv":0,"i2c":[],"net":"mqtt","rssi":-61,"id":"b58faa4f4c41d1d8767ad1cf86d7c19a","remind":[5,0]}',
  )
  assert.deepEqual(net?.remind, { min: 5, times: 0 })
  assert.deepEqual([net?.net, net?.rssi, net?.id], ['mqtt', -61, 'b58faa4f4c41d1d8767ad1cf86d7c19a'])
  assert.equal(parseStatus('{"fw":"1.0.0","state":"idle","vol":0,"bri":5,"bat":-1,"mv":0,"i2c":[]}')?.bat, null)
  // firmware 1.0.0 não manda o flip
  assert.equal(parseStatus('{"fw":"1.0.0","state":"idle","vol":0,"bri":5,"bat":-1,"mv":0,"i2c":[]}')?.flip, null)
})

test('parseStatus recusa o que não veio do firmware', () => {
  const ok = { fw: '1.0.0', state: 'idle', vol: 60, bri: 40, bat: 50, mv: 3900, i2c: [] }
  for (const bad of [
    'não é json',
    'null',
    '[]',
    JSON.stringify({ ...ok, state: 'dancing' }),
    JSON.stringify({ ...ok, vol: 101 }),
    JSON.stringify({ ...ok, bri: 1.5 }),
    JSON.stringify({ ...ok, bat: -2 }),
    JSON.stringify({ ...ok, i2c: [200] }),
    JSON.stringify({ ...ok, flip: 4 }),
    JSON.stringify({ ...ok, fw: 1 }),
    JSON.stringify({ ...ok, net: 'lte' }),
    JSON.stringify({ ...ok, rssi: 5 }),
    JSON.stringify({ ...ok, id: 'xyz' }),
    JSON.stringify({ ...ok, remind: [0, 3] }),
    JSON.stringify({ ...ok, remind: [2, 11] }),
    JSON.stringify({ ...ok, remind: 2 }),
  ]) {
    assert.equal(parseStatus(bad), null, bad)
  }
})

test('volume e brilho saem dentro da faixa do firmware', () => {
  assert.equal(volumeCommand(150), 'vol 100')
  assert.equal(volumeCommand(-3), 'vol 0')
  assert.equal(brightnessCommand(0), 'bri 5')
  assert.equal(brightnessCommand(42.6), 'bri 43')
  assert.equal(hex(60), '0x3C')
  assert.equal(flipCommand(false, false), 'flip 0')
  assert.equal(flipCommand(true, false), 'flip 1')
  assert.equal(flipCommand(false, true), 'flip 2')
  assert.equal(colorCommand('#FF8800', '#0000ff'), 'color ff8800 0000ff')
  assert.ok(colorCommand('#ffffff', '#ffffff').length <= 31)
})

test('o portal lista as mesmas músicas do firmware', () => {
  const list = read('firmware/songs.h').match(/SONG_LIST\[\] = \{([^}]*)\}/)![1]!
  assert.equal(list.split(',').length, SONGS.length)
})

test('o look sai no formato do firmware, com as animações na mesma ordem', () => {
  assert.ok(firmware.includes(`enum Anim { ${ANIMS.map(a => a.toUpperCase()).join(', ')}, ANIM_COUNT }`))
  assert.equal(lookCommand('thinking', DEFAULT_LOOKS.thinking), 'look thinking 3 ffbe00 ff4800')
  assert.equal(lookCommand('done', { anim: 'piscar', a: '#AABBCC', b: '#aabbcc' }), 'look done 4 aabbcc aabbcc')
  assert.equal(lookResetCommand('error'), 'look error reset')
  for (const s of STATES) assert.ok(lookCommand(s, { anim: 'alternar', a: '#ffffff', b: '#ffffff' }).length <= 31)
  assert.ok(isDefaultLook('question', { ...DEFAULT_LOOKS.question }))
  assert.equal(isDefaultLook('question', { ...DEFAULT_LOOKS.question, anim: 'fixo' }), false)
})

test('as cores de fábrica do portal são as do firmware', () => {
  const rgb = (name: string) => {
    const [r, g, b] = firmware
      .match(new RegExp(`${name} = \\{(\\d+), (\\d+), (\\d+)\\}`))!
      .slice(1)
      .map(Number)
    return '#' + [r, g, b].map(v => v!.toString(16).padStart(2, '0')).join('')
  }
  assert.deepEqual(
    [
      DEFAULT_LOOKS.thinking.a,
      DEFAULT_LOOKS.thinking.b,
      DEFAULT_LOOKS.done.a,
      DEFAULT_LOOKS.question.a,
      DEFAULT_LOOKS.error.a,
    ],
    ['YELLOW', 'ORANGE', 'GREEN', 'BLUE', 'RED'].map(rgb),
  )
})

test('os sons dos estados batem com o firmware: lugares, sons de fábrica e limite', () => {
  assert.ok(firmware.includes(`{${SOUND_SLOTS.map(s => `"${s}"`).join(', ')}}`), 'SLOT_NAMES do firmware')
  const list = firmware.match(/SOUNDS\[\] = \{([^}]*)\}/)![1]!
  assert.equal(list.split(',').length, SOUNDS.length)
  assert.ok(firmware.includes(`DEFAULT_SOUNDS[SLOT_COUNT] = {${SOUND_SLOTS.map(s => DEFAULT_SOUNDS[s]).join(', ')}}`))
  assert.ok(firmware.includes(`const int SOUND_MAX = ${SOUND_MAX};`))
  assert.equal(soundResetCommand('here'), 'sound here reset')
  assert.ok(
    firmware.includes(`REMIND_DEFAULT_MIN = ${REMIND_DEFAULT.min}, REMIND_DEFAULT_MAX = ${REMIND_DEFAULT.times};`),
  )
  assert.equal(remindCommand({ min: 60, times: 10 }), 'remind 60 10')
})

test('o pair só vale com id e chave em hexadecimal', () => {
  const id = 'b58faa4f4c41d1d8767ad1cf86d7c19a'
  const key = 'ab'.repeat(32)
  assert.deepEqual(parsePair(JSON.stringify({ fw: '1.5.0', id, key })), { id, key })
  assert.equal(parsePair(JSON.stringify({ id })), null)
  assert.equal(parsePair(JSON.stringify({ id, key: key.slice(2) })), null)
  assert.equal(parsePair('não é json'), null)
})

test('Wi-Fi e broker vão em pedaços de até 31 bytes, sem partir um caractere', () => {
  const s = {
    ssid: 'Café da Manhã 2,4 GHz ✓✓✓',
    pass: ' senha com espaço no fim ',
    host: 'broker.exemplo.com',
    user: 'vhost:usuario',
    mpass: 'x'.repeat(64),
  }
  const commands = netCommands(s)
  assert.equal(commands.at(-1), 'wifi on')
  for (const c of commands) assert.ok(new TextEncoder().encode(c).length <= 31, c)
  // remonta como o firmware: o campo começa no prefixo e o "wifi + " continua o último
  const got: Record<string, string> = {}
  let field = ''
  for (const c of commands.slice(0, -1)) {
    const m = c.match(/^(wifi ssid|wifi pass|mqtt host|mqtt user|mqtt pass) /)
    if (m) {
      field = m[1]!
      got[field] = c.slice(10)
    } else {
      assert.ok(c.startsWith('wifi + '), c)
      got[field] += c.slice(7)
    }
  }
  assert.deepEqual(got, {
    'wifi ssid': s.ssid,
    'wifi pass': s.pass,
    'mqtt host': s.host,
    'mqtt user': s.user,
    'mqtt pass': s.mpass,
  })
  assert.ok(firmware.includes('"wifi ssid ", "wifi pass ", "mqtt host ", "mqtt user ", "mqtt pass "'))
  assert.equal(netCommands({ ssid: 'a', pass: '', host: '', user: '', mpass: '' })[1], 'wifi pass ')
})
