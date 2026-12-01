// Invitation d'agenda jointe aux e-mails de l'appel (story 3.12 C, D81) : `REQUEST` à la confirmation
// et au déplacement (même UID, séquence de la base : l'agenda remplace l'événement), `CANCEL` à
// l'annulation (il le retire). Même titre et même phrase que le fichier « Ajouter à mon agenda »
// (messages/*.json, `Booking.ics`, recopiés ici : l'envoi ne passe pas par next-intl ; un test
// vérifie qu'ils restent identiques). Ni service, ni nom, ni numéro, ni lien.
// Imports relatifs seulement : testé par node --test.
import { bookingUid, buildIcs } from '../booking/ics.ts'
import type { EmailAttachment } from './tem.ts'

export const INVITATION_TEXTS = {
  fr: {
    summary: 'Appel · Maison Triona',
    description: 'Maison Triona vous appelle au numéro indiqué.',
  },
  en: {
    summary: 'Call · Maison Triona',
    description: 'Maison Triona will call you on the number you gave.',
  },
} as const

export function bookingInvitation(input: {
  bookingId: string
  start: Date
  end: Date
  sequence: number
  locale: 'fr' | 'en'
  attendee: string
  method: 'REQUEST' | 'CANCEL'
  now: Date
}): EmailAttachment {
  const textes = INVITATION_TEXTS[input.locale]
  const ics = buildIcs({
    uid: bookingUid(input.bookingId, 'guest'),
    start: input.start,
    end: input.end,
    stamp: input.now,
    summary: textes.summary,
    description: textes.description,
    sequence: input.sequence,
    method: input.method,
    attendee: input.attendee,
  })
  return {
    name: input.locale === 'fr' ? 'appel.ics' : 'call.ics',
    type: 'text/calendar',
    content: Buffer.from(ics, 'utf8').toString('base64'),
  }
}

/**
 * Options de la 3.13 (D84) : l'invitation dans l'agenda de Cat (UID `<id>-host@`, distinct de celui
 * de la personne). Titre neutre ; description = le lien vers l'appel dans le coffre (spec §3.3), qui
 * demande sa connexion : Google ne reçoit que le titre, l'heure et ce lien.
 */
export function catInvitation(input: {
  bookingId: string
  start: Date
  end: Date
  sequence: number
  attendee: string
  callUrl: string
  method: 'REQUEST' | 'CANCEL'
  now: Date
}): EmailAttachment {
  const ics = buildIcs({
    uid: bookingUid(input.bookingId, 'host'),
    start: input.start,
    end: input.end,
    stamp: input.now,
    summary: INVITATION_TEXTS.fr.summary,
    description: input.callUrl,
    sequence: input.sequence,
    method: input.method,
    attendee: input.attendee,
  })
  return {
    name: 'appel.ics',
    type: 'text/calendar',
    content: Buffer.from(ics, 'utf8').toString('base64'),
  }
}
