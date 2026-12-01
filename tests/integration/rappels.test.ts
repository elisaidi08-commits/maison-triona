import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import sodium from 'libsodium-wrappers-sumo'
import pg from 'pg'

import {
  bookSlot,
  cancelBookingByToken,
  createBookingLink,
  moveBookingByToken,
  requestAccessLink,
} from '../../src/lib/booking/bookings.ts'
import {
  openBookingContact,
  openLinkEmail,
  sealBookingContact,
  sealLinkEmail,
} from '../../src/lib/booking/contact.ts'
import { planReminders } from '../../src/lib/booking/reminders.ts'
import { deriveManageToken, generateToken, hashToken } from '../../src/lib/booking/tokens.ts'
import {
  addDays,
  isoWeekday,
  zonedParts,
  zonedTimeToUtc,
} from '../../src/lib/booking/zoned-time.ts'
import { migrate } from '../../src/lib/db/migrate.ts'
import { createMemoryKey } from '../../src/lib/kms/memory.ts'
import { runRetention } from '../../src/lib/vault/conservation.ts'
import { sealBooking } from '../../src/lib/vault/seal.ts'
import {
  applyRoles,
  coffrePool,
  envoiPool,
  insererHorsGardes,
  resetDatabase,
  TEST_DATABASE_URL,
  testPool,
} from './helpers.ts'

// Rappels et SMS (story 3.12, migration 0015) : coordonnées chiffrées par la clé serveur (double
// local des tests), droits par rôle, réservation par la fonction remplacée, messages programmés,
// effacement par la conservation. Aucune donnée réelle.

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
const FUSEAU = 'Europe/Brussels'
const MINUTE = 60_000
const CAT = 'cat-rappels@exemple.test'
const SECRET = 'secret-factice-des-tests-de-rappels-0123456'
const AUJOURDHUI = zonedParts(new Date(), FUSEAU).date
const LUNDI = addDays(AUJOURDHUI, 7 + ((8 - isoWeekday(AUJOURDHUI)) % 7))
const MARDI = addDays(LUNDI, 1)
const MAINTENANT = zonedTimeToUtc(LUNDI, '09:00', FUSEAU)
const MARDI_1030 = zonedTimeToUtc(MARDI, '10:30', FUSEAU)
const PRIVACY = '2026-11-18'
const REFUS = { code: '42501' }
const CONTROLE = { code: '23514' }
const CONTACT = {
  email: 'personne-factice@exemple.test',
  phone: '+32470000000',
  locale: 'fr' as const,
}

const admin = testPool()
const coffre = coffrePool()
const envoi = envoiPool()
const site = new pg.Pool({
  connectionString: TEST_DATABASE_URL,
  options: '-c role=site_public',
  max: 4,
})
const cle = createMemoryKey()
let clePublique: string

async function reserverAvecRappels(sms: boolean) {
  const acces = (await createBookingLink(coffre, CAT, MAINTENANT)).token
  const bookingId = randomUUID()
  const contactKms = await sealBookingContact(cle, bookingId, {
    ...CONTACT,
    phone: sms ? CONTACT.phone : null,
  })
  const resultat = await bookSlot(site, {
    token: acces,
    manageToken: deriveManageToken(acces, SECRET),
    start: MARDI_1030,
    sealed: await sealBooking(
      { nom: 'Nom Factice', telephone: '+32 470 00 00 00', langue: 'fr', sms, origine: null },
      clePublique,
    ),
    privacyVersion: PRIVACY,
    now: MAINTENANT,
    bookingId,
    contactKms,
    reminders: planReminders({ startsAt: MARDI_1030, now: MAINTENANT, sms }),
    catSms: true,
  })
  assert.equal(resultat.status, 'booked')
  return { bookingId, acces, gestion: deriveManageToken(acces, SECRET) }
}

describe('rappels et SMS (3.12, migration 0015)', () => {
  before(async () => {
    await sodium.ready
    clePublique = sodium.to_base64(
      sodium.crypto_box_keypair().publicKey,
      sodium.base64_variants.ORIGINAL,
    )
    await resetDatabase(admin)
    await migrate(admin, MIGRATIONS)
    await applyRoles(admin)
  })
  beforeEach(async () => {
    await admin.query('DELETE FROM outbox')
    await admin.query('DELETE FROM bookings')
    await admin.query('DELETE FROM booking_tokens')
    await admin.query('UPDATE booking_settings SET daily_cap = 4, min_notice_minutes = 1440')
    await admin.query("UPDATE availability_exceptions SET active = false WHERE kind = 'holiday'")
  })
  after(async () => {
    await site.end()
    await envoi.end()
    await coffre.end()
    await admin.end()
  })

  it('la réservation écrit les coordonnées chiffrées et programme les rappels, séquence 0', async () => {
    const { bookingId } = await reserverAvecRappels(true)
    const { rows } = await envoi.query('SELECT contact_kms FROM bookings WHERE id = $1', [
      bookingId,
    ])
    assert.deepEqual(await openBookingContact(cle, bookingId, rows[0].contact_kms), CONTACT)
    const { rows: messages } = await admin.query(
      "SELECT template, booking_id, booking_sequence, next_attempt_at FROM outbox WHERE template NOT LIKE 'cat_%' ORDER BY next_attempt_at",
    )
    assert.deepEqual(
      messages.map((m) => m.template),
      ['booking_sms_confirmation', 'booking_reminder_email', 'booking_sms_reminder'],
    )
    assert.ok(messages.every((m) => m.booking_id === bookingId && m.booking_sequence === 0))
    // Heures calculées par la base (0015), identiques à celles de `planReminders` (D77).
    const attendu = planReminders({ startsAt: MARDI_1030, now: new Date(), sms: true })
    for (const template of ['booking_reminder_email', 'booking_sms_reminder']) {
      assert.equal(
        messages.find((m) => m.template === template).next_attempt_at.toISOString(),
        attendu.find((m) => m.template === template)!.sendAt.toISOString(),
        template,
      )
    }
  })

  it('une annulation garde les coordonnées et programme l’e-mail d’annulation (D81)', async () => {
    const { bookingId, gestion } = await reserverAvecRappels(true)
    const resultat = await cancelBookingByToken(site, { token: gestion, now: MAINTENANT })
    assert.equal(resultat, 'cancelled')
    const { rows } = await envoi.query('SELECT sequence, contact_kms FROM bookings WHERE id = $1', [
      bookingId,
    ])
    assert.ok(rows[0].contact_kms, 'gardées jusqu’à l’e-mail d’annulation')
    const { rows: messages } = await admin.query(
      `SELECT booking_sequence FROM outbox WHERE booking_id = $1 AND template = 'booking_cancelled_email'`,
      [bookingId],
    )
    assert.deepEqual(messages, [{ booking_sequence: rows[0].sequence }])
  })

  it('sans coordonnées chiffrées : l’appel est réservé, aucun rappel', async () => {
    const acces = (await createBookingLink(coffre, CAT, MAINTENANT)).token
    const resultat = await bookSlot(site, {
      token: acces,
      manageToken: deriveManageToken(acces, SECRET),
      start: MARDI_1030,
      sealed: await sealBooking(
        {
          nom: 'Nom Factice',
          telephone: '+32 470 00 00 00',
          langue: 'fr',
          sms: false,
          origine: null,
        },
        clePublique,
      ),
      privacyVersion: PRIVACY,
      now: MAINTENANT,
      reminders: planReminders({ startsAt: MARDI_1030, now: MAINTENANT, sms: false }),
    })
    assert.equal(resultat.status, 'booked')
    // Aucun message à la personne ; l'e-mail à Cat part quand même (options de la 3.13) ; sans
    // SMS configuré (`catSms` absent), aucun SMS à Cat n'entre dans la boîte d'envoi.
    const { rows } = await admin.query('SELECT template FROM outbox ORDER BY template')
    assert.deepEqual(
      rows.map((r) => r.template),
      ['cat_call_email'],
    )
  })

  it('droits : seul le rôle envoi lit les coordonnées chiffrées', async () => {
    await reserverAvecRappels(false)
    await assert.rejects(site.query('SELECT contact_kms FROM bookings'), REFUS)
    await assert.rejects(coffre.query('SELECT contact_kms FROM bookings'), REFUS)
    await assert.rejects(coffre.query('SELECT * FROM bookings'), REFUS)
    await coffre.query('SELECT id, status, sequence, sealed FROM bookings')
    await envoi.query('SELECT id, status, starts_at, sequence, contact_kms FROM bookings')
    await assert.rejects(site.query('SELECT email_kms FROM booking_tokens'), REFUS)
    await assert.rejects(coffre.query('SELECT email_kms FROM booking_tokens'), REFUS)
    await assert.rejects(site.query('UPDATE bookings SET contact_kms = NULL'), REFUS)
  })

  it('l’adresse d’un lien : écrite par le site, relue par envoi seulement, effacée à la réservation', async () => {
    const lien = generateToken()
    const id = randomUUID()
    const emailKms = await sealLinkEmail(cle, id, CONTACT.email)
    await site.query(
      `INSERT INTO booking_tokens (id, token_hash, email_hmac, expires_at, email_kms)
       VALUES ($1, $2, $3, now() + interval '48 hours', $4)`,
      [id, lien.hash, Buffer.alloc(32, 1), emailKms],
    )
    await assert.rejects(site.query('SELECT * FROM link_email_kms($1)', [lien.hash]), REFUS)
    await assert.rejects(coffre.query('SELECT * FROM link_email_kms($1)', [lien.hash]), REFUS)
    const { rows } = await envoi.query('SELECT id, email_kms FROM link_email_kms($1)', [lien.hash])
    assert.equal(rows[0].id, id)
    assert.equal(await openLinkEmail(cle, id, rows[0].email_kms), CONTACT.email)
    // Un lien inconnu : rien.
    const { rows: vide } = await envoi.query('SELECT * FROM link_email_kms($1)', [
      generateToken().hash,
    ])
    assert.equal(vide.length, 0)
  })

  it('la demande de lien (3.9) garde l’adresse chiffrée, liée au lien', async () => {
    const tokenId = randomUUID()
    const emailKms = await sealLinkEmail(cle, tokenId, CONTACT.email)
    const lien = await requestAccessLink(site, {
      emailHmac: Buffer.alloc(32, 7),
      outboxId: randomUUID(),
      now: new Date(),
      tokenId,
      emailKms,
    })
    const { rows } = await envoi.query('SELECT id, email_kms FROM link_email_kms($1)', [
      hashToken(lien.token),
    ])
    assert.equal(rows[0].id, tokenId)
    assert.equal(await openLinkEmail(cle, tokenId, rows[0].email_kms), CONTACT.email)
    // Sans clé serveur : le lien existe, sans adresse gardée.
    const sansCle = await requestAccessLink(site, {
      emailHmac: Buffer.alloc(32, 8),
      outboxId: randomUUID(),
      now: new Date(),
    })
    const { rows: vide } = await envoi.query('SELECT * FROM link_email_kms($1)', [
      hashToken(sansCle.token),
    ])
    assert.equal(vide.length, 0)
  })

  it('la boîte d’envoi refuse un message d’appel sans appel, et un appel sur un autre gabarit', async () => {
    await assert.rejects(
      admin.query(
        "INSERT INTO outbox (id, template, booking_sequence) VALUES ($1, 'booking_reminder_email', 0)",
        [randomUUID()],
      ),
      CONTROLE,
    )
    await assert.rejects(
      admin.query(
        "INSERT INTO outbox (id, template, request_id, booking_id, booking_sequence) VALUES ($1, 'request_notification', $2, $3, 0)",
        [randomUUID(), randomUUID(), randomUUID()],
      ),
      CONTROLE,
    )
    // Le site public n'écrit pas l'heure d'un message en direct ; la fonction refuse un appel
    // inconnu, une séquence dépassée ou une heure après le début de l'appel.
    await assert.rejects(
      site.query(
        "INSERT INTO outbox (id, template, booking_id, booking_sequence, next_attempt_at) VALUES ($1, 'booking_sms_reminder', $2, 0, now())",
        [randomUUID(), randomUUID()],
      ),
      REFUS,
    )
    const { bookingId } = await reserverAvecRappels(false)
    const programmer = (sequence: number, appelId = bookingId) =>
      site.query('SELECT enqueue_booking_message($1, $2, $3, $4) AS ok', [
        randomUUID(),
        'booking_reminder_email',
        appelId,
        sequence,
      ])
    await assert.rejects(programmer(0, randomUUID()), CONTROLE)
    await assert.rejects(programmer(1), CONTROLE)
    // L'heure n'est plus un paramètre : l'ancienne signature n'existe pas.
    await assert.rejects(
      site.query('SELECT enqueue_booking_message($1, $2, $3, $4, $5)', [
        randomUUID(),
        'booking_reminder_email',
        bookingId,
        0,
        new Date(),
      ]),
      { code: '42883' },
    )
    // Un même message (appel, séquence, gabarit) ne se programme qu'une fois.
    const { rows: deja } = await programmer(0)
    assert.equal(deja[0].ok, false)
    const { rows: compte } = await admin.query(
      "SELECT count(*)::int AS n FROM outbox WHERE booking_id = $1 AND template = 'booking_reminder_email'",
      [bookingId],
    )
    assert.equal(compte[0].n, 1)
    await assert.rejects(site.query('SELECT * FROM outbox'), REFUS)
  })

  it('un déplacement programme les rappels du nouveau créneau, à la nouvelle séquence', async () => {
    const { bookingId, gestion } = await reserverAvecRappels(true)
    const MARDI_1600 = zonedTimeToUtc(MARDI, '16:00', FUSEAU)
    const resultat = await moveBookingByToken(site, {
      token: gestion,
      start: MARDI_1600,
      now: MAINTENANT,
    })
    assert.equal(resultat.status, 'moved')
    const { rows } = await admin.query(
      `SELECT template, booking_sequence, next_attempt_at FROM outbox
        WHERE booking_id = $1 AND booking_sequence = 1 AND template NOT LIKE 'cat_%'
        ORDER BY next_attempt_at`,
      [bookingId],
    )
    assert.deepEqual(
      rows.map((r) => r.template),
      ['booking_moved_email', 'booking_reminder_email', 'booking_sms_reminder'],
    )
    // Cat : son invitation mise à jour (options de la 3.13).
    const { rows: cat } = await admin.query(
      "SELECT template FROM outbox WHERE booking_id = $1 AND booking_sequence = 1 AND template LIKE 'cat_%'",
      [bookingId],
    )
    assert.deepEqual(cat, [{ template: 'cat_call_email' }])
    assert.equal(
      rows[2].next_attempt_at.toISOString(),
      new Date(MARDI_1600.getTime() - 2 * 60 * MINUTE).toISOString(),
    )
  })

  it('la passe de conservation efface les coordonnées échues', async () => {
    const maintenant = new Date()
    const id = randomUUID()
    const fin = new Date(maintenant.getTime() - 25 * 60 * MINUTE)
    await insererHorsGardes(
      admin,
      `INSERT INTO bookings (id, starts_at, ends_at, slot, privacy_version, retention_until, sealed, status, contact_kms)
       VALUES ($1, $2, $3, tstzrange($2, $3), 'v', $3::timestamptz + interval '1 year', $4, 'done', 'Y2lwaGVy')`,
      [id, new Date(fin.getTime() - 30 * MINUTE), fin, Buffer.alloc(2096, 2)],
    )
    await runRetention(coffre, maintenant)
    const { rows } = await envoi.query('SELECT contact_kms FROM bookings WHERE id = $1', [id])
    assert.equal(rows[0].contact_kms, null)
  })

  it('droits (3.12 C) : pas d’annulation forgée, pas de déplacement à la séquence 0, effacement réservé à envoi', async () => {
    const { bookingId } = await reserverAvecRappels(true)
    const programmer = (pool: pg.Pool, template: string) =>
      pool.query('SELECT enqueue_booking_message($1, $2, $3, 0) AS ok', [
        randomUUID(),
        template,
        bookingId,
      ])
    // Un e-mail d'annulation pour un appel confirmé : refusé, par le site public comme par le coffre.
    await assert.rejects(programmer(site, 'booking_cancelled_email'), CONTROLE)
    await assert.rejects(programmer(coffre, 'booking_cancelled_email'), CONTROLE)
    // Un e-mail de déplacement à la séquence 0 (aucun déplacement) : rien.
    const { rows: deplacement } = await programmer(site, 'booking_moved_email')
    assert.equal(deplacement[0].ok, false)
    // L'effacement après annulation : au seul rôle envoi, et jamais pour un appel confirmé.
    const { rows: droits } = await admin.query(
      `SELECT r AS role, has_function_privilege(r, 'erase_cancelled_contact(uuid)', 'execute') AS peut
         FROM unnest(ARRAY['site_public', 'coffre', 'envoi']) AS r ORDER BY r`,
    )
    assert.deepEqual(droits, [
      { role: 'coffre', peut: false },
      { role: 'envoi', peut: true },
      { role: 'site_public', peut: false },
    ])
    const { rows: efface } = await envoi.query('SELECT erase_cancelled_contact($1) AS ok', [
      bookingId,
    ])
    assert.equal(efface[0].ok, false)
    const { rows: reste } = await envoi.query('SELECT contact_kms FROM bookings WHERE id = $1', [
      bookingId,
    ])
    assert.ok(reste[0].contact_kms)
  })

  it('messages à Cat (3.13) : sans coordonnées de la personne ; SMS à la réservation seulement', async () => {
    const { bookingId, gestion } = await reserverAvecRappels(false)
    const programmer = (template: string, sequence: number) =>
      site.query('SELECT enqueue_booking_message($1, $2, $3, $4) AS ok', [
        randomUUID(),
        template,
        bookingId,
        sequence,
      ])
    // Déjà programmés à la réservation : la base ne les accepte pas deux fois.
    assert.equal((await programmer('cat_call_email', 0)).rows[0].ok, false)
    assert.equal((await programmer('cat_call_sms', 0)).rows[0].ok, false)
    const MARDI_1600 = zonedTimeToUtc(MARDI, '16:00', FUSEAU)
    await moveBookingByToken(site, { token: gestion, start: MARDI_1600, now: MAINTENANT })
    // Après un déplacement : l'e-mail à Cat est programmé, pas de SMS.
    assert.equal((await programmer('cat_call_sms', 1)).rows[0].ok, false)
  })

  it('messages à Cat (3.13) : la base refuse un appel clos, un « nouvel appel » ancien, un doublon', async () => {
    const { bookingId } = await reserverAvecRappels(false)
    const programmer = (template: string, sequence: number) =>
      site.query('SELECT enqueue_booking_message($1, $2, $3, $4) AS ok', [
        randomUUID(),
        template,
        bookingId,
        sequence,
      ])
    await admin.query('DELETE FROM outbox')
    // Réservé il y a plus de dix minutes : plus de « nouvel appel » ni de SMS.
    await insererHorsGardes(
      admin,
      "UPDATE bookings SET created_at = now() - interval '11 minutes' WHERE id = $1",
      [bookingId],
    )
    assert.equal((await programmer('cat_call_email', 0)).rows[0].ok, false)
    assert.equal((await programmer('cat_call_sms', 0)).rows[0].ok, false)
    // Appel clos (fait, pas de réponse) : refusé.
    for (const statut of ['done', 'no_answer']) {
      await insererHorsGardes(admin, 'UPDATE bookings SET status = $2 WHERE id = $1', [
        bookingId,
        statut,
      ])
      await assert.rejects(programmer('cat_call_email', 0), { code: '23514' }, statut)
    }
    // Annulé : une seule fois par séquence.
    await insererHorsGardes(
      admin,
      "UPDATE bookings SET status = 'cancelled_by_guest', sequence = 1 WHERE id = $1",
      [bookingId],
    )
    assert.equal((await programmer('cat_call_email', 1)).rows[0].ok, true)
    assert.equal((await programmer('cat_call_email', 1)).rows[0].ok, false)
    await assert.rejects(programmer('cat_call_sms', 1), { code: '23514' })
  })

  it('la conservation efface les coordonnées sans les lire (D78 pour un appel annulé)', async () => {
    const maintenant = new Date()
    const poser = async (fin: Date, statut: string) => {
      const id = randomUUID()
      const debut = new Date(fin.getTime() - 30 * MINUTE)
      await insererHorsGardes(
        admin,
        `INSERT INTO bookings (id, starts_at, ends_at, slot, privacy_version, retention_until, sealed, status, contact_kms)
         VALUES ($1, $2, $3, tstzrange($2, $3), 'v', $3::timestamptz + interval '1 year', $4, $5, 'Y2lwaGVy')`,
        [id, debut, fin, statut.startsWith('cancelled') ? null : Buffer.alloc(2096, 2), statut],
      )
      return id
    }
    const annuleFini = await poser(
      new Date(maintenant.getTime() - 5 * MINUTE),
      'cancelled_by_guest',
    )
    const tenuHier = await poser(new Date(maintenant.getTime() - 25 * 60 * MINUTE), 'done')
    const tenuRecent = await poser(new Date(maintenant.getTime() - 2 * 60 * MINUTE), 'done')
    const avenir = await poser(new Date(maintenant.getTime() + 2 * 60 * MINUTE), 'confirmed')

    const { rows } = await coffre.query('SELECT * FROM erase_expired_contacts($1)', [maintenant])
    assert.equal(rows[0].contacts, 2)
    const { rows: restes } = await envoi.query(
      'SELECT id, contact_kms IS NOT NULL AS garde FROM bookings',
    )
    const garde = Object.fromEntries(restes.map((r) => [r.id, r.garde]))
    assert.deepEqual(
      [garde[annuleFini], garde[tenuHier], garde[tenuRecent], garde[avenir]],
      [false, false, true, true],
    )
    await assert.rejects(site.query('SELECT * FROM erase_expired_contacts(now())'), REFUS)
  })
})
