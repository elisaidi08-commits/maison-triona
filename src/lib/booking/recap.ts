// Récapitulatif du matin à Cat (options de la story 3.13, D84) : dû les jours ouvrés (lundi à
// vendredi), à partir de 8 h, heure de Bruxelles, et jusqu'à midi (une tâche d'envoi en retard le
// rattrape ; l'après-midi, il n'a plus de sens). Rend le jour local (« AAAA-MM-JJ ») ou nul.
// La tâche d'envoi l'appelle à chaque passe ; la base n'en accepte qu'un par jour.
// Imports relatifs seulement : testé par node --test.
import { isoWeekday, zonedParts } from './zoned-time.ts'

const ZONE = 'Europe/Brussels'

export function recapDay(now: Date): string | null {
  const { date, time } = zonedParts(now, ZONE)
  if (isoWeekday(date) > 5) return null
  return time >= '08:00' && time < '12:00' ? date : null
}
