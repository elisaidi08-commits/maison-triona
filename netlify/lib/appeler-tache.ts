// Appel d'une tâche planifiée du site (D83) : les fonctions planifiées de Netlify remplacent Vercel
// Cron. Elles appellent la route en GET avec `Authorization: Bearer <CRON_SECRET>`, comme Vercel le
// faisait ; la garde reste celle des routes (src/lib/security/cron.ts).
//
// - `URL` : l'adresse principale du site, seule variable d'adresse donnée aux fonctions à
//   l'exécution (docs.netlify.com/build/functions/environment-variables, consulté le 01/12/2026).
// - Les fonctions planifiées ne tournent qu'en production et ont 30 s au plus
//   (docs.netlify.com/build/functions/scheduled-functions) : l'appel est coupé à 28 s ; la route,
//   elle, a ses propres limites (60 s par fonction synchrone chez Netlify).
// - Aucune redirection suivie (`redirect: 'manual'`) : une 308 compterait comme un échec visible.
// - Journal : le nom de la tâche et un statut, jamais le secret ni la réponse.

export async function appelerTache(nom: 'envoi' | 'retention'): Promise<void> {
  const base = process.env.URL?.trim()
  const secret = process.env.CRON_SECRET?.trim()
  if (!base || !secret) {
    console.log(`[tache] ${nom} refused:config`)
    return
  }
  try {
    const reponse = await fetch(new URL(`/api/cron/${nom}`, base), {
      headers: { authorization: `Bearer ${secret}` },
      redirect: 'manual',
      signal: AbortSignal.timeout(28_000),
    })
    console.log(`[tache] ${nom} ${reponse.status}`)
  } catch (erreur) {
    const raison = erreur instanceof Error && erreur.name === 'TimeoutError' ? 'timeout' : 'network'
    console.log(`[tache] ${nom} failed:${raison}`)
  }
}
