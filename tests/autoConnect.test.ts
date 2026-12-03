// Conexão automática: o que o painel tenta sozinho ao abrir
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { autoPlan, pickDevice } from '../app/utils/autoConnect.ts'

test('sem jeito lembrado, nada é tentado', () => {
  assert.deepEqual(autoPlan(null, true), [])
  assert.deepEqual(autoPlan(null, false), [])
})

test('tenta o último jeito e cai para a internet só com Companion na conta', () => {
  assert.deepEqual(autoPlan('ble', true), ['ble', 'internet'])
  assert.deepEqual(autoPlan('bridge', false), ['bridge'])
  assert.deepEqual(autoPlan('internet', true), ['internet'])
  assert.deepEqual(autoPlan('internet', false), [])
})

test('o Companion da internet é o último usado, senão o primeiro', () => {
  const ds = [{ id: 'a' }, { id: 'b' }]
  assert.equal(pickDevice(ds, 'b')?.id, 'b')
  assert.equal(pickDevice(ds, 'sumiu')?.id, 'a')
  assert.equal(pickDevice([], 'a'), null)
})
