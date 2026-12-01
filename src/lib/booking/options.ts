// Options de la réservation d'appel (story 3.10), lues dans l'environnement.
// Case « Me prévenir aussi par SMS » (story 3.12, D71, D77) : elle n'apparaît, et l'action ne retient
// le choix, que si `BOOKING_SMS_OPT_IN` vaut « true » ET si l'envoi est possible : configuration SMS
// complète (`SEVEN_API_KEY`, `SMS_SENDER`) et clé serveur (`KMS_KEY_ID`, `KMS_SECRET_KEY`), sans
// laquelle le numéro ne peut pas être gardé pour le rappel. Sinon masquée, aucun choix SMS
// enregistré. Une configuration invalide masque aussi la case.
// Imports relatifs seulement : testé par node --test.
import { readKmsConfig } from '../kms/config.ts'
import { readSmsConfig } from '../sms/config.ts'

export function smsPropose(env: Record<string, string | undefined> = process.env): boolean {
  if (env.BOOKING_SMS_OPT_IN?.trim() !== 'true') return false
  try {
    return readSmsConfig(env) !== null && readKmsConfig(env) !== null
  } catch {
    return false
  }
}
