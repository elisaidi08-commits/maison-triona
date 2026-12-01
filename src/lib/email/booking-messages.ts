// E-mails à la personne autour d'un appel (story 3.12 C, D57, D81) : confirmation, déplacement,
// annulation (par la personne ou par la maison). Ils ne disent ni le service ni rien de la demande :
// la date, l'heure (Bruxelles), le lien de gestion (déplacer, annuler) quand il existe ; l'invitation
// d'agenda est jointe par l'envoi (`booking-invitation.ts`). Sujets neutres (TEM garde le sujet).
// [BROUILLON] Textes relus par i18n-copy-editor (01/12/2026), à valider par Cat (check:content bloque la
// production tant que la balise reste). Imports relatifs seulement : testé par node --test.
import { libelleHeure, libelleJour, type Langue } from '../booking/display.ts'
import { zonedParts } from '../booking/zoned-time.ts'
import type { RenderedEmail } from './templates.ts'

const ZONE = 'Europe/Brussels'
// Espace insécable (U+00A0) : la date et l'heure ne se coupent pas en fin de ligne.
const NBSP = ' '
const insecable = (texte: string) => texte.replace(/ /g, NBSP)
const HTTPS = /^https:\/\/[^\s]+$/

export type BookingMessageKind =
  'confirmation' | 'moved' | 'cancelled_by_guest' | 'cancelled_by_house'

export interface BookingMessageInput {
  kind: BookingMessageKind
  locale: Langue
  startsAt: Date
  /** Page de gestion de l'appel (déplacer, annuler) ; absente d'un appel annulé. */
  manageUrl?: string
  /** Page pour convenir d'un nouvel appel (annulation par la maison). */
  newCallUrl?: string
}

function quand(startsAt: Date, locale: Langue): { jour: string; heure: string } {
  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime())) {
    throw new RangeError('Date invalide.')
  }
  const { date, time } = zonedParts(startsAt, ZONE)
  const jour = libelleJour(date, locale)
  return {
    jour: insecable(locale === 'fr' ? jour.charAt(0).toLowerCase() + jour.slice(1) : jour),
    heure: insecable(libelleHeure(time, locale)),
  }
}

function lien(url: string | undefined): string {
  if (url === undefined || !HTTPS.test(url)) throw new RangeError('Lien invalide.')
  return url
}

export function renderBookingMessage(input: BookingMessageInput): RenderedEmail {
  const { kind, locale } = input
  if (locale !== 'fr' && locale !== 'en') throw new RangeError('Langue inconnue.')
  const { jour, heure } = quand(input.startsAt, locale)

  if (locale === 'fr') {
    const signature = ['', 'Maison Triona']
    switch (kind) {
      case 'confirmation':
        return {
          subject: '[BROUILLON] Votre appel est confirmé · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Nous vous appelons ${jour} à ${heure} (heure de Bruxelles). L’invitation pour votre agenda est jointe à ce message.`,
            '',
            `Pour déplacer ou annuler cet appel${NBSP}:`,
            lien(input.manageUrl),
            '',
            `Ce lien vous est personnel${NBSP}; il reste valable jusqu’à la fin de l’appel.`,
            '',
            'Au plaisir de vous parler,',
            'Maison Triona',
          ].join('\n'),
        }
      case 'moved':
        return {
          subject: '[BROUILLON] Votre appel est déplacé · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Votre appel est désormais prévu ${jour} à ${heure} (heure de Bruxelles). L’invitation jointe remplace la précédente dans votre agenda.`,
            '',
            `Pour le déplacer à nouveau ou l’annuler${NBSP}:`,
            lien(input.manageUrl),
            ...signature,
          ].join('\n'),
        }
      case 'cancelled_by_guest':
        return {
          subject: '[BROUILLON] Votre appel est annulé · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Votre appel du ${jour} à ${heure} est bien annulé. Le fichier joint permet de le retirer de votre agenda.`,
            '',
            'Vous pouvez nous écrire à tout moment pour convenir d’un autre appel.',
            ...signature,
          ].join('\n'),
        }
      case 'cancelled_by_house':
        return {
          subject: '[BROUILLON] Votre appel est annulé · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Nous sommes au regret de devoir annuler notre appel du ${jour} à ${heure}. Le fichier joint permet de le retirer de votre agenda.`,
            '',
            `Pour convenir d’un autre moment${NBSP}:`,
            lien(input.newCallUrl),
            '',
            'Avec nos excuses,',
            'Maison Triona',
          ].join('\n'),
        }
    }
  }

  const signature = ['', 'Maison Triona']
  switch (kind) {
    case 'confirmation':
      return {
        subject: '[BROUILLON] Your call is confirmed · Maison Triona',
        text: [
          'Hello,',
          '',
          `We will call you on ${jour} at ${heure} (Brussels time). A calendar invitation is attached.`,
          '',
          'To rearrange or cancel this call:',
          lien(input.manageUrl),
          '',
          'This link is personal to you and remains valid until the end of the call.',
          '',
          'We look forward to speaking with you,',
          'Maison Triona',
        ].join('\n'),
      }
    case 'moved':
      return {
        subject: '[BROUILLON] Your call has been rearranged · Maison Triona',
        text: [
          'Hello,',
          '',
          `Your call is now arranged for ${jour} at ${heure} (Brussels time). The attached invitation replaces the previous one in your calendar.`,
          '',
          'To rearrange it again or cancel it:',
          lien(input.manageUrl),
          ...signature,
        ].join('\n'),
      }
    case 'cancelled_by_guest':
      return {
        subject: '[BROUILLON] Your call has been cancelled · Maison Triona',
        text: [
          'Hello,',
          '',
          `Your call on ${jour} at ${heure} has been cancelled. The attached file lets you remove it from your calendar.`,
          '',
          'You are welcome to write to us at any time to arrange another call.',
          ...signature,
        ].join('\n'),
      }
    case 'cancelled_by_house':
      return {
        subject: '[BROUILLON] Your call has been cancelled · Maison Triona',
        text: [
          'Hello,',
          '',
          `We are sorry to have to cancel our call on ${jour} at ${heure}. The attached file lets you remove it from your calendar.`,
          '',
          'To arrange another time:',
          lien(input.newCallUrl),
          '',
          'With our apologies,',
          'Maison Triona',
        ].join('\n'),
      }
  }
}
