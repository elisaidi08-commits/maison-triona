import { appelerTache } from '../lib/appeler-tache.ts'

// Conservation du coffre (story 3.2 D) : demandes échues, sessions, compteurs, coordonnées chiffrées
// des appels passés (3.12, D81). Chaque jour à 03:00 UTC (remplace `0 3 * * *` de vercel.json, D83).
export default async function tacheRetention(): Promise<void> {
  await appelerTache('retention')
}

export const config = { schedule: '0 3 * * *' }
