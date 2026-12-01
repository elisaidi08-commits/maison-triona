import { randomUUID } from 'node:crypto'

import { getEnvoiPool } from '../db/pool.ts'
import type { EmailConfig } from '../email/config.ts'
import { createTemTransport } from '../email/tem.ts'
import { serverKeyFromEnv } from '../kms/server.ts'
import { readCatSmsTo, readSmsConfig } from '../sms/config.ts'
import { createSevenTransport } from '../sms/seven.ts'
import type { OutboxDeps } from './process.ts'

// Story 3.12 : transport SMS si `SEVEN_API_KEY` et `SMS_SENDER` sont posées ; une configuration
// incomplète ou invalide le coupe (les SMS sont alors abandonnés, sans alerte, D77).
function smsFromEnv(env: Record<string, string | undefined>): OutboxDeps['sms'] {
  try {
    const config = readSmsConfig(env)
    return config === null
      ? null
      : { transport: createSevenTransport({ apiKey: config.apiKey }), sender: config.sender }
  } catch {
    return null
  }
}

// Dépendances de la boîte d'envoi en production (story 3.3), partagées par le premier essai
// (Server Action du formulaire, `after()`) et la tâche planifiée (`/api/cron/envoi`) :
// - le pool du rôle `envoi` (ENVOI_DATABASE_URL), un seul par processus ; lève si la variable
//   manque ou est refusée : à l'appelant de n'en retenir qu'un statut ;
// - le transport TEM tiré de la configuration des e-mails (`emailConfigFromEnv`, non nulle) ;
// - l'horloge et les identifiants des alertes (`randomUUID`) ;
// - le journal : `[envoi] <statut> <identifiant du message>`, jamais une adresse, un sujet, une
//   réponse du prestataire ni un message d'erreur.
// Imports relatifs seulement : testé par node --test.

// Options de la 3.13 (D84) : numéro de Cat ; invalide, coupé (aucun SMS à Cat).
function catSmsToFromEnv(env: Record<string, string | undefined>): string | null {
  try {
    return readCatSmsTo(env)
  } catch {
    return null
  }
}

export function createOutboxDeps(
  config: EmailConfig,
  env: Record<string, string | undefined> = process.env,
): OutboxDeps {
  return {
    pool: getEnvoiPool(),
    transport: createTemTransport({
      secretKey: config.temSecretKey,
      projectId: config.temProjectId,
    }),
    config,
    now: () => new Date(),
    newId: () => randomUUID(),
    log: (status, id) => console.info(`[envoi] ${status} ${id}`),
    serverKey: serverKeyFromEnv(env),
    sms: smsFromEnv(env),
    catSmsTo: catSmsToFromEnv(env),
    recapEnabled: env.BOOKING_CAT_RECAP?.trim() === 'true',
  }
}
