// E-mails à la personne autour d'un appel (story 3.12 C, D57, D81) : confirmation, déplacement,
// annulation (par la personne ou par la maison). Ils ne disent ni le service ni rien de la demande :
// la date, l'heure (Bruxelles), le lien de gestion (déplacer, annuler) quand il existe ; l'invitation
// d'agenda est jointe par l'envoi (`booking-invitation.ts`). Sujets neutres (TEM garde le sujet).
// [BROUILLON] Textes à relire par i18n-copy-editor et à valider par Cat (check:content bloque la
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
          subject: '[BROUILLON] Votre appel est convenu · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Nous vous appelons ${jour} à ${heure} (heure de Bruxelles). L’invitation est jointe à ce message.`,
            '',
            'Pour déplacer ou annuler cet appel :',
            lien(input.manageUrl),
            '',
            'Ce lien vous est personnel ; il reste valable jusqu’à la fin de l’appel.',
            ...signature,
          ].join('\n'),
        }
      case 'moved':
        return {
          subject: '[BROUILLON] Votre appel est déplacé · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Votre appel est désormais prévu ${jour} à ${heure} (heure de Bruxelles). L’invitation jointe remplace la précédente.`,
            '',
            'Pour le déplacer à nouveau ou l’annuler :',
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
            `Votre appel du ${jour} à ${heure} est bien annulé. L’invitation jointe le retire de votre agenda.`,
            '',
            'Nous restons à votre disposition, quand vous le souhaiterez.',
            ...signature,
          ].join('\n'),
        }
      case 'cancelled_by_house':
        return {
          subject: '[BROUILLON] Votre appel est annulé · Maison Triona',
          text: [
            'Bonjour,',
            '',
            `Nous sommes au regret de devoir annuler notre appel du ${jour} à ${heure}. L’invitation jointe le retire de votre agenda.`,
            '',
            'Pour convenir d’un autre moment :',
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
        subject: '[BROUILLON] Your call is arranged · Maison Triona',
        text: [
          'Hello,',
          '',
          `We will call you on ${jour} at ${heure} (Brussels time). The invitation is attached.`,
          '',
          'To rearrange or cancel this call:',
          lien(input.manageUrl),
          '',
          'This link is personal to you and remains valid until the end of the call.',
          ...signature,
        ].join('\n'),
      }
    case 'moved':
      return {
        subject: '[BROUILLON] Your call has been rearranged · Maison Triona',
        text: [
          'Hello,',
          '',
          `Your call is now arranged for ${jour} at ${heure} (Brussels time). The attached invitation replaces the previous one.`,
          '',
          'To rearrange it again or cancel it:',
          lien(input.manageUrl),
          ...signature,
        ].join('\n'),
      }
    case 'cancelled_by_guest':
      return {
        subject: '[BROUILLON] Your call is cancelled · Maison Triona',
        text: [
          'Hello,',
          '',
          `Your call on ${jour} at ${heure} has been cancelled. The attached invitation removes it from your calendar.`,
          '',
          'We remain at your disposal whenever you wish.',
          ...signature,
        ].join('\n'),
      }
    case 'cancelled_by_house':
      return {
        subject: '[BROUILLON] Your call is cancelled · Maison Triona',
        text: [
          'Hello,',
          '',
          `We regret that we have to cancel our call on ${jour} at ${heure}. The attached invitation removes it from your calendar.`,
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
