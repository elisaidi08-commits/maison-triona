// Double local de la clé serveur (tests seulement) : AES-256-GCM de Node, clé aléatoire par
// instance, donnée associée vérifiée comme chez Scaleway.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'
import type { ServerKey } from './scaleway.ts'

export function createMemoryKey(): ServerKey {
  const key = randomBytes(32)
  return {
    async encrypt(plaintext, associatedData) {
      const iv = randomBytes(12)
      const cipher = createCipheriv('aes-256-gcm', key, iv)
      cipher.setAAD(Buffer.from(associatedData, 'utf8'))
      const body = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()])
      return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')
    },
    async decrypt(ciphertext, associatedData) {
      const raw = Buffer.from(ciphertext, 'base64')
      const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12))
      decipher.setAAD(Buffer.from(associatedData, 'utf8'))
      decipher.setAuthTag(raw.subarray(12, 28))
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8')
    },
  }
}
