// Adresse publique du site, sans barre finale (story 4.3). Elle fait les URL absolues des canonical,
// des alternances, du sitemap, de robots.txt, des images de partage et des données structurées.
//
// En production, son absence fait échouer le build (audit du 06/11/2026, §3.1 n° 8) : sans elle,
// tout pointerait vers localhost. Aperçu : sa propre adresse quand l'hébergeur la donne. Ailleurs
// (poste local, CI), repli sur localhost (src/lib/deploiement.ts).

import { adresseApercu, estHoteTechnique, estProduction } from './deploiement.ts'

// Le site reste en noindex tant que SITE_INDEXABLE ne vaut pas « true » (ouverture, story 5.5).
export const indexable = process.env.SITE_INDEXABLE === 'true'

export function siteUrl(): string {
  const url = process.env.SITE_URL?.trim()
  if (url) {
    // Site ouvert sur une adresse technique (vercel.app, netlify.app) : doublon d'index et boucle de
    // redirection (next.config.ts).
    if (indexable && estHoteTechnique(new URL(url).hostname)) {
      throw new Error(
        'SITE_URL ne peut pas être une adresse vercel.app ou netlify.app quand SITE_INDEXABLE vaut « true ».',
      )
    }
    return url.replace(/\/+$/, '')
  }
  // Aperçu sans SITE_URL : sa propre adresse, pour que les images de partage s'affichent.
  const apercu = adresseApercu()
  if (apercu) return apercu
  if (estProduction()) {
    throw new Error(
      'SITE_URL manquante : variable obligatoire en production (le domaine maisontriona.com à l’ouverture, D65).',
    )
  }
  return 'http://localhost:3000'
}
