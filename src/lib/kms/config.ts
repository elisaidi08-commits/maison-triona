// Configuration de la clé serveur (story 3.12, docs/reservation-appel.md §4.1) : Scaleway Key
// Manager. Absente : aucun rappel ne se programme (les réservations restent possibles).
// Clé IAM dédiée, limitée au Key Manager (jamais celle de TEM).
export interface KmsConfig {
  keyId: string
  secretKey: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const SECRET = /^[\x21-\x7E]+$/

export function readKmsConfig(env: Record<string, string | undefined>): KmsConfig | null {
  const keyId = env.KMS_KEY_ID?.trim() || undefined
  const secretKey = env.KMS_SECRET_KEY?.trim() || undefined
  if (keyId === undefined && secretKey === undefined) return null
  if (keyId === undefined)
    throw new Error('Configuration de la clé serveur incomplète : KMS_KEY_ID manquante.')
  if (secretKey === undefined) {
    throw new Error('Configuration de la clé serveur incomplète : KMS_SECRET_KEY manquante.')
  }
  if (!UUID.test(keyId)) throw new Error('Valeur invalide : KMS_KEY_ID')
  if (!SECRET.test(secretKey)) throw new Error('Valeur invalide : KMS_SECRET_KEY')
  return { keyId, secretKey }
}
