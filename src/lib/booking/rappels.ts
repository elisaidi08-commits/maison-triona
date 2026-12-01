// Préparation des rappels d'un appel à la réservation (story 3.12, D77) : l'adresse gardée par la
// demande de lien (`email_kms`, rôle `envoi`) est déchiffrée, puis recopiée avec le numéro (si la
// personne a choisi le SMS et s'il est utilisable) et la langue dans `contact_kms`, lié au nouvel
// appel ; les rappels sont calculés (`planReminders`). Tout se fait AVANT la transaction de la
// réservation (aucun appel réseau dedans). Ne lève jamais : sans clé, sans adresse gardée ou en
// panne, l'appel se réserve sans rappel, et le statut le dit à l'appelant (journal sans valeur).
// Imports relatifs seulement : testé par node --test.
import { randomUUID } from 'node:crypto'

import type { ServerKey } from '../kms/scaleway.ts'
import { openLinkEmail, sealBookingContact } from './contact.ts'
import type { BookingMessageTemplate } from '../outbox/repository.ts'
import { planReminders } from './reminders.ts'

const E164 = /^\+[1-9]\d{6,14}$/

/**
 * Numéro saisi → E.164 (« +32 470 11 22 33 » → « +32470112233 », « 0032… » → « +32… ») ; un numéro
 * sans indicatif international, ou avec un « (0) », est écarté (nul) : le SMS ne part pas.
 */
export function telephoneE164(saisie: string): string | null {
  if (typeof saisie !== 'string' || saisie.includes('(')) return null
  let chiffres = saisie.replace(/[\s.\-/]/g, '')
  if (chiffres.startsWith('00')) chiffres = `+${chiffres.slice(2)}`
  return E164.test(chiffres) ? chiffres : null
}

export interface AdresseGardee {
  id: string
  emailKms: string
}

export interface PreparationRappels {
  statut: 'pret' | 'sans-cle' | 'sans-adresse' | 'echec'
  contactKms: string | null
  /** Messages à programmer : l'e-mail de confirmation (3.12 C), puis les rappels (`planReminders`). */
  rappels: { template: BookingMessageTemplate; id: string }[]
}

export async function preparerRappels(
  deps: {
    cle: ServerKey | null
    /** `link_email_kms` du lien d'accès (rôle `envoi`) : nul si le lien n'a pas d'adresse gardée. */
    lireAdresse: (jetonHash: Uint8Array) => Promise<AdresseGardee | null>
  },
  entree: {
    jetonHash: Uint8Array
    bookingId: string
    telephone: string
    langue: 'fr' | 'en'
    sms: boolean
    debut: Date
    maintenant: Date
    /** Story 3.12 C (D81) : lien de gestion de l'appel, gardé chiffré avec les coordonnées. */
    lienGestion?: string
  },
): Promise<PreparationRappels> {
  const rien = (statut: PreparationRappels['statut']): PreparationRappels => ({
    statut,
    contactKms: null,
    rappels: [],
  })
  if (deps.cle === null) return rien('sans-cle')
  try {
    const gardee = await deps.lireAdresse(entree.jetonHash)
    if (gardee === null) return rien('sans-adresse')
    const email = await openLinkEmail(deps.cle, gardee.id, gardee.emailKms)
    const phone = entree.sms ? telephoneE164(entree.telephone) : null
    const contactKms = await sealBookingContact(deps.cle, entree.bookingId, {
      email,
      phone,
      locale: entree.langue,
      ...(entree.lienGestion === undefined ? {} : { manageToken: entree.lienGestion }),
    })
    const rappels = [
      // L'e-mail de confirmation, seulement avec le lien de gestion (3.12 C, D81).
      ...(entree.lienGestion === undefined
        ? []
        : [{ template: 'booking_confirmation_email' as const, id: randomUUID() }]),
      ...planReminders({
        startsAt: entree.debut,
        now: entree.maintenant,
        sms: phone !== null,
      }).map((message) => ({ template: message.template, id: randomUUID() })),
    ]
    return { statut: 'pret', contactKms, rappels }
  } catch {
    return rien('echec')
  }
}
