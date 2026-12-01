import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import { sealBookingContact, type BookingContact } from '../../src/lib/booking/contact.ts'
import { migrate } from '../../src/lib/db/migrate.ts'
import type { EmailConfig } from '../../src/lib/email/config.ts'
import type { EmailTransport, OutgoingEmail } from '../../src/lib/email/tem.ts'
import { createMemoryKey } from '../../src/lib/kms/memory.ts'
import type { ServerKey } from '../../src/lib/kms/scaleway.ts'
import {
  runOutbox,
  sendItem,
  type OutboxDeps,
  type OutboxLogStatus,
} from '../../src/lib/outbox/process.ts'
import {
  addDays,
  isoWeekday,
  zonedParts,
  zonedTimeToUtc,
} from '../../src/lib/booking/zoned-time.ts'
import { claimOne, listAccepted } from '../../src/lib/outbox/repository.ts'
import type { OutgoingSms, SmsSendResult, SmsTransport } from '../../src/lib/sms/seven.ts'
import { applyRoles, envoiPool, insererHorsGardes, resetDatabase, testPool } from './helpers.ts'

// Envoi des messages d'un appel (story 3.12, tâche 8) : transports simulés (TEM, seven), clé serveur
// locale (double des tests), base réelle. Aucune donnée réelle.

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
const MINUTE = 60_000
const CONTACT: BookingContact = {
  email: 'personne-factice@exemple.test',
  phone: '+32470000000',
  locale: 'fr',
}
const LIEN_GESTION = 'b'.repeat(43)
const CONFIG: EmailConfig = {
  temSecretKey: 'cle-secrete-de-test',
  temProjectId: '6f1c1c3e-2b8a-4c55-9a0f-0d3f5b2e7a41',
  from: { email: 'maison@exemple.invalid', name: 'Maison Triona' },
  notifyTo: 'cat@exemple.invalid',
  alertTo: 'sady@exemple.invalid',
  siteUrl: 'https://maisontriona.test',
}

const admin = testPool()
const pool = envoiPool()
const cle = createMemoryKey()

interface Banc {
  deps: OutboxDeps
  mails: OutgoingEmail[]
  sms: OutgoingSms[]
  logs: [OutboxLogStatus, string][]
}

function banc(
  options: {
    smsResult?: SmsSendResult
    sansSms?: boolean
    cle?: ServerKey | null
    catSmsTo?: string | null
    recap?: boolean
    now?: () => Date
  } = {},
): Banc {
  const mails: OutgoingEmail[] = []
  const sms: OutgoingSms[] = []
  const logs: [OutboxLogStatus, string][] = []
  const transport: EmailTransport = {
    async send(message) {
      const n = mails.push(message)
      return { ok: true, providerId: `tem-${n}` }
    },
    async status() {
      return { ok: true, state: 'pending', flags: [] }
    },
  }
  const smsTransport: SmsTransport = {
    async send(message) {
      sms.push(message)
      return options.smsResult ?? { ok: true, providerId: '7771', parts: 1 }
    },
  }
  return {
    deps: {
      pool,
      transport,
      config: CONFIG,
      now: () => new Date(),
      newId: () => randomUUID(),
      log: (status, id) => logs.push([status, id]),
      serverKey: options.cle === undefined ? cle : options.cle,
      sms: options.sansSms ? null : { transport: smsTransport, sender: 'Triona' },
      catSmsTo: options.catSmsTo === undefined ? '+32499000000' : options.catSmsTo,
      recapEnabled: options.recap ?? false,
      ...(options.now ? { now: options.now } : {}),
    },
    mails,
    sms,
    logs,
  }
}

async function poserAppel(
  options: {
    statut?: string
    sequence?: number
    contact?: BookingContact | null
    dansMinutes?: number
    debut?: Date
  } = {},
): Promise<{ id: string; debut: Date }> {
  const id = randomUUID()
  const debut = options.debut ?? new Date(Date.now() + (options.dansMinutes ?? 24 * 60) * MINUTE)
  const fin = new Date(debut.getTime() + 30 * MINUTE)
  const contact = options.contact === undefined ? CONTACT : options.contact
  const contactKms = contact === null ? null : await sealBookingContact(cle, id, contact)
  const statut = options.statut ?? 'confirmed'
  await insererHorsGardes(
    admin,
    `INSERT INTO bookings (id, starts_at, ends_at, slot, privacy_version, retention_until, sealed,
       status, sequence, contact_kms)
     VALUES ($1, $2, $3, tstzrange($2, $3), 'v', $3::timestamptz + interval '1 year', $4, $5, $6, $7)`,
    [
      id,
      debut,
      fin,
      statut.startsWith('cancelled') ? null : Buffer.alloc(2096, 4),
      statut,
      options.sequence ?? 0,
      contactKms,
    ],
  )
  return { id, debut }
}

async function envoyer(banc: Banc, template: string, bookingId: string, sequence = 0) {
  const id = randomUUID()
  await admin.query(
    `INSERT INTO outbox (id, template, booking_id, booking_sequence, next_attempt_at)
     VALUES ($1, $2, $3, $4, now() - interval '1 minute')`,
    [id, template, bookingId, sequence],
  )
  const item = await claimOne(pool, id, new Date())
  assert.ok(item, 'message dû')
  const issue = await sendItem(banc.deps, item)
  const { rows } = await admin.query(
    'SELECT status, last_error, provider_id, next_attempt_at FROM outbox WHERE id = $1',
    [id],
  )
  return { id, issue, ligne: rows[0] }
}

async function alertes(): Promise<number> {
  const { rows } = await admin.query(
    "SELECT count(*)::int AS n FROM outbox WHERE template = 'technical_alert'",
  )
  return rows[0].n
}

describe('envoi des messages d’un appel (3.12)', () => {
  before(async () => {
    await resetDatabase(admin)
    await migrate(admin, MIGRATIONS)
    await applyRoles(admin)
  })
  beforeEach(async () => {
    await admin.query('DELETE FROM outbox')
    await admin.query('DELETE FROM bookings')
  })
  after(async () => {
    await pool.end()
    await admin.end()
  })

  it('l’e-mail de la veille part à l’adresse déchiffrée, dans la langue de la personne', async () => {
    const b = banc()
    const appel = await poserAppel({ contact: { ...CONTACT, locale: 'en' } })
    const { issue, ligne } = await envoyer(b, 'booking_reminder_email', appel.id)
    assert.equal(issue, 'accepted')
    assert.equal(ligne.status, 'accepted')
    assert.equal(b.mails.length, 1)
    assert.equal(b.mails[0]!.to, CONTACT.email)
    assert.match(b.mails[0]!.subject, /Your call tomorrow/)
  })

  it('le SMS de rappel part au numéro déchiffré, valable deux heures, sans lien', async () => {
    const b = banc()
    const appel = await poserAppel()
    const { id, issue, ligne } = await envoyer(b, 'booking_sms_reminder', appel.id)
    assert.equal(issue, 'accepted')
    assert.equal(ligne.provider_id, '7771')
    assert.equal(b.sms.length, 1)
    assert.equal(b.sms[0]!.to, CONTACT.phone)
    assert.equal(b.sms[0]!.from, 'Triona')
    assert.equal(b.sms[0]!.foreignId, id)
    assert.equal(b.sms[0]!.validForMinutes, 120)
    assert.match(b.sms[0]!.text, /^Maison Triona/)
    assert.doesNotMatch(b.sms[0]!.text, /https?:|www\./)
    // Un SMS n'entre pas dans le suivi de livraison des e-mails (TEM).
    assert.equal((await listAccepted(pool, 10)).length, 0)
  })

  it('appel annulé, séquence dépassée, coordonnées effacées : abandon sans alerte, rien ne part', async () => {
    const b = banc()
    const annule = await poserAppel({ statut: 'cancelled_by_guest' })
    const deplace = await poserAppel({ sequence: 1, dansMinutes: 25 * 60 })
    const efface = await poserAppel({ contact: null, dansMinutes: 26 * 60 })
    for (const [appel, sequence, code] of [
      [annule.id, 0, 'cancelled'],
      [deplace.id, 0, 'stale'],
      [efface.id, 0, 'no_contact'],
    ] as const) {
      const { issue, ligne } = await envoyer(b, 'booking_sms_reminder', appel, sequence)
      assert.equal(issue, 'failed', code)
      assert.equal(ligne.last_error, code)
    }
    assert.equal(b.sms.length + b.mails.length, 0)
    assert.equal(await alertes(), 0)
    assert.ok(b.logs.every(([statut]) => statut === 'abandoned'))
  })

  it('appel déjà commencé : le rappel est abandonné sans alerte', async () => {
    const b = banc()
    const appel = await poserAppel({ dansMinutes: -5 })
    const { ligne } = await envoyer(b, 'booking_reminder_email', appel.id)
    assert.equal(ligne.last_error, 'past')
    assert.equal(b.mails.length, 0)
    assert.equal(await alertes(), 0)
  })

  it('confirmation : invitation REQUEST jointe et lien de gestion (3.12 C)', async () => {
    const b = banc()
    const appel = await poserAppel({ contact: { ...CONTACT, manageToken: LIEN_GESTION } })
    const { issue } = await envoyer(b, 'booking_confirmation_email', appel.id)
    assert.equal(issue, 'accepted')
    const mail = b.mails[0]!
    assert.ok(
      mail.text.includes(`https://maisontriona.test/fr/contact/appel/gerer/${LIEN_GESTION}`),
    )
    assert.equal(mail.attachments?.length, 1)
    // Lignes dépliées (RFC 5545 §3.1 : une ligne longue continue après « CRLF espace »).
    const ics = Buffer.from(mail.attachments![0]!.content, 'base64')
      .toString('utf8')
      .replace(/\r\n /g, '')
    assert.match(ics, /METHOD:REQUEST/)
    assert.match(ics, new RegExp(`ATTENDEE[^\r]*:mailto:${CONTACT.email}`))
  })

  it('confirmation sans lien de gestion (appel réservé avant la 3.12 C) : abandonnée', async () => {
    const b = banc()
    const appel = await poserAppel()
    const { ligne } = await envoyer(b, 'booking_confirmation_email', appel.id)
    assert.equal(ligne.last_error, 'no_link')
    assert.equal(await alertes(), 0)
  })

  it('annulation : invitation CANCEL, puis coordonnées effacées (D81) ; par la maison, un lien pour un nouvel appel', async () => {
    const b = banc()
    const parPersonne = await poserAppel({
      statut: 'cancelled_by_guest',
      contact: { ...CONTACT, manageToken: LIEN_GESTION },
    })
    const { issue } = await envoyer(b, 'booking_cancelled_email', parPersonne.id)
    assert.equal(issue, 'accepted')
    const ics = Buffer.from(b.mails[0]!.attachments![0]!.content, 'base64').toString('utf8')
    assert.match(ics, /METHOD:CANCEL/)
    const { rows } = await pool.query('SELECT contact_kms FROM bookings WHERE id = $1', [
      parPersonne.id,
    ])
    assert.equal(rows[0].contact_kms, null)
    const parMaison = await poserAppel({ statut: 'cancelled_by_house', dansMinutes: 25 * 60 })
    await envoyer(b, 'booking_cancelled_email', parMaison.id)
    assert.ok(b.mails[1]!.text.includes('https://maisontriona.test/fr/contact/appel'))
  })

  it('l’e-mail d’annulation ne part pas pour un appel confirmé, ni la confirmation pour un appel annulé', async () => {
    const b = banc()
    const confirme = await poserAppel({ contact: { ...CONTACT, manageToken: LIEN_GESTION } })
    const annule = await poserAppel({
      statut: 'cancelled_by_house',
      dansMinutes: 25 * 60,
      contact: { ...CONTACT, manageToken: LIEN_GESTION },
    })
    assert.equal(
      (await envoyer(b, 'booking_cancelled_email', confirme.id)).ligne.last_error,
      'cancelled',
    )
    assert.equal(
      (await envoyer(b, 'booking_confirmation_email', annule.id)).ligne.last_error,
      'cancelled',
    )
    assert.equal(b.mails.length, 0)
  })

  it('Cat (3.13) : nouvel appel, son invitation, le lien du coffre, aucune donnée de la personne', async () => {
    const b = banc()
    const appel = await poserAppel({ contact: { ...CONTACT, manageToken: 'b'.repeat(43) } })
    const { issue } = await envoyer(b, 'cat_call_email', appel.id)
    assert.equal(issue, 'accepted')
    const mail = b.mails[0]!
    assert.equal(mail.to, CONFIG.notifyTo)
    assert.match(mail.subject, /^Nouvel appel · Maison Triona$/)
    assert.ok(mail.text.includes(`https://maisontriona.test/coffre/appels/${appel.id}`))
    const ics = Buffer.from(mail.attachments![0]!.content, 'base64')
      .toString('utf8')
      .replace(/\r\n /g, '')
    assert.match(ics, /METHOD:REQUEST/)
    assert.match(ics, new RegExp(`UID:${appel.id}-host@`))
    assert.doesNotMatch(`${mail.text} ${ics}`, new RegExp(CONTACT.email.replace('.', '\\.')))
  })

  it('Cat (3.13) : appel annulé, invitation retirée ; SMS au numéro de Cat, ou rien sans numéro', async () => {
    const b = banc()
    const annule = await poserAppel({ statut: 'cancelled_by_house', contact: null })
    await envoyer(b, 'cat_call_email', annule.id)
    assert.match(b.mails[0]!.subject, /^Appel annulé/)
    const ics = Buffer.from(b.mails[0]!.attachments![0]!.content, 'base64').toString('utf8')
    assert.match(ics, /METHOD:CANCEL/)
    const confirme = await poserAppel({ contact: null, dansMinutes: 25 * 60 })
    const { issue } = await envoyer(b, 'cat_call_sms', confirme.id)
    assert.equal(issue, 'accepted')
    assert.equal(b.sms[0]!.to, '+32499000000')
    assert.match(b.sms[0]!.text, /^Maison Triona : nouvel appel/)
    // Un SMS n'entre pas dans le suivi de livraison des e-mails (TEM) : aucune fausse alerte.
    assert.ok(!(await listAccepted(pool, 50)).some((m) => m.template === 'cat_call_sms'))
    // Appel déplacé avant l'envoi : le SMS part quand même, à l'heure actuelle de l'appel.
    const deplace = await poserAppel({ contact: null, sequence: 1, dansMinutes: 27 * 60 })
    assert.equal((await envoyer(b, 'cat_call_sms', deplace.id, 0)).issue, 'accepted')
    const sansNumero = await poserAppel({ contact: null, dansMinutes: 26 * 60 })
    const sansCat = await envoyer(banc({ catSmsTo: null }), 'cat_call_sms', sansNumero.id)
    assert.equal(sansCat.ligne.last_error, 'sms_disabled')
    assert.equal(await alertes(), 0)
  })

  it('récapitulatif du matin (3.13) : un seul par jour, les heures des appels du jour', async () => {
    // Prochain mardi, 8 h 30 à Bruxelles ; deux appels ce jour-là (10 h 30 et 16 h).
    const aujourdhui = zonedParts(new Date(), 'Europe/Brussels').date
    const mardi = addDays(aujourdhui, 7 + ((9 - isoWeekday(aujourdhui)) % 7))
    const huitHeures = zonedTimeToUtc(mardi, '08:30', 'Europe/Brussels')
    for (const heure of ['16:00', '10:30', '08:00']) {
      await poserAppel({ contact: null, debut: zonedTimeToUtc(mardi, heure, 'Europe/Brussels') })
    }
    const b = banc({ recap: true, now: () => huitHeures })
    await runOutbox(b.deps)
    await runOutbox(b.deps)
    const recaps = b.mails.filter((m) => m.subject === 'Vos appels du jour · Maison Triona')
    assert.equal(recaps.length, 1)
    assert.match(recaps[0]!.text, /10\u00a0h\u00a030, 16\u00a0h/)
    assert.equal(recaps[0]!.to, CONFIG.notifyTo)
    // L'appel de 8 h, déjà commencé à 8 h 30, n'y figure pas.
    assert.doesNotMatch(recaps[0]!.text, /8\u00a0h /)
    // Désactivé : rien.
    await admin.query("DELETE FROM outbox WHERE template = 'cat_morning_recap'")
    const sans = banc({ recap: false, now: () => huitHeures })
    await runOutbox(sans.deps)
    assert.equal(sans.mails.filter((m) => m.subject.startsWith('Vos appels')).length, 0)
  })

  it('sans configuration SMS : le SMS est abandonné, l’e-mail du même appel part', async () => {
    const b = banc({ sansSms: true })
    const appel = await poserAppel()
    const sms = await envoyer(b, 'booking_sms_reminder', appel.id)
    assert.equal(sms.ligne.last_error, 'sms_disabled')
    const mail = await envoyer(b, 'booking_reminder_email', appel.id)
    assert.equal(mail.issue, 'accepted')
    assert.equal(await alertes(), 0)
  })

  it('numéro absent (SMS non choisi) : SMS abandonné sans alerte', async () => {
    const b = banc()
    const appel = await poserAppel({ contact: { ...CONTACT, phone: null } })
    const { ligne } = await envoyer(b, 'booking_sms_confirmation', appel.id)
    assert.equal(ligne.last_error, 'no_phone')
    assert.equal(await alertes(), 0)
  })

  it('Key Manager injoignable : reprise plus tard ; clé absente : échec avec alerte', async () => {
    const enPanne: ServerKey = {
      encrypt: async () => {
        throw new Error('kms_network')
      },
      decrypt: async () => {
        throw new Error('kms_network')
      },
    }
    const appel = await poserAppel()
    const reprise = await envoyer(banc({ cle: enPanne }), 'booking_reminder_email', appel.id)
    assert.equal(reprise.issue, 'retry')
    assert.equal(reprise.ligne.status, 'pending')
    assert.ok(reprise.ligne.next_attempt_at.getTime() > Date.now())
    // Un autre appel : un même message (appel, séquence, gabarit) n'existe qu'une fois (0015).
    const autre = await poserAppel({ dansMinutes: 25 * 60 })
    const sansCle = await envoyer(banc({ cle: null }), 'booking_reminder_email', autre.id)
    assert.equal(sansCle.ligne.last_error, 'kms_disabled')
    assert.equal(await alertes(), 1)
  })

  it('STOP signalé par seven : abandon sans alerte ; doublon bloqué par seven : déjà parti', async () => {
    const appel = await poserAppel()
    const stop = await envoyer(
      banc({ smsResult: { ok: false, retryable: false, code: 'unsubscribed' } }),
      'booking_sms_reminder',
      appel.id,
    )
    assert.equal(stop.ligne.last_error, 'unsubscribed')
    assert.equal(await alertes(), 0)
    const doublon = await envoyer(
      banc({ smsResult: { ok: false, retryable: false, code: 'duplicate' } }),
      'booking_sms_confirmation',
      appel.id,
    )
    assert.equal(doublon.issue, 'accepted')
    assert.equal(doublon.ligne.status, 'accepted')
  })
})
