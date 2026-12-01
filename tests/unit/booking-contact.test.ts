import assert from 'node:assert/strict'
import test from 'node:test'
import { createMemoryKey } from '../../src/lib/kms/memory.ts'
import {
  openBookingContact,
  openLinkEmail,
  sealBookingContact,
  sealLinkEmail,
} from '../../src/lib/booking/contact.ts'

const BOOKING = '0b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a'
const OTHER = '9b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a'

test('aller-retour des coordonnées d’un appel', async () => {
  const key = createMemoryKey()
  const sealed = await sealBookingContact(key, BOOKING, {
    email: 'personne@example.org',
    phone: '+32470000000',
    locale: 'fr',
  })
  assert.deepEqual(await openBookingContact(key, BOOKING, sealed), {
    email: 'personne@example.org',
    phone: '+32470000000',
    locale: 'fr',
  })
})

test('un texte chiffré recopié sur une autre réservation ne s’ouvre pas', async () => {
  const key = createMemoryKey()
  const sealed = await sealBookingContact(key, BOOKING, {
    email: 'personne@example.org',
    phone: null,
    locale: 'en',
  })
  await assert.rejects(openBookingContact(key, OTHER, sealed))
})

test('les valeurs hors bornes sont refusées avant tout chiffrement', async () => {
  const key = createMemoryKey()
  await assert.rejects(
    sealBookingContact(key, BOOKING, { email: 'x'.repeat(255), phone: null, locale: 'fr' }),
    RangeError,
  )
  await assert.rejects(
    sealBookingContact(key, BOOKING, { email: 'a@b.c', phone: '0470', locale: 'fr' }),
    RangeError,
  )
})

test('e-mail d’un lien : lié à l’identifiant du jeton', async () => {
  const key = createMemoryKey()
  const sealed = await sealLinkEmail(key, BOOKING, 'personne@example.org')
  assert.equal(await openLinkEmail(key, BOOKING, sealed), 'personne@example.org')
  await assert.rejects(openLinkEmail(key, OTHER, sealed))
})

test('le lien de gestion (3.12 C) voyage chiffré avec les coordonnées, au bon format seulement', async () => {
  const key = createMemoryKey()
  const lien = 'a'.repeat(43)
  const sealed = await sealBookingContact(key, BOOKING, {
    email: 'personne@example.org',
    phone: null,
    locale: 'fr',
    manageToken: lien,
  })
  assert.equal((await openBookingContact(key, BOOKING, sealed)).manageToken, lien)
  await assert.rejects(
    sealBookingContact(key, BOOKING, {
      email: 'personne@example.org',
      phone: null,
      locale: 'fr',
      manageToken: 'trop-court',
    }),
    RangeError,
  )
})
