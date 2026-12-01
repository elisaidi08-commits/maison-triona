import { appelerTache } from '../lib/appeler-tache.ts'

// Boîte d'envoi (story 3.3) : reprises, suivi de livraison, rappels de la veille, SMS, déplacements
// et annulations. Toutes les 5 minutes, en UTC (remplace `*/5 * * * *` de vercel.json, D83).
export default async function tacheEnvoi(): Promise<void> {
  await appelerTache('envoi')
}

export const config = { schedule: '*/5 * * * *' }
