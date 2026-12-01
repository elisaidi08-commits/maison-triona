// Clé serveur lue dans l'environnement (story 3.12) : Scaleway Key Manager si `KMS_KEY_ID` et
// `KMS_SECRET_KEY` sont posées, sinon nulle (aucun rappel ne se programme, le reste du site marche).
// Une configuration invalide coupe aussi la clé, sans casser la page ; le journal de l'appelant le
// signale par un statut, jamais par une valeur.
import { readKmsConfig } from './config.ts'
import { createScalewayKey, type ServerKey } from './scaleway.ts'

export function serverKeyFromEnv(env: Record<string, string | undefined>): ServerKey | null {
  try {
    const config = readKmsConfig(env)
    return config === null ? null : createScalewayKey(config)
  } catch {
    return null
  }
}
