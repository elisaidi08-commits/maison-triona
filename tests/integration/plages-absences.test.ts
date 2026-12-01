import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { after, before, beforeEach, describe, it } from 'node:test'
import { fileURLToPath } from 'node:url'

import pg from 'pg'

import { loadSlotConfig } from '../../src/lib/booking/repository.ts'
import { computeSlots } from '../../src/lib/booking/slots.ts'
import { generateToken } from '../../src/lib/booking/tokens.ts'
import {
  addDays,
  isoWeekday,
  minutesToTime,
  zonedParts,
  zonedTimeToUtc,
} from '../../src/lib/booking/zoned-time.ts'
import { migrate } from '../../src/lib/db/migrate.ts'
import {
  applyRoles,
  coffrePool,
  insererHorsGardes,
  resetDatabase,
  TEST_DATABASE_URL,
  testPool,
} from './helpers.ts'

// Semaine type et absences revérifiées par la base (risque résiduel n° 13, docs/privacy.md §8 ;
// db/migrations/0017_plages_et_absences.sql), contre PostgreSQL 17 avec les vrais rôles. Une
// réservation (propriétaire, ou site public par `book_slot_as_guest` avec un vrai lien) et un
// déplacement (coffre, ou site public par le lien de gestion) sont refusés la nuit, un samedi, hors
// du pas des créneaux, à cheval sur la fin d'une plage, un jour de congé, un jour férié actif, une
// journée bloquée ; acceptés dans une plage, un jour férié décoché. Une semaine type modifiée après
// coup ne touche pas les appels posés. Enfin, la base accepte exactement les créneaux que calcule
// l'application (`computeSlots`). Données factices uniquement.

const MIGRATIONS = fileURLToPath(new URL('../../db/migrations', import.meta.url))
const FUSEAU = 'Europe/Brussels'
const MINUTE = 60_000
const PRIVACY = '2026-11-18'
const CONTROLE = { code: '23514' }
const SEMAINE_TYPE = { code: '23514', message: /semaine type/ }
const ABSENCE = { code: '23514', message: /absence/ }

// Un lundi au moins 7 jours après aujourd'hui (heure réelle : la base compare à son `now()`), et la
// semaine qui suit, samedi compris : tout tient dans l'horizon de 21 jours.
const AUJOURDHUI = zonedParts(new Date(), FUSEAU).date
const LUNDI = addDays(AUJOURDHUI, 7 + ((8 - isoWeekday(AUJOURDHUI)) % 7))
const MARDI = addDays(LUNDI, 1)
const MERCREDI = addDays(LUNDI, 2)
const JEUDI = addDays(LUNDI, 3)
const VENDREDI = addDays(LUNDI, 4)
const SAMEDI = addDays(LUNDI, 5)
const heure = (date: string, h: string) => zonedTimeToUtc(date, h, FUSEAU)
const apres = (date: Date, minutes: number) => new Date(date.getTime() + minutes * MINUTE)

const admin = testPool()
const coffre = coffrePool()
const site = new pg.Pool({
  connectionString: TEST_DATABASE_URL,
  options: '-c role=site_public',
  max: 2,
})

// Appel posé à travers les gardes de la base (rôle propriétaire : elles valent sous tout rôle).
async function poser(debut: Date): Promise<string> {
  const id = randomUUID()
  await admin.query(
    `INSERT INTO bookings (id, starts_at, ends_at, slot, privacy_version, retention_until, sealed)
     VALUES ($1, $2, $3, tstzrange($2, $4), $5, $2, $6)`,
    [id, debut, apres(debut, 30), apres(debut, 45), PRIVACY, Buffer.alloc(2096, 1)],
  )
  return id
}

// Réservation par le site public, avec un vrai lien d'accès vivant (le cas du risque n° 13).
async function reserverParLeSite(debut: Date) {
  const acces = generateToken()
  await admin.query(
    `INSERT INTO booking_tokens (id, token_hash, purpose, created_at, expires_at)
     VALUES ($1, $2, 'access', now(), now() + interval '1 hour')`,
    [randomUUID(), acces.hash],
  )
  return site.query('SELECT book_slot_as_guest($1::uuid, $2, $3, $4, $5, $6, $7, $8, NULL) AS id', [
    randomUUID(),
    acces.hash,
    debut,
    apres(debut, 30),
    apres(debut, 45),
    PRIVACY,
    Buffer.alloc(2096, 2),
    generateToken().hash,
  ])
}

const deplacer = (pool: pg.Pool, id: string, debut: Date) =>
  pool.query(
    `UPDATE bookings SET starts_at = $2, ends_at = $3, slot = tstzrange($2, $4) WHERE id = $1`,
    [id, debut, apres(debut, 30), apres(debut, 45)],
  )

async function appel(id: string) {
  const { rows } = await admin.query<{ starts_at: Date; sequence: number; status: string }>(
    'SELECT starts_at, sequence, status FROM bookings WHERE id = $1',
    [id],
  )
  return rows[0]!
}

async function absence(kind: 'leave' | 'blocked', debut: string, fin = debut): Promise<void> {
  await admin.query(
    'INSERT INTO availability_exceptions (kind, start_date, end_date) VALUES ($1, $2, $3)',
    [kind, debut, fin],
  )
}

async function ferie(jour: string, active = true): Promise<void> {
  await admin.query(
    `INSERT INTO availability_exceptions (kind, start_date, end_date, label, active)
     VALUES ('holiday', $1, $1, 'Armistice', $2)`,
    [jour, active],
  )
}

// Une plage de plus, le jeudi de 14 h à 15 h : avec 30 minutes et 15 de pause (pas de 45 minutes),
// seul 14 h tient ; 14 h 45 commence dans la plage mais finirait à 15 h 15.
const plageCourte = () =>
  admin.query(
    "INSERT INTO availability_rules (weekday, start_time, end_time) VALUES (4, '14:00', '15:00')",
  )

describe('semaine type et absences revérifiées par la base (risque n° 13)', () => {
  before(async () => {
    await resetDatabase(admin)
    await migrate(admin, MIGRATIONS)
    await applyRoles(admin)
  })
  beforeEach(async () => {
    await admin.query('DELETE FROM bookings')
    await admin.query('DELETE FROM booking_tokens')
    await admin.query(
      `UPDATE booking_settings SET duration_minutes = 30, buffer_minutes = 15,
         min_notice_minutes = 1440, horizon_days = 21, daily_cap = 4`,
    )
    // Semaine type par défaut (0007), aucune absence : chaque test pose les siennes.
    await admin.query('DELETE FROM availability_rules')
    await admin.query(
      `INSERT INTO availability_rules (weekday, start_time, end_time)
       SELECT jour, debut, fin FROM generate_series(1, 5) AS jour,
         (VALUES (time '10:30', time '12:30'), (time '16:00', time '18:00')) AS plage (debut, fin)`,
    )
    await admin.query('DELETE FROM availability_exceptions')
  })
  after(async () => {
    await site.end()
    await coffre.end()
    await admin.end()
  })

  it('réservation hors de la semaine type : refusée sous tout rôle, par le site public aussi', async () => {
    await plageCourte()
    for (const [cas, debut] of [
      ['3 h du matin', heure(MARDI, '03:00')],
      ['un samedi', heure(SAMEDI, '10:30')],
      ['hors du pas des créneaux', heure(MARDI, '10:45')],
      ['à la fin de la plage', heure(MARDI, '12:30')],
      ['à cheval sur la fin d’une plage', heure(JEUDI, '14:45')],
      ['entre deux plages', heure(MARDI, '14:00')],
    ] as const) {
      await assert.rejects(poser(debut), SEMAINE_TYPE, cas)
      await assert.rejects(reserverParLeSite(debut), SEMAINE_TYPE, `${cas} (site public)`)
    }
    const { rows } = await admin.query('SELECT count(*)::int AS n FROM bookings')
    assert.equal(rows[0].n, 0)
    // Dans une plage, sur le pas : premier créneau, dernier qui tient (12 h + 30 min = 12 h 30),
    // plage de l'après-midi, plage courte ajoutée par Cat.
    await poser(heure(MARDI, '10:30'))
    await poser(heure(MARDI, '12:00'))
    await poser(heure(MARDI, '16:45'))
    const { rows: parLeSite } = await reserverParLeSite(heure(JEUDI, '14:00'))
    assert.ok(parLeSite[0].id)
  })

  it('absences : congé, jour férié actif, journée bloquée refusent ; un jour férié décoché non', async () => {
    await ferie(LUNDI)
    await absence('leave', MERCREDI, JEUDI)
    await absence('blocked', VENDREDI)
    for (const [cas, debut] of [
      ['jour férié actif', heure(LUNDI, '10:30')],
      ['premier jour de congé', heure(MERCREDI, '16:00')],
      ['dernier jour de congé (inclus)', heure(JEUDI, '10:30')],
      ['journée bloquée', heure(VENDREDI, '17:30')],
    ] as const) {
      await assert.rejects(poser(debut), ABSENCE, cas)
      await assert.rejects(reserverParLeSite(debut), ABSENCE, `${cas} (site public)`)
    }
    // Le mardi reste ouvert.
    await poser(heure(MARDI, '10:30'))
    // Jour férié décoché par Cat (`active`, comme `toSlotConfig`) : il ne bloque plus.
    await admin.query("UPDATE availability_exceptions SET active = false WHERE kind = 'holiday'")
    await poser(heure(LUNDI, '10:30'))
    const { rows } = await reserverParLeSite(heure(LUNDI, '16:00'))
    assert.ok(rows[0].id)
  })

  it('déplacement : mêmes refus sous le rôle coffre et par le lien de gestion', async () => {
    await plageCourte()
    const id = await poser(heure(MARDI, '10:30'))
    const gestion = generateToken()
    await admin.query(
      `INSERT INTO booking_tokens (id, token_hash, purpose, booking_id, expires_at)
       SELECT $1, $2, 'manage', id, ends_at FROM bookings WHERE id = $3`,
      [randomUUID(), gestion.hash, id],
    )
    await ferie(LUNDI)
    await absence('leave', MERCREDI)
    await absence('blocked', VENDREDI)
    for (const [cas, debut, attendu] of [
      ['3 h du matin', heure(MARDI, '03:00'), SEMAINE_TYPE],
      ['un samedi', heure(SAMEDI, '10:30'), SEMAINE_TYPE],
      ['hors du pas des créneaux', heure(MARDI, '16:10'), SEMAINE_TYPE],
      ['à cheval sur la fin d’une plage', heure(JEUDI, '14:45'), SEMAINE_TYPE],
      ['jour de congé', heure(MERCREDI, '10:30'), ABSENCE],
      ['jour férié actif', heure(LUNDI, '16:00'), ABSENCE],
      ['journée bloquée', heure(VENDREDI, '10:30'), ABSENCE],
    ] as const) {
      await assert.rejects(deplacer(coffre, id, debut), attendu, cas)
      await assert.rejects(
        site.query('SELECT move_booking_as_guest($1, $2, $3, $4)', [
          gestion.hash,
          debut,
          apres(debut, 30),
          apres(debut, 45),
        ]),
        attendu,
        `${cas} (lien de gestion)`,
      )
    }
    const avant = await appel(id)
    assert.equal(avant.starts_at.toISOString(), heure(MARDI, '10:30').toISOString())
    assert.equal(avant.sequence, 0)
    // Dans les plages : le même jour, puis la plage courte du jeudi, puis par le lien de gestion.
    await deplacer(coffre, id, heure(MARDI, '16:00'))
    await deplacer(coffre, id, heure(JEUDI, '14:00'))
    const { rows } = await site.query('SELECT move_booking_as_guest($1, $2, $3, $4) AS fait', [
      gestion.hash,
      heure(JEUDI, '17:30'),
      apres(heure(JEUDI, '17:30'), 30),
      apres(heure(JEUDI, '17:30'), 45),
    ])
    assert.equal(rows[0].fait, true)
    const fin = await appel(id)
    assert.equal(fin.starts_at.toISOString(), heure(JEUDI, '17:30').toISOString())
    assert.equal(fin.sequence, 3)
  })

  it('une semaine type ou une absence changée après coup ne touche pas les appels posés', async () => {
    const matin = await poser(heure(MARDI, '10:30'))
    const soir = await poser(heure(MARDI, '16:00'))
    // Un appel passé, posé hors gardes à 3 h du matin (cas de test), se qualifie.
    const passe = randomUUID()
    const nuit = heure(addDays(AUJOURDHUI, -1), '03:00')
    await insererHorsGardes(
      admin,
      `INSERT INTO bookings (id, starts_at, ends_at, slot, privacy_version, retention_until, sealed)
       VALUES ($1, $2, $3, tstzrange($2, $4), $5, $2::timestamptz + interval '1 year', $6)`,
      [passe, nuit, apres(nuit, 30), apres(nuit, 45), PRIVACY, Buffer.alloc(2096, 3)],
    )
    // Cat retire les plages du mardi et bloque le mardi, depuis le coffre.
    await coffre.query('DELETE FROM availability_rules WHERE weekday = 2')
    await coffre.query(
      "INSERT INTO availability_exceptions (kind, start_date, end_date) VALUES ('blocked', $1, $1)",
      [MARDI],
    )
    // Rien n'est revérifié tant que le créneau ne change pas : mise à jour sans changement,
    // rattachement, qualification, annulation, effacement du contenu.
    await coffre.query(
      'UPDATE bookings SET starts_at = starts_at, ends_at = ends_at, slot = slot WHERE id = $1',
      [matin],
    )
    await coffre.query('UPDATE bookings SET request_id = NULL WHERE id = $1', [matin])
    await coffre.query("UPDATE bookings SET status = 'done' WHERE id = $1", [passe])
    await coffre.query("UPDATE bookings SET status = 'cancelled_by_house' WHERE id = $1", [matin])
    await coffre.query('UPDATE bookings SET sealed = NULL WHERE id = $1', [matin])
    assert.equal((await appel(soir)).status, 'confirmed')
    assert.equal((await appel(passe)).status, 'done')
    // Un déplacement, lui, suit les plages du moment : plus de mardi.
    await assert.rejects(deplacer(coffre, soir, heure(MARDI, '17:30')), CONTROLE)
    await deplacer(coffre, soir, heure(MERCREDI, '10:30'))
  })

  it('la base accepte exactement les créneaux que calcule l’application', async () => {
    // Une configuration variée : plage courte, congé, journée bloquée, jour férié actif et décoché,
    // pause de 10 minutes (pas de 40 minutes : 10 h 30, 11 h 10, 11 h 50…).
    await plageCourte()
    await admin.query('UPDATE booking_settings SET buffer_minutes = 10')
    await ferie(LUNDI)
    await ferie(VENDREDI, false)
    await absence('leave', MERCREDI, JEUDI)
    await absence('blocked', addDays(LUNDI, 7))
    const maintenant = new Date()
    const config = await loadSlotConfig(admin)
    const ouverts = new Set(
      computeSlots({ ...config, bookings: [], busy: [], now: maintenant }).map((slot) =>
        slot.start.getTime(),
      ),
    )
    assert.ok(ouverts.size > 20)
    // Toutes les cinq minutes de l'horizon de l'application, et ses créneaux.
    const essais = new Set(ouverts)
    for (let jour = 0; jour < config.settings.horizonDays; jour++) {
      const date = addDays(AUJOURDHUI, jour)
      for (let minute = 0; minute < 24 * 60; minute += 5) {
        essais.add(zonedTimeToUtc(date, minutesToTime(minute), FUSEAU).getTime())
      }
    }
    // Le délai minimal est compté par l'application (son heure) et par la base (la sienne) : les
    // essais à dix minutes de cette borne sont écartés.
    const borne = maintenant.getTime() + config.settings.minNoticeMinutes * MINUTE
    const client = await admin.connect()
    const ecarts: string[] = []
    try {
      await client.query('BEGIN')
      for (const instant of [...essais].sort((x, y) => x - y)) {
        if (Math.abs(instant - borne) < 10 * MINUTE) continue
        const debut = new Date(instant)
        await client.query('SAVEPOINT essai')
        let accepte = true
        try {
          await client.query(
            `INSERT INTO bookings
               (id, starts_at, ends_at, slot, privacy_version, retention_until, sealed)
             VALUES ($1, $2, $3, tstzrange($2, $4), $5, $2, $6)`,
            [randomUUID(), debut, apres(debut, 30), apres(debut, 40), PRIVACY, Buffer.alloc(2096)],
          )
        } catch (error) {
          if ((error as { code?: string }).code !== '23514') throw error
          accepte = false
        }
        await client.query('ROLLBACK TO SAVEPOINT essai')
        if (accepte !== ouverts.has(instant)) {
          ecarts.push(`${debut.toISOString()} : base ${accepte ? 'accepte' : 'refuse'}`)
        }
      }
    } finally {
      await client.query('ROLLBACK')
      client.release()
    }
    assert.deepEqual(ecarts, [])
  })
})
