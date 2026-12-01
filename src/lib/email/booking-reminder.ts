// E-mail de rappel la veille d'un appel (story 3.12, D77 n° 2 : la veille à 17 h, heure de
// Bruxelles). Il ne dit ni le service ni rien de la demande : la date, l'heure, et comment déplacer
// ou annuler. Sujet neutre : Scaleway TEM le garde tant que le domaine est actif.
// [BROUILLON] Textes relus par i18n-copy-editor (01/12/2026), à valider par Cat (check:content
// bloque la production tant que la balise reste). Déplacer ou annuler : renvoi à la page Contact,
// car l'e-mail de confirmation qui porte le lien de gestion n'existe pas encore (3.12 C, D77 n° 5)
// et seule l'empreinte de ce lien est gardée ; à remplacer par « le lien de l'e-mail qui le
// confirmait » quand la 3.12 C sera faite. Imports relatifs seulement : testé par node --test.
import { libelleHeure, libelleJour, type Langue } from '../booking/display.ts'
import { zonedParts } from '../booking/zoned-time.ts'
import type { RenderedEmail } from './templates.ts'

const ZONE = 'Europe/Brussels'
// Espace insécable (U+00A0) : la date et l'heure ne se coupent pas en fin de ligne (« 10 h » / « 30 »).
const NBSP = ' '
const insecable = (texte: string) => texte.replace(/ /g, NBSP)

export function renderBookingReminder(input: {
  locale: Langue
  startsAt: Date
  /** Story 3.12 C : page de gestion ; absente d'un appel réservé avant (renvoi à la page Contact). */
  manageUrl?: string
}): RenderedEmail {
  const { locale, startsAt } = input
  if (input.manageUrl !== undefined && !/^https:\/\/[^\s]+$/.test(input.manageUrl)) {
    throw new RangeError('Lien invalide.')
  }
  if (locale !== 'fr' && locale !== 'en') throw new RangeError('Langue inconnue.')
  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime())) {
    throw new RangeError('Date invalide.')
  }
  const { date, time } = zonedParts(startsAt, ZONE)
  const heure = insecable(libelleHeure(time, locale))

  if (locale === 'fr') {
    const jour = libelleJour(date, 'fr')
    const jourMinuscule = insecable(jour.charAt(0).toLowerCase() + jour.slice(1))
    return {
      subject: '[BROUILLON] Votre appel de demain · Maison Triona',
      text: [
        'Bonjour,',
        '',
        `Nous vous appelons demain, ${jourMinuscule} à ${heure} (heure de Bruxelles).`,
        ...(input.manageUrl === undefined
          ? [
              'Pour déplacer ou annuler cet appel, il vous suffit de nous écrire depuis la page Contact de notre site.',
            ]
          : ['', `Pour déplacer ou annuler cet appel${NBSP}:`, input.manageUrl]),
        '',
        'À demain,',
        'Maison Triona',
      ].join('\n'),
    }
  }

  return {
    subject: '[BROUILLON] Your call tomorrow · Maison Triona',
    text: [
      'Hello,',
      '',
      `We will call you tomorrow, ${insecable(libelleJour(date, 'en'))} at ${heure} (Brussels time).`,
      ...(input.manageUrl === undefined
        ? [
            'To rearrange or cancel this call, simply write to us from the Contact page of our website.',
          ]
        : ['', 'To rearrange or cancel this call:', input.manageUrl]),
      '',
      'Speak to you tomorrow,',
      'Maison Triona',
    ].join('\n'),
  }
}
