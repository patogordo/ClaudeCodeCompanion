// Acesso pela internet: o formato da assinatura tem que bater com o firmware (onMqtt) e a lista do que pode passar
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { remoteAllowed, signCommand } from '../shared/remote.ts'
import { lookCommand, DEFAULT_LOOKS, volumeCommand, colorCommand, musicCommand } from '../shared/protocol.ts'
import { uploadCommands } from '../shared/songs.ts'

const firmware = readFileSync(new URL('../firmware/firmware.ino', import.meta.url), 'utf8')

test('a assinatura confere com um HMAC calculado fora (openssl dgst -sha256 -mac HMAC)', async () => {
  const key = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
  // printf '1767225600000 done' | openssl dgst -sha256 -mac HMAC -macopt hexkey:<key>, os 32 primeiros dígitos
  assert.equal(await signCommand(key, 1767225600000, 'done'), '1767225600000 9cdebd697e5392a5f16c0940cecc0de4 done')
  // o firmware assina "<contador> <comando>" e compara 32 dígitos (16 bytes)
  assert.ok(firmware.includes('"%.*s %s", int(sp1 - msg), msg, sp2 + 1'))
  assert.ok(firmware.includes('hexOf(mac, 16, expected)'))
})

test('pela internet passam os comandos do painel, e nunca os da rede ou o pair', () => {
  for (const ok of [
    'done',
    'off',
    volumeCommand(30),
    'bri 100',
    'flip 3',
    colorCommand('#ff0000', '#00ff00'),
    musicCommand(34),
    lookCommand('thinking', DEFAULT_LOOKS.thinking),
    'look idle 0',
    'look done reset',
    'sound here tune 24',
    'sound done 3',
    'sound error reset',
    'remind 60 10',
    'remind reset',
    ...uploadCommands({ bpm: 120, notes: 'C5:1 R:0.5 E5:0.5 G5:2' }),
  ])
    assert.ok(remoteAllowed(ok), ok)
  for (const bad of [
    'pair',
    'status',
    'wifi on',
    'wifi forget',
    'mqtt host x',
    'unpair',
    'done; off',
    'vol 1000',
    'remind 100 1',
    '',
  ])
    assert.equal(remoteAllowed(bad), false, bad)
})
