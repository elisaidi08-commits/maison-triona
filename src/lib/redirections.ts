// Redirection des adresses techniques de l'hébergeur (vercel.app, netlify.app, D83) vers le domaine
// (next.config.ts, `redirects()`). Le jour de l'ouverture, elles redirigent vers le domaine (308) :
// sinon elles seraient indexables en double (audit du 06/11/2026, §3.1 n° 7). Inactive d'ici là,
// jamais sur un aperçu, et jamais vers une adresse technique (boucle) : siteUrl() refuse alors le build.
// Imports relatifs seulement : testé par node --test.

// Tout sauf les tâches planifiées : elles appellent `/api/cron/retention` et `/api/cron/envoi` sans
// suivre de redirection (netlify/functions/, `redirect: 'manual'`) ; une 308 ferait échouer chaque
// passage sans bruit. Les deux routes restent protégées par `CRON_SECRET`
// (src/lib/security/cron.ts), quelle que soit l'adresse.
import { estHoteTechnique, HOTES_TECHNIQUES } from './deploiement.ts'

export const HORS_TACHES_PLANIFIEES = '/:path((?!api/cron/).*)'

export interface RedirectionHote {
  source: string
  has: { type: 'host'; value: string }[]
  destination: string
  permanent: boolean
}

export function redirectionsHotesTechniques(options: {
  ouvert: boolean
  siteUrl: string | undefined
}): RedirectionHote[] {
  const site = options.siteUrl?.trim().replace(/\/+$/, '')
  if (!options.ouvert || !site || estHoteTechnique(new URL(site).hostname)) return []
  return HOTES_TECHNIQUES.map((suffixe) => ({
    source: HORS_TACHES_PLANIFIEES,
    has: [{ type: 'host' as const, value: `.*${suffixe.replaceAll('.', '\\.')}` }],
    destination: `${site}/:path`,
    permanent: true,
  }))
}
