import assert from 'node:assert/strict'
import test from 'node:test'
import { createScalewayKey } from '../../src/lib/kms/scaleway.ts'
import { readKmsConfig } from '../../src/lib/kms/config.ts'

const KEY_ID = '11111111-2222-4333-8444-555555555555'

function fakeFetch(handler: (url: string, body: Record<string, string>) => Response) {
  const calls: { url: string; headers: Headers; body: Record<string, string> }[] = []
  const impl = (async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Record<string, string>
    calls.push({ url, headers: new Headers(init.headers), body })
    return handler(url, body)
  }) as unknown as typeof fetch
  return { impl, calls }
}

test('encrypt envoie le texte et la donnée associée en base64, avec la clé secrète', async () => {
  const { impl, calls } = fakeFetch(() => Response.json({ key_id: KEY_ID, ciphertext: 'Y2lwaGVy' }))
  const key = createScalewayKey({ keyId: KEY_ID, secretKey: 'secret', fetch: impl })
  const out = await key.encrypt('bonjour', 'contact:abc')
  assert.equal(out, 'Y2lwaGVy')
  assert.equal(
    calls[0]!.url,
    `https://api.scaleway.com/key-manager/v1alpha1/regions/fr-par/keys/${KEY_ID}/encrypt`,
  )
  assert.equal(calls[0]!.headers.get('X-Auth-Token'), 'secret')
  assert.equal(Buffer.from(calls[0]!.body.plaintext!, 'base64').toString('utf8'), 'bonjour')
  assert.equal(
    Buffer.from(calls[0]!.body.associated_data!, 'base64').toString('utf8'),
    'contact:abc',
  )
})

test('decrypt rend le texte clair décodé', async () => {
  const { impl } = fakeFetch(() =>
    Response.json({ key_id: KEY_ID, plaintext: Buffer.from('bonjour').toString('base64') }),
  )
  const key = createScalewayKey({ keyId: KEY_ID, secretKey: 'secret', fetch: impl })
  assert.equal(await key.decrypt('Y2lwaGVy', 'contact:abc'), 'bonjour')
})

test('une réponse en erreur lève une erreur sans contenu de la réponse', async () => {
  const { impl } = fakeFetch(() => new Response('{"message":"secret leak"}', { status: 403 }))
  const key = createScalewayKey({ keyId: KEY_ID, secretKey: 'secret', fetch: impl })
  await assert.rejects(key.decrypt('Y2lwaGVy', 'contact:abc'), (error: Error) => {
    assert.equal(error.message, 'kms_http_403')
    return true
  })
})

test('la configuration est absente, complète ou refusée', () => {
  assert.equal(readKmsConfig({}), null)
  assert.deepEqual(readKmsConfig({ KMS_KEY_ID: KEY_ID, KMS_SECRET_KEY: 'secret' }), {
    keyId: KEY_ID,
    secretKey: 'secret',
  })
  assert.throws(() => readKmsConfig({ KMS_KEY_ID: KEY_ID }), /KMS_SECRET_KEY/)
  assert.throws(
    () => readKmsConfig({ KMS_KEY_ID: 'pas-un-uuid', KMS_SECRET_KEY: 'x' }),
    /KMS_KEY_ID/,
  )
})

test('aucune redirection suivie ni cache : la clé ne part jamais ailleurs', async () => {
  const appels: RequestInit[] = []
  const impl = (async (_url: string, init: RequestInit) => {
    appels.push(init)
    return new Response(null, { status: 302, headers: { Location: 'https://ailleurs.example' } })
  }) as unknown as typeof fetch
  const key = createScalewayKey({ keyId: KEY_ID, secretKey: 'secret', fetch: impl })
  await assert.rejects(key.decrypt('Y2lwaGVy', 'contact:abc'), /kms_http_302/)
  assert.equal(appels[0]!.redirect, 'error')
  assert.equal(appels[0]!.cache, 'no-store')
})
