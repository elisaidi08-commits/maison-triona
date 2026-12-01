// E-mail de rappel la veille d'un appel (story 3.12, D77 n° 2 : la veille à 17 h, heure de
// Bruxelles). Il ne dit ni le service ni rien de la demande : la date, l'heure, et où déplacer ou
// annuler. Sujet neutre : Scaleway TEM le garde tant que le domaine est actif.
// [BROUILLON] Textes à relire par i18n-copy-editor et à valider par Cat (check:content bloque la
// production tant que la balise reste). Imports relatifs seulement : testé par node --test.
import { libelleHeure, libelleJour, type Langue } from '../booking/display.ts'
import { zonedParts } from '../booking/zoned-time.ts'
import type { RenderedEmail } from './templates.ts'

const ZONE = 'Europe/Brussels'
// Espace insécable (U+00A0) avant « : », comme dans messages/fr.json.
const NBSP = ' '

export function renderBookingReminder(input: { locale: Langue; startsAt: Date }): RenderedEmail {
  const { locale, startsAt } = input
  if (locale !== 'fr' && locale !== 'en') throw new RangeError('Langue inconnue.')
  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime())) {
    throw new RangeError('Date invalide.')
  }
  const { date, time } = zonedParts(startsAt, ZONE)
  const heure = libelleHeure(time, locale)

  if (locale === 'fr') {
    const jour = libelleJour(date, 'fr')
    const jourMinuscule = jour.charAt(0).toLowerCase() + jour.slice(1)
    return {
      subject: `[BROUILLON] Maison Triona${NBSP}: votre appel de demain`,
      text: [
        'Bonjour,',
        '',
        `Nous vous appelons demain, ${jourMinuscule} à ${heure} (heure de Bruxelles).`,
        'Pour déplacer ou annuler cet appel, utilisez le lien reçu dans notre premier e-mail.',
        '',
        'À demain,',
        'Maison Triona',
      ].join('\n'),
    }
  }

  return {
    subject: '[BROUILLON] Maison Triona: your call tomorrow',
    text: [
      'Hello,',
      '',
      `We will call you tomorrow, ${libelleJour(date, 'en')} at ${heure} (Brussels time).`,
      'To move or cancel this call, please use the link in our first email.',
      '',
      'Until tomorrow,',
      'Maison Triona',
    ].join('\n'),
  }
}
