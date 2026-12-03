import { MongoClient, type Db, type ObjectId } from 'mongodb'
import type { Preset } from '#shared/presets'
import type { Song } from '#shared/songs'

// MongoDB (driver oficial). As contas são do Better Auth (coleções user, session, account, verification e passkey); a
// biblioteca de cada pessoa fica em songs e presets, um documento por item, com o nome único por conta.
// Sem auto-import aqui: o scripts/db-push.ts roda este arquivo direto no Node.

export interface SongDoc extends Song {
  _id?: ObjectId
  userId: string
  updatedAt: Date
}
export interface PresetDoc extends Preset {
  _id?: ObjectId
  userId: string
  updatedAt: Date
}

// Um Companion ligado à conta para o acesso pela internet. A chave do HMAC fica cifrada (server/utils/devices.ts);
// counter é o último contador usado na assinatura.
export interface DeviceDoc {
  _id?: ObjectId
  userId: string
  deviceId: string
  key: string
  name: string
  counter: number
  createdAt: Date
}

const g = globalThis as unknown as { __companionMongo?: MongoClient; __companionMongoReady?: Promise<MongoClient> }

function forget(client: MongoClient) {
  if (g.__companionMongo !== client) return
  g.__companionMongo = undefined
  g.__companionMongoReady = undefined
}

export function getMongo(): MongoClient {
  if (!g.__companionMongo) {
    const url = process.env.DATABASE_URL
    if (!url) throw new Error('DATABASE_URL não definida')
    // Pool pequeno: em serverless cada instância abre o seu
    const client = new MongoClient(url, { maxPoolSize: 10, serverSelectionTimeoutMS: 5000 })
    client.on('topologyClosed', () => forget(client))
    g.__companionMongo = client
  }
  return g.__companionMongo
}

// Se a conexão falhar, descarta o cliente para a próxima requisição tentar de novo
export function connectMongo(): Promise<MongoClient> {
  if (!g.__companionMongoReady) {
    const client = getMongo()
    g.__companionMongoReady = client.connect().catch(async err => {
      forget(client)
      await client.close().catch(() => {})
      throw err
    })
  }
  return g.__companionMongoReady
}

export function getDb(): Db {
  return getMongo().db()
}

export function cols() {
  const db = getDb()
  return {
    songs: db.collection<SongDoc>('songs'),
    presets: db.collection<PresetDoc>('presets'),
    devices: db.collection<DeviceDoc>('devices'),
    users: db.collection('user'),
    sessions: db.collection('session'),
    accounts: db.collection('account'),
    verifications: db.collection('verification'),
    passkeys: db.collection('passkey'),
  }
}

// O adaptador do Better Auth não cria índices. Idempotente: roda no boot e no scripts/db-push.ts.
export async function ensureIndexes() {
  const c = cols()
  await Promise.all([
    c.songs.createIndex({ userId: 1, name: 1 }, { unique: true, name: 'user_name' }),
    c.presets.createIndex({ userId: 1, name: 1 }, { unique: true, name: 'user_name' }),
    c.devices.createIndex({ deviceId: 1 }, { unique: true }),
    c.devices.createIndex({ userId: 1 }),
    c.users.createIndex({ email: 1 }, { unique: true }),
    c.sessions.createIndex({ token: 1 }, { unique: true }),
    c.sessions.createIndex({ userId: 1 }),
    c.sessions.createIndex({ expiresAt: 1 }, { name: 'session_ttl', expireAfterSeconds: 0 }),
    c.accounts.createIndex({ userId: 1 }),
    c.accounts.createIndex({ providerId: 1, accountId: 1 }),
    c.verifications.createIndex({ identifier: 1 }),
    c.verifications.createIndex({ expiresAt: 1 }, { name: 'verification_ttl', expireAfterSeconds: 0 }),
    c.passkeys.createIndex({ userId: 1 }),
    c.passkeys.createIndex({ credentialID: 1 }, { unique: true }),
  ])
}
