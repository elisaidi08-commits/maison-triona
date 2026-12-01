import assert from 'node:assert/strict'
import test from 'node:test'
import { openBookingContact, sealLinkEmail } from '../../src/lib/booking/contact.ts'
import { preparerRappels, telephoneE164 } from '../../src/lib/booking/rappels.ts'
import { createMemoryKey } from '../../src/lib/kms/memory.ts'

const LIEN = '1b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a'
const APPEL = '2b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a'
const DEBUT = new Date('2026-12-08T09:30:00Z')
const MAINTENANT = new Date('2026-12-01T12:00:00Z')

test('le numéro passe au format international, sinon il est écarté', () => {
  assert.equal(telephoneE164('+32 470 11 22 33'), '+32470112233')
  assert.equal(telephoneE164('0032 (0)470.11.22.33'), null)
  assert.equal(telephoneE164('0032 470-11-22-33'), '+32470112233')
  assert.equal(telephoneE164('0470 11 22 33'), null)
  assert.equal(telephoneE164(''), null)
})

test('avec la clé serveur et l’adresse du lien : coordonnées liées à l’appel et rappels', async () => {
  const cle = createMemoryKey()
  const emailKms = await sealLinkEmail(cle, LIEN, 'personne-factice@exemple.test')
  const resultat = await preparerRappels(
    { cle, lireAdresse: async () => ({ id: LIEN, emailKms }) },
    {
      jetonHash: Buffer.alloc(32, 1),
      bookingId: APPEL,
      telephone: '+32 470 11 22 33',
      langue: 'en',
      sms: true,
      debut: DEBUT,
      maintenant: MAINTENANT,
    },
  )
  assert.equal(resultat.statut, 'pret')
  assert.deepEqual(await openBookingContact(cle, APPEL, resultat.contactKms!), {
    email: 'personne-factice@exemple.test',
    phone: '+32470112233',
    locale: 'en',
  })
  assert.deepEqual(
    resultat.rappels.map((r) => r.template),
    ['booking_sms_confirmation', 'booking_reminder_email', 'booking_sms_reminder'],
  )
  assert.ok(resultat.rappels.every((r) => typeof r.id === 'string' && r.id.length === 36))
})

test('SMS choisi mais numéro inutilisable : e-mail seulement, numéro non gardé', async () => {
  const cle = createMemoryKey()
  const emailKms = await sealLinkEmail(cle, LIEN, 'personne-factice@exemple.test')
  const resultat = await preparerRappels(
    { cle, lireAdresse: async () => ({ id: LIEN, emailKms }) },
    {
      jetonHash: Buffer.alloc(32, 1),
      bookingId: APPEL,
      telephone: '0470 11 22 33',
      langue: 'fr',
      sms: true,
      debut: DEBUT,
      maintenant: MAINTENANT,
    },
  )
  assert.equal(resultat.statut, 'pret')
  assert.equal((await openBookingContact(cle, APPEL, resultat.contactKms!)).phone, null)
  assert.deepEqual(
    resultat.rappels.map((r) => r.template),
    ['booking_reminder_email'],
  )
})

test('sans clé, sans adresse gardée ou en panne : aucun rappel, jamais d’erreur', async () => {
  const entree = {
    jetonHash: Buffer.alloc(32, 1),
    bookingId: APPEL,
    telephone: '+32 470 11 22 33',
    langue: 'fr' as const,
    sms: true,
    debut: DEBUT,
    maintenant: MAINTENANT,
  }
  const sansCle = await preparerRappels({ cle: null, lireAdresse: async () => null }, entree)
  assert.deepEqual(sansCle, { statut: 'sans-cle', contactKms: null, rappels: [] })
  const sansAdresse = await preparerRappels(
    { cle: createMemoryKey(), lireAdresse: async () => null },
    entree,
  )
  assert.deepEqual(sansAdresse, { statut: 'sans-adresse', contactKms: null, rappels: [] })
  const enPanne = await preparerRappels(
    {
      cle: createMemoryKey(),
      lireAdresse: async () => {
        throw new Error('base')
      },
    },
    entree,
  )
  assert.deepEqual(enPanne, { statut: 'echec', contactKms: null, rappels: [] })
  // Adresse chiffrée avec une autre clé ou liée à un autre lien : échec, pas d'erreur.
  const autre = await sealLinkEmail(createMemoryKey(), LIEN, 'personne-factice@exemple.test')
  const mauvaiseCle = await preparerRappels(
    { cle: createMemoryKey(), lireAdresse: async () => ({ id: LIEN, emailKms: autre }) },
    entree,
  )
  assert.equal(mauvaiseCle.statut, 'echec')
})

test('avec le lien de gestion (3.12 C) : l’e-mail de confirmation en tête, et le lien chiffré', async () => {
  const cle = createMemoryKey()
  const emailKms = await sealLinkEmail(cle, LIEN, 'personne-factice@exemple.test')
  const lien = 'c'.repeat(43)
  const resultat = await preparerRappels(
    { cle, lireAdresse: async () => ({ id: LIEN, emailKms }) },
    {
      jetonHash: Buffer.alloc(32, 1),
      bookingId: APPEL,
      telephone: '+32 470 11 22 33',
      langue: 'fr',
      sms: false,
      debut: DEBUT,
      maintenant: MAINTENANT,
      lienGestion: lien,
    },
  )
  assert.deepEqual(
    resultat.rappels.map((r) => r.template),
    ['booking_confirmation_email', 'booking_reminder_email'],
  )
  assert.equal((await openBookingContact(cle, APPEL, resultat.contactKms!)).manageToken, lien)
})
