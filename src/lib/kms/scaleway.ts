// Clé serveur par Scaleway Key Manager v1alpha1, chiffrement direct (story 3.12, décision 1).
// Faits vérifiés le 20/11/2026 dans le SDK généré (plan 2026-11-20-rappels-et-sms.md).
// `associated_data` lie chaque texte chiffré à sa ligne : un `contact_kms` recopié sur une autre
// réservation ne se déchiffre pas. Aucune journalisation ; une erreur ne porte qu'un code court.
// Imports relatifs seulement : testé par node --test.
export interface ServerKey {
  encrypt(plaintext: string, associatedData: string): Promise<string>
  decrypt(ciphertext: string, associatedData: string): Promise<string>
}

const BASE = 'https://api.scaleway.com/key-manager/v1alpha1/regions/fr-par/keys'
const TIMEOUT_MS = 10_000
const B64 = /^[A-Za-z0-9+/]+={0,2}$/

const toB64 = (text: string) => Buffer.from(text, 'utf8').toString('base64')

export function createScalewayKey(options: {
  keyId: string
  secretKey: string
  fetch?: typeof fetch
}): ServerKey {
  const fetchImpl = options.fetch ?? fetch

  async function call(action: 'encrypt' | 'decrypt', body: Record<string, string>) {
    let response: Response
    try {
      response = await fetchImpl(`${BASE}/${options.keyId}/${action}`, {
        method: 'POST',
        headers: { 'X-Auth-Token': options.secretKey, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        // Jamais de redirection : l'en-tête `X-Auth-Token` (clé capable de déchiffrer) ne suivrait
        // pas seulement `Authorization` hors du domaine ; ni de cache.
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new Error('kms_network')
    }
    if (!response.ok) throw new Error(`kms_http_${response.status}`)
    const data = (await response.json().catch(() => null)) as Record<string, unknown> | null
    if (data === null) throw new Error('kms_body')
    return data
  }

  return {
    async encrypt(plaintext, associatedData) {
      const data = await call('encrypt', {
        plaintext: toB64(plaintext),
        associated_data: toB64(associatedData),
      })
      const ciphertext = data.ciphertext
      if (typeof ciphertext !== 'string' || !B64.test(ciphertext)) throw new Error('kms_body')
      return ciphertext
    },
    async decrypt(ciphertext, associatedData) {
      const data = await call('decrypt', { ciphertext, associated_data: toB64(associatedData) })
      const plaintext = data.plaintext
      if (typeof plaintext !== 'string' || !B64.test(plaintext)) throw new Error('kms_body')
      return Buffer.from(plaintext, 'base64').toString('utf8')
    },
  }
}
