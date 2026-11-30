import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import {
  MAX_NOTES,
  MAX_SONGS,
  SONG_PROMPT,
  mergeSongs,
  parseSongs,
  songNotes,
  uploadCommands,
  type Song,
} from '../shared/songs.ts'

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

test('mergeSongs troca a de mesmo nome e respeita o limite', () => {
  const many = Array.from({ length: MAX_SONGS }, (_, i) => song({ name: `${i}` }))
  assert.equal(mergeSongs(many, [song({ name: '3', bpm: 90 })])[3]!.bpm, 90)
  assert.throws(() => mergeSongs(many, [song()]))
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
