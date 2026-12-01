// Où tourne le site : poste local ou CI, aperçu, ou production (D83 : Netlify ; Vercel reste reconnu).
// Imports relatifs seulement : testé par node --test.
//
// Toutes les protections qui dépendent de l'environnement passent par ici : secrets obligatoires
// (aucun repli de développement), TLS de la base, noindex, mesure coupée sur un aperçu, gardes du
// build. Une seule règle : **dans le doute, on est déployé**. Un déploiement non reconnu est traité
// comme un aperçu, jamais comme un poste local.
//
// - Vercel : `VERCEL_ENV` (`production`, `preview`, `development`), posé au build et à l'exécution.
// - Netlify : à l'exécution, les fonctions ne reçoivent que `URL`, `SITE_NAME` et `SITE_ID`
//   (docs.netlify.com/build/functions/environment-variables, consulté le 01/12/2026) ; `CONTEXT` et
//   `NETLIFY` n'existent qu'au build. D'où `DEPLOY_ENV`, posée dans Netlify pour chaque contexte
//   (`production` en production, `preview` pour les aperçus et les branches). Sans elle, la seule
//   présence de `NETLIFY`, `CONTEXT` ou `SITE_ID` suffit à classer le déploiement en aperçu.

type Environnement = Record<string, string | undefined>

export type Deploiement = 'production' | 'preview'

function valeur(env: Environnement, nom: string): string | undefined {
  const brute = env[nom]?.trim()
  return brute ? brute : undefined
}

/** `null` : poste local ou CI. Sinon le type de déploiement (aperçu par défaut). */
export function deploiement(env: Environnement = process.env): Deploiement | null {
  const vercel = valeur(env, 'VERCEL_ENV')
  if (vercel) return vercel === 'production' ? 'production' : 'preview'
  const explicite = valeur(env, 'DEPLOY_ENV')
  if (explicite) return explicite === 'production' ? 'production' : 'preview'
  // Build Netlify : `CONTEXT` vaut `production`, `deploy-preview`, `branch-deploy`…
  const contexte = valeur(env, 'CONTEXT')
  if (contexte) return contexte === 'production' ? 'production' : 'preview'
  if (valeur(env, 'NETLIFY') || valeur(env, 'SITE_ID')) return 'preview'
  return null
}

/** Vrai sur tout déploiement (production ou aperçu), faux sur un poste local ou en CI. */
export function estDeploye(env: Environnement = process.env): boolean {
  return deploiement(env) !== null
}

/** Vrai seulement en production. */
export function estProduction(env: Environnement = process.env): boolean {
  return deploiement(env) === 'production'
}

/**
 * Adresse propre d'un aperçu, sans barre finale, quand l'hébergeur la donne : `VERCEL_URL` (Vercel),
 * `DEPLOY_PRIME_URL` (Netlify, au build seulement). `undefined` hors aperçu ou si elle manque.
 */
export function adresseApercu(env: Environnement = process.env): string | undefined {
  if (deploiement(env) !== 'preview') return undefined
  const vercel = valeur(env, 'VERCEL_URL')
  if (vercel) return `https://${vercel}`.replace(/\/+$/, '')
  const netlify = valeur(env, 'DEPLOY_PRIME_URL')
  if (netlify) return netlify.replace(/\/+$/, '')
  return undefined
}

/** Adresses techniques des hébergeurs : jamais l'adresse d'un site ouvert (doublon d'index). */
export const HOTES_TECHNIQUES = ['.vercel.app', '.netlify.app'] as const

export function estHoteTechnique(hote: string): boolean {
  return HOTES_TECHNIQUES.some((suffixe) => hote.endsWith(suffixe))
}

/**
 * Garde du build (next.config.ts) : un build Netlify de production sans `DEPLOY_ENV=production`
 * échoue. Sans elle, les fonctions se croiraient sur un aperçu à l'exécution (mesure coupée, page de
 * démonstration servie, contrôle du https de SITE_URL levé), car `CONTEXT` n'y existe plus. Le
 * message ne cite aucune valeur.
 */
export function verifierDeploiementAuBuild(env: Environnement = process.env): void {
  if (valeur(env, 'CONTEXT') !== 'production') return
  if (valeur(env, 'DEPLOY_ENV') === 'production') return
  throw new Error(
    'DEPLOY_ENV doit valoir « production » dans le contexte de production de Netlify (src/lib/deploiement.ts).',
  )
}
