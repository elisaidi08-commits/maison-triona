// Coordonnées d'un appel chiffrées par la clé serveur (story 3.12, spec §4.1) : l'e-mail, le
// numéro si la personne a choisi le SMS, la langue. Liées à leur ligne par la donnée associée
// (`booking-contact:<id>`, `link-email:<id>`). Bornes vérifiées avant tout appel au Key Manager.
// Imports relatifs seulement : testé par node --test.
import type { ServerKey } from '../kms/scaleway.ts'
import { isTokenFormat } from './tokens.ts'

export interface BookingContact {
  email: string
  phone: string | null
  locale: 'fr' | 'en'
  /**
   * Story 3.12 C (D81) : le lien de gestion (déplacer, annuler), pour les e-mails de confirmation et
   * de déplacement, le rappel de la veille et leurs reprises. Absent d'un contenu antérieur.
   */
  manageToken?: string
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const E164 = /^\+[1-9]\d{6,14}$/
const EMAIL_MAX = 254

function assertId(id: string): void {
  if (!UUID.test(id)) throw new RangeError('Identifiant invalide')
}

function assertEmail(email: string): void {
  if (
    typeof email !== 'string' ||
    email.length < 3 ||
    email.length > EMAIL_MAX ||
    !email.includes('@')
  ) {
    throw new RangeError('Adresse invalide')
  }
}

function assertContact(contact: BookingContact): void {
  assertEmail(contact.email)
  if (contact.phone !== null && !E164.test(contact.phone)) throw new RangeError('Numéro invalide')
  if (contact.locale !== 'fr' && contact.locale !== 'en') throw new RangeError('Langue invalide')
  if (contact.manageToken !== undefined && !isTokenFormat(contact.manageToken)) {
    throw new RangeError('Lien de gestion invalide')
  }
}

export async function sealBookingContact(
  key: ServerKey,
  bookingId: string,
  contact: BookingContact,
): Promise<string> {
  assertId(bookingId)
  assertContact(contact)
  const payload = JSON.stringify({
    e: contact.email,
    p: contact.phone,
    l: contact.locale,
    ...(contact.manageToken === undefined ? {} : { g: contact.manageToken }),
  })
  return key.encrypt(payload, `booking-contact:${bookingId}`)
}

export async function openBookingContact(
  key: ServerKey,
  bookingId: string,
  sealed: string,
): Promise<BookingContact> {
  assertId(bookingId)
  const raw = JSON.parse(await key.decrypt(sealed, `booking-contact:${bookingId}`)) as {
    e: unknown
    p: unknown
    l: unknown
    g?: unknown
  }
  const contact = {
    email: raw.e,
    phone: raw.p,
    locale: raw.l,
    ...(raw.g === undefined ? {} : { manageToken: raw.g }),
  } as BookingContact
  assertContact(contact)
  return contact
}

export async function sealLinkEmail(
  key: ServerKey,
  tokenId: string,
  email: string,
): Promise<string> {
  assertId(tokenId)
  assertEmail(email)
  return key.encrypt(email, `link-email:${tokenId}`)
}

export async function openLinkEmail(
  key: ServerKey,
  tokenId: string,
  sealed: string,
): Promise<string> {
  assertId(tokenId)
  const email = await key.decrypt(sealed, `link-email:${tokenId}`)
  assertEmail(email)
  return email
}
