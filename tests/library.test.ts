// A biblioteca (músicas e presets): a validação do servidor (zod), o merge ao entrar na conta e os comandos dos presets.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  joinByName,
  parsePresets,
  presetSchema,
  presetsBody,
  songSchema,
  songsBody,
  syncBody,
  upsertByName,
} from '../shared/library.ts'
import { MAX_PRESETS, presetCommands, type Preset } from '../shared/presets.ts'
import { MAX_NOTES, MAX_SONGS, type Song } from '../shared/songs.ts'
import { DEFAULT_LOOKS, DEFAULT_SOUNDS, SOUND_MAX } from '../shared/protocol.ts'

const song = (over: Partial<Song> = {}): Song => ({ name: 'Teste', bpm: 120, notes: 'A4:1 R:0.5', ...over })
const preset = (over: Partial<Preset> = {}): Preset => ({
  name: 'Noite',
  vol: 20,
  bri: 10,
  flip: 2,
  top: '#ff6a00',
  bottom: '#2b6bff',
  ...over,
})

test('o zod aceita a música que o portal aceita e apara o nome', () => {
  assert.deepEqual(songSchema.parse(song({ name: '  Teste  ' })), song())
})

test('o zod recusa a música com os mesmos limites de shared/songs.ts', () => {
  for (const bad of [
    { ...song(), name: '' },
    { ...song(), name: 'x'.repeat(61) },
    { ...song(), bpm: 19 },
    { ...song(), bpm: '120' },
    { ...song(), notes: 'H4:1' },
    { ...song(), notes: 'B2:1' },
    { ...song(), notes: 'A4:1 '.repeat(MAX_NOTES + 1) },
    { name: 'sem notas', bpm: 120 },
  ]) {
    assert.equal(songSchema.safeParse(bad).success, false, JSON.stringify(bad).slice(0, 80))
  }
  assert.equal(songsBody.safeParse({ items: [] }).success, false)
  assert.equal(songsBody.safeParse({ items: Array(MAX_SONGS + 1).fill(song()) }).success, false)
})

test('o zod valida o preset e deixa a cor em minúsculas', () => {
  assert.equal(presetSchema.parse(preset({ top: '#FF6A00' })).top, '#ff6a00')
  for (const bad of [
    preset({ vol: 101 }),
    preset({ vol: 1.5 }),
    preset({ bri: 4 }),
    preset({ flip: 4 }),
    preset({ top: 'ff6a00' }),
    preset({ bottom: '#12345' }),
    preset({ name: ' ' }),
  ]) {
    assert.equal(presetSchema.safeParse(bad).success, false, JSON.stringify(bad))
  }
  assert.equal(presetsBody.safeParse({ items: Array(MAX_PRESETS + 1).fill(preset()) }).success, false)
  assert.deepEqual(syncBody.parse({}), { songs: [], presets: [] })
})

test('ao entrar, o aparelho junta sem duplicar e o nome repetido fica com o da conta', () => {
  const account = [song({ name: 'A', bpm: 100 }), song({ name: 'B' })]
  const device = [song({ name: 'A', bpm: 200 }), song({ name: 'C' }), song({ name: 'C', bpm: 90 })]
  const { items, added, skipped } = joinByName(account, device, MAX_SONGS)
  assert.deepEqual(
    items.map(s => [s.name, s.bpm]),
    [
      ['A', 100],
      ['B', 120],
      ['C', 120],
    ],
  )
  assert.equal(added.length, 1)
  assert.equal(skipped, 0)
})

test('o que passa do limite ao juntar fica de fora e é contado', () => {
  const account = Array.from({ length: MAX_PRESETS - 1 }, (_, i) => preset({ name: `${i}` }))
  const { added, skipped } = joinByName(account, [preset({ name: 'x' }), preset({ name: 'y' })], MAX_PRESETS)
  assert.deepEqual(
    added.map(p => p.name),
    ['x'],
  )
  assert.equal(skipped, 1)
})

test('salvar com o mesmo nome troca, e passar do limite não muda nada', () => {
  const many = Array.from({ length: MAX_PRESETS }, (_, i) => preset({ name: `${i}` }))
  assert.equal(upsertByName(many, [preset({ name: '3', vol: 99 })], MAX_PRESETS, 'presets')[3]!.vol, 99)
  assert.throws(() => upsertByName(many, [preset({ name: 'novo' })], MAX_PRESETS, 'presets'), /Cabem 30 presets/)
})

test('parsePresets lê o que o navegador salvou e recusa o que não vale', () => {
  assert.deepEqual(parsePresets(JSON.stringify([preset()])), [preset()])
  assert.throws(() => parsePresets('{}'))
  assert.throws(() => parsePresets(JSON.stringify([preset({ flip: 9 })])))
})

test('aplicar um preset manda flip, volume, brilho e as cores, nessa ordem', () => {
  assert.deepEqual(presetCommands(preset()), ['flip 2', 'vol 20', 'bri 10', 'color ff6a00 2b6bff'])
  assert.ok(presetCommands(preset({ vol: 100, bri: 100, flip: 3 })).every(c => c.length <= 31))
})

test('o preset com as cores dos estados valida e manda um look por estado, antes da cor', () => {
  const p = preset({ looks: { ...DEFAULT_LOOKS, done: { anim: 'piscar', a: '#ABCDEF', b: '#abcdef' } } })
  assert.equal(presetSchema.parse(p).looks!.done.a, '#abcdef')
  assert.equal(
    presetSchema.safeParse(
      preset({ looks: { ...DEFAULT_LOOKS, done: { anim: 'dançar', a: '#000000', b: '#000000' } } as never }),
    ).success,
    false,
  )
  assert.equal(presetSchema.safeParse(preset({ looks: { done: DEFAULT_LOOKS.done } as never })).success, false)
  const commands = presetCommands(p)
  assert.deepEqual(commands.slice(3), [
    'look idle 0 ffffff ffffff',
    'look thinking 3 ffbe00 ff4800',
    'look done 4 abcdef abcdef',
    'look question 2 1e6eff 1e6eff',
    'look error 1 ff0000 ff0000',
    'color ff6a00 2b6bff',
  ])
  assert.ok(commands.every(c => c.length <= 31))
})

test('o preset com os sons dos estados valida e manda um sound por lugar, antes da cor', () => {
  const p = preset({ sounds: { ...DEFAULT_SOUNDS, here: { bpm: 120, notes: 'A4:1 C5:1' } } })
  assert.ok(presetSchema.safeParse(p).success)
  for (const bad of [9, -1, 1.5, { bpm: 120, notes: 'H4:1' }, { bpm: 120, notes: 'A4:1 '.repeat(SOUND_MAX + 1) }])
    assert.equal(presetSchema.safeParse(preset({ sounds: { ...DEFAULT_SOUNDS, done: bad as never } })).success, false)
  assert.deepEqual(presetCommands(p).slice(3), [
    'sound idle 0',
    'sound thinking 0',
    'sound done 1',
    'sound question 3',
    'sound error 2',
    'new',
    '+ 440 500 523 500',
    'sound here tune 2',
    'color ff6a00 2b6bff',
  ])
})
