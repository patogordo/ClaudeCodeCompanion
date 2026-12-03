import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  MAX_NOTES,
  SONG_PROMPT,
  parseSongs,
  playedToNotes,
  songNotes,
  soundCommands,
  uploadCommands,
  type Song,
} from '../shared/songs.ts'
import { SOUND_MAX } from '../shared/protocol.ts'

const song = (over: Partial<Song> = {}): Song => ({
  name: 'Teste',
  bpm: 120,
  notes: 'A4:1 R:0.5 Bb4:.5 f#5:2',
  ...over,
})

test('notas viram Hz e ms', () => {
  assert.deepEqual(songNotes(song()), [
    [440, 500],
    [0, 250],
    [466, 250],
    [740, 1000],
  ])
})

test('parseSongs lê a resposta da IA, com ou sem cerca, e o backup', () => {
  const json = JSON.stringify(song())
  assert.deepEqual(parseSongs(json), [song()])
  assert.deepEqual(parseSongs('Aqui está:\n```json\n' + json + '\n```\nBom proveito!'), [song()])
  assert.deepEqual(parseSongs(JSON.stringify([song(), song({ name: 'Outra' })], null, 2)).length, 2)
  assert.deepEqual(parseSongs('[]'), [])
})

test('o exemplo do prompt é aceito', () => {
  assert.equal(parseSongs(SONG_PROMPT.match(/^\{.*\}$/m)![0])[0]!.name, 'Ode à Alegria')
})

test('parseSongs recusa o que não dá para tocar', () => {
  for (const bad of [
    'sem json',
    '{quebrado}',
    '[null]',
    JSON.stringify(song({ name: ' ' })),
    JSON.stringify(song({ name: 'x'.repeat(61) })),
    JSON.stringify({ ...song(), bpm: '120' }),
    JSON.stringify(song({ bpm: 0 })),
    JSON.stringify({ ...song(), notes: ['A4:1'] }),
    JSON.stringify(song({ notes: '' })),
    JSON.stringify(song({ notes: 'H4:1' })),
    JSON.stringify(song({ notes: 'A4:1/2' })),
    JSON.stringify(song({ notes: 'A4:0' })),
    JSON.stringify(song({ notes: 'A4:99' })),
    JSON.stringify(song({ notes: 'B2:1' })),
    JSON.stringify(song({ notes: 'C#7:1' })),
    JSON.stringify(song({ notes: 'A4:1 '.repeat(MAX_NOTES + 1) })),
  ]) {
    assert.throws(() => parseSongs(bad), Error, bad)
  }
})

test('os comandos cabem em 31 bytes e levam todas as notas, na ordem', () => {
  const long = song({ bpm: 20, notes: 'C7:5 R:5 C3:0.2 '.repeat(MAX_NOTES / 3) })
  const commands = uploadCommands(long)
  assert.ok(commands.every(c => c.length <= 31))
  assert.equal(commands[0], 'new')
  assert.equal(commands.at(-1), `tune ${MAX_NOTES}`)
  const sent = commands.slice(1, -1).flatMap(c => c.slice(2).split(' ').map(Number))
  assert.deepEqual(sent, songNotes(long).flat())
})

test('o firmware aceita o mesmo tanto de notas', () => {
  const firmware = readFileSync(new URL('../firmware/firmware.ino', import.meta.url), 'utf8')
  assert.ok(firmware.includes(`TUNE_MAX = ${MAX_NOTES};`))
})

test('o som de um estado: de fábrica é um comando; a melodia vai como música e é guardada com sound tune', () => {
  assert.deepEqual(soundCommands('done', 0), ['sound done 0'])
  assert.deepEqual(soundCommands('here', { bpm: 120, notes: 'A4:1 R:0.5 C5:0.25' }), [
    'new',
    '+ 440 500 0 250 523 125',
    'sound here tune 3',
  ])
  const full = soundCommands('question', { bpm: 60, notes: 'C#6:15 '.repeat(SOUND_MAX) })
  assert.ok(full.every(c => c.length <= 31))
  assert.equal(full.at(-1), `sound question tune ${SOUND_MAX}`)
  assert.throws(() => soundCommands('done', { bpm: 120, notes: 'A4:1 '.repeat(SOUND_MAX + 1) }), /máximo é 300/)
})

test('o que foi tocado no teclado vira notas: durações em semicolcheias e intervalos como pausas', () => {
  // a 120 bpm, um tempo é 500 ms e a semicolcheia, 125 ms
  const notes = playedToNotes(
    [
      { midi: 60, at: 1000, ms: 480 }, // começa onde a primeira nota começa
      { midi: 61, at: 1490, ms: 30 }, // curta demais vira uma semicolcheia; intervalo de 10 ms some
      { midi: 81, at: 2020, ms: 760 }, // 500 ms de intervalo é pausa de um tempo; 760 ms arredonda para 1.5
      { midi: 72, at: 99_000, ms: 20_000 }, // pausa e nota longas param em 16 tempos
    ],
    120,
  )
  assert.equal(notes, 'C4:1 C#4:0.25 R:1 A5:1.5 R:16 C5:16')
  assert.doesNotThrow(() => songNotes({ bpm: 120, notes }))
  assert.equal(playedToNotes([], 120), '')
})
