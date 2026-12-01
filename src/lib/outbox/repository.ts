import type { Pool, PoolClient } from 'pg'

import { withTransaction } from '../db/transaction.ts'
import { guard, isUuid } from '../vault/repository.ts'

// Accès aux données de la boîte d'envoi (story 3.3, db/migrations/0006_boite_envoi.sql). Une ligne
// ne porte qu'un gabarit, des identifiants, des dates et des statuts : aucune adresse, aucun
// contenu de demande. Requêtes paramétrées uniquement ; les erreurs de PostgreSQL passent par
// `guard` (code et contrainte seulement) et les arguments refusés ne sont jamais cités.
// `enqueueNotification` sert au site public (rôle `site_public`, INSERT seul) ; le reste au rôle
// `envoi` (premier essai après la réponse, puis tâche planifiée toutes les 5 minutes), y compris
// `enqueueCapAlert` (alertes de plafond : notifications, migration 0009 ; demandes de lien, 0012).
// `booking_access` (story 3.9, migration 0011) : l'e-mail d'accès d'une demande de lien. La ligne ne
// porte ni l'adresse ni le jeton : ils ne vivent qu'en mémoire, le temps du premier essai
// (`sendAccessLinkNow`, process.ts). La tâche planifiée ne peut donc pas le reprendre : elle ne le
// réserve qu'au-delà de `ACCESS_LINK_FIRST_ATTEMPT_MINUTES` (le premier essai a eu tout son temps),
// pour le passer en échec (`no_contact`), avec une alerte.

export type OutboxTemplate =
  | 'request_notification'
  | 'technical_alert'
  | 'booking_access'
  | 'cat_morning_recap'
  | BookingMessageTemplate

/** Messages programmés d'un appel (story 3.12, D77) : ils ne portent que l'appel et sa séquence. */
export type BookingMessageTemplate =
  | 'booking_reminder_email'
  | 'booking_sms_confirmation'
  | 'booking_sms_reminder'
  | 'booking_confirmation_email'
  | 'booking_moved_email'
  | 'booking_cancelled_email'
  | 'cat_call_email'
  | 'cat_call_sms'

export const BOOKING_MESSAGE_TEMPLATES: readonly BookingMessageTemplate[] = [
  'booking_reminder_email',
  'booking_sms_confirmation',
  'booking_sms_reminder',
  'booking_confirmation_email',
  'booking_moved_email',
  'booking_cancelled_email',
  'cat_call_email',
  'cat_call_sms',
]

/** Délai laissé au premier essai d'un e-mail d'accès avant que la tâche planifiée ne s'en saisisse. */
export const ACCESS_LINK_FIRST_ATTEMPT_MINUTES = 5
/** Alertes sur un message de la boîte d'envoi : elles portent son identifiant (`alert_subject`). */
export type MessageAlertEvent = 'send_failed' | 'undelivered' | 'tracking_expired'
/**
 * Alertes de plafond, sans aucun identifiant (ni message, ni demande, ni adresse) :
 * - `notify_cap` : premier dépassement du jour du plafond de notifications (3.3, suites, décision
 *   de Sady du 19/11/2026, D70) ;
 * - `link_cap` : premier dépassement du jour du plafond global des demandes de lien (3.9, suites,
 *   décision de Sady du 20/11/2026, D72).
 */
export type CapAlertEvent = 'notify_cap' | 'link_cap'
export type AlertEvent = MessageAlertEvent | CapAlertEvent
export type DeliveryOutcome = 'delivered' | 'undelivered'

export interface OutboxItem {
  id: string
  template: OutboxTemplate
  requestId: string | null
  priority: boolean
  alertEvent: AlertEvent | null
  alertSubject: string | null
  attempts: number
  createdAt: Date
  /** Story 3.12 : l'appel d'un message programmé, et sa séquence au moment de la programmation. */
  bookingId: string | null
  bookingSequence: number | null
  /** Options de la 3.13 : le jour (Bruxelles) d'un récapitulatif du matin. */
  recapDay: string | null
}

export interface AcceptedItem {
  id: string
  template: OutboxTemplate
  providerId: string
  acceptedAt: Date
}

const MAX_LIMIT = 100

// Codes courts seulement (`http_503`, `timeout`, `network`…), jamais un message brut.
const ERROR_CODE = /^[a-z0-9_]{1,60}$/
const PROVIDER_ID = /^[A-Za-z0-9._:-]{1,100}$/
const FLAG = /^[a-z_]{1,40}$/
const MAX_FLAGS = 20
const OUTCOMES: readonly string[] = ['delivered', 'undelivered']
// Événements d'une alerte écrite par le suivi ou l'échec d'un message : jamais une alerte de plafond.
const MESSAGE_ALERT_EVENTS: readonly string[] = ['send_failed', 'undelivered', 'tracking_expired']
const CAP_ALERT_EVENTS: readonly string[] = ['notify_cap', 'link_cap']

const ITEM_COLUMNS =
  'id, template, request_id, priority, alert_event, alert_subject, attempts, created_at, booking_id, booking_sequence, recap_day::text AS recap_day'

// Réservation sans course : une passe de la tâche et le premier essai peuvent tomber ensemble, et
// Vercel peut lancer la tâche deux fois. `SKIP LOCKED` écarte les lignes qu'une autre passe est en
// train de réserver ; le bail de 2 minutes écarte celles qu'elle a déjà réservées.
// `attempts < 10` : la table plafonne `attempts` à 10. Un message à bout de tentatives (envois
// interrompus à répétition) n'est plus réservé, sinon l'incrément violerait la contrainte et ferait
// échouer toute la passe.
function claimQuery(extraFilter: string): string {
  return `UPDATE outbox
   SET lease_until = $1::timestamptz + interval '2 minutes', attempts = attempts + 1
 WHERE id IN (
   SELECT id FROM outbox
    WHERE status = 'pending' AND next_attempt_at <= $1
      AND (lease_until IS NULL OR lease_until <= $1)
      AND attempts < 10${extraFilter}
    ORDER BY next_attempt_at
    LIMIT $2
    FOR UPDATE SKIP LOCKED)
RETURNING ${ITEM_COLUMNS}`
}

// Un e-mail d'accès récent appartient encore à son premier essai : la tâche ne le prend pas.
const CLAIM_DUE = claimQuery(
  `\n      AND (template <> 'booking_access'\n        OR created_at <= $1::timestamptz - interval '${ACCESS_LINK_FIRST_ATTEMPT_MINUTES} minutes')`,
)
const CLAIM_ONE = claimQuery('\n      AND id = $3')

const INSERT_ALERT = `INSERT INTO outbox (id, template, alert_event, alert_subject)
  VALUES ($1, 'technical_alert', $2, $3)`

interface ItemRow {
  id: string
  template: OutboxTemplate
  request_id: string | null
  priority: boolean
  alert_event: AlertEvent | null
  alert_subject: string | null
  attempts: number
  created_at: Date
  booking_id: string | null
  booking_sequence: number | null
  recap_day: string | null
}

interface AcceptedRow {
  id: string
  template: OutboxTemplate
  provider_id: string
  accepted_at: Date
}

function toItem(row: ItemRow): OutboxItem {
  return {
    id: row.id,
    template: row.template,
    requestId: row.request_id,
    priority: row.priority,
    alertEvent: row.alert_event,
    alertSubject: row.alert_subject,
    attempts: Number(row.attempts),
    createdAt: row.created_at,
    bookingId: row.booking_id,
    bookingSequence: row.booking_sequence === null ? null : Number(row.booking_sequence),
    recapDay: row.recap_day,
  }
}

// Une alerte n'est due que si la ligne a bien changé (gabarit rendu par l'UPDATE) et n'est pas
// elle-même une alerte technique : jamais d'alerte sur une alerte.
function needsAlert(template: OutboxTemplate | undefined): boolean {
  return template !== undefined && template !== 'technical_alert'
}

// Validation avant toute requête : RangeError, sans jamais citer la valeur refusée.
function assertId(id: string, label: string): void {
  if (typeof id !== 'string' || !isUuid(id)) throw new RangeError(`${label} invalide`)
}

function assertDate(date: Date, label: string): void {
  if (!(date instanceof Date) || Number.isNaN(date.getTime())) {
    throw new RangeError(`${label} invalide`)
  }
}

function assertLimit(limit: number): void {
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT) {
    throw new RangeError(`Nombre de lignes invalide : entier de 1 à ${MAX_LIMIT} attendu`)
  }
}

function assertCode(code: string): void {
  if (typeof code !== 'string' || !ERROR_CODE.test(code)) {
    throw new RangeError('Code d’erreur invalide : code court attendu')
  }
}

// Notification d'une demande, écrite dans la transaction de la demande (`client`). Sans
// RETURNING : le rôle `site_public` n'a aucun droit de lecture, et l'identifiant vient de
// l'application (`crypto.randomUUID()`).
export async function enqueueNotification(
  client: PoolClient,
  item: { id: string; requestId: string; priority: boolean },
): Promise<void> {
  assertId(item.id, 'Identifiant du message')
  assertId(item.requestId, 'Identifiant de la demande')
  if (typeof item.priority !== 'boolean') throw new RangeError('Priorité invalide')
  await guard('enqueueNotification', () =>
    client.query(
      `INSERT INTO outbox (id, template, request_id, priority)
       VALUES ($1, 'request_notification', $2, $3)`,
      [item.id, item.requestId, item.priority],
    ),
  )
}

// Messages programmés d'un appel (story 3.12), écrits dans la transaction qui réserve ou déplace
// l'appel (rôle `site_public` ou `coffre`) : un gabarit, l'appel et sa séquence, aucune coordonnée
// (elles sont lues au moment d'envoyer). L'heure est calculée par la base, jamais fournie ici.
export async function enqueueBookingMessages(
  client: PoolClient,
  bookingId: string,
  sequence: number,
  messages: readonly { id: string; template: BookingMessageTemplate }[],
): Promise<void> {
  assertId(bookingId, 'Identifiant de l’appel')
  if (!Number.isInteger(sequence) || sequence < 0) throw new RangeError('Séquence invalide')
  for (const message of messages) {
    assertId(message.id, 'Identifiant du message')
    if (!BOOKING_MESSAGE_TEMPLATES.includes(message.template)) {
      throw new RangeError('Gabarit invalide')
    }
    // Fonction de la base (0015) : appel confirmé à cette séquence, heure calculée depuis l'appel,
    // heure passée ignorée, un même message une seule fois.
    await guard('enqueueBookingMessages', () =>
      client.query('SELECT enqueue_booking_message($1, $2, $3, $4)', [
        message.id,
        message.template,
        bookingId,
        sequence,
      ]),
    )
  }
}

/** L'appel d'un message programmé, lu au moment d'envoyer (rôle `envoi`, story 3.12). */
export interface BookingForMessage {
  status: string
  startsAt: Date
  endsAt: Date
  sequence: number
  contactKms: string | null
}

export async function readBookingForMessage(
  pool: Pool,
  bookingId: string,
): Promise<BookingForMessage | null> {
  assertId(bookingId, 'Identifiant de l’appel')
  return guard('readBookingForMessage', async () => {
    const { rows } = await pool.query<{
      status: string
      starts_at: Date
      ends_at: Date
      sequence: number
      contact_kms: string | null
    }>('SELECT status, starts_at, ends_at, sequence, contact_kms FROM bookings WHERE id = $1', [
      bookingId,
    ])
    const row = rows[0]
    return row
      ? {
          status: row.status,
          startsAt: row.starts_at,
          endsAt: row.ends_at,
          sequence: Number(row.sequence),
          contactKms: row.contact_kms,
        }
      : null
  })
}

/**
 * D81 (3.12 C) : après l'e-mail d'annulation, les coordonnées de l'appel annulé s'effacent (fonction
 * `erase_cancelled_contact`, rôle `envoi` : jamais celles d'un appel confirmé).
 */
export async function eraseCancelledContact(pool: Pool, bookingId: string): Promise<void> {
  assertId(bookingId, 'Identifiant de l’appel')
  await guard('eraseCancelledContact', () =>
    pool.query('SELECT erase_cancelled_contact($1)', [bookingId]),
  )
}

const JOUR = /^\d{4}-\d{2}-\d{2}$/

/**
 * Options de la 3.13 (D84) : programme le récapitulatif du matin de ce jour (Bruxelles), une seule
 * fois (index unique). Rôle `envoi`. Rend vrai s'il vient d'être programmé.
 */
export async function enqueueMorningRecap(pool: Pool, id: string, day: string): Promise<boolean> {
  assertId(id, 'Identifiant du message')
  if (!JOUR.test(day)) throw new RangeError('Jour invalide')
  return guard('enqueueMorningRecap', async () => {
    const { rowCount } = await pool.query(
      `INSERT INTO outbox (id, template, recap_day) VALUES ($1, 'cat_morning_recap', $2::date)
       ON CONFLICT (recap_day) WHERE template = 'cat_morning_recap' DO NOTHING`,
      [id, day],
    )
    return rowCount === 1
  })
}

/** Heures de début des appels confirmés d'un jour (Bruxelles), sans rien d'autre. Rôle `envoi`. */
export async function confirmedCallsOfDay(pool: Pool, day: string, after: Date): Promise<Date[]> {
  if (!JOUR.test(day)) throw new RangeError('Jour invalide')
  if (!(after instanceof Date) || Number.isNaN(after.getTime()))
    throw new RangeError('Date invalide')
  return guard('confirmedCallsOfDay', async () => {
    const { rows } = await pool.query<{ starts_at: Date }>(
      `SELECT starts_at FROM bookings
        WHERE status = 'confirmed'
          AND (starts_at AT TIME ZONE 'Europe/Brussels')::date = $1::date
          AND starts_at > $2
        ORDER BY starts_at`,
      [day, after],
    )
    return rows.map((row) => row.starts_at)
  })
}

// E-mail d'accès d'une demande de lien (story 3.9), écrit dans la transaction qui crée le lien
// (`client`, rôle `site_public`) : un gabarit et un identifiant, rien d'autre. Sans RETURNING.
export async function enqueueAccessLink(client: PoolClient, id: string): Promise<void> {
  assertId(id, 'Identifiant du message')
  await guard('enqueueAccessLink', () =>
    client.query(`INSERT INTO outbox (id, template) VALUES ($1, 'booking_access')`, [id]),
  )
}

// Alerte du premier dépassement du jour d'un plafond (notifications par défaut, ou demandes de
// lien), écrite par le rôle `envoi` (le site public n'a aucun droit sur les colonnes d'alerte) puis
// envoyée tout de suite par `sendNow` ; la tâche planifiée la reprend comme tout message. Aucun
// identifiant de message ni de demande : l'alerte ne concerne aucune ligne. L'appelant garantit
// qu'il n'y en a qu'une par jour et par plafond.
export async function enqueueCapAlert(
  pool: Pool,
  id: string,
  event: CapAlertEvent = 'notify_cap',
): Promise<void> {
  assertId(id, 'Identifiant de l’alerte')
  if (!CAP_ALERT_EVENTS.includes(event)) throw new RangeError('Événement d’alerte invalide')
  await guard('enqueueCapAlert', () => pool.query(INSERT_ALERT, [id, event, null]))
}

// Réserve jusqu'à `limit` messages dus (bail de 2 minutes) et compte la tentative.
export async function claimDue(pool: Pool, now: Date, limit: number): Promise<OutboxItem[]> {
  assertDate(now, 'Date de réservation')
  assertLimit(limit)
  return guard('claimDue', async () => {
    const { rows } = await pool.query<ItemRow>(CLAIM_DUE, [now, limit])
    return rows.map(toItem)
  })
}

// Même réservation pour un seul message (premier essai) : null s'il n'est pas dû, s'il est déjà
// réservé ou s'il n'est plus en attente.
export async function claimOne(pool: Pool, id: string, now: Date): Promise<OutboxItem | null> {
  assertId(id, 'Identifiant du message')
  assertDate(now, 'Date de réservation')
  return guard('claimOne', async () => {
    const { rows } = await pool.query<ItemRow>(CLAIM_ONE, [now, 1, id])
    const row = rows[0]
    return row ? toItem(row) : null
  })
}

// Les trois marquages qui suivent ne touchent qu'un message en attente et lèvent le bail.
export async function markAccepted(
  pool: Pool,
  id: string,
  providerId: string,
  now: Date,
): Promise<void> {
  assertId(id, 'Identifiant du message')
  if (typeof providerId !== 'string' || !PROVIDER_ID.test(providerId)) {
    throw new RangeError('Identifiant du prestataire invalide')
  }
  assertDate(now, 'Date d’acceptation')
  await guard('markAccepted', () =>
    pool.query(
      `UPDATE outbox
          SET status = 'accepted', provider_id = $2, accepted_at = $3, lease_until = NULL,
              last_error = NULL
        WHERE id = $1 AND status = 'pending'`,
      [id, providerId, now],
    ),
  )
}

export async function markRetry(pool: Pool, id: string, code: string, nextAt: Date): Promise<void> {
  assertId(id, 'Identifiant du message')
  assertCode(code)
  assertDate(nextAt, 'Date de la prochaine tentative')
  await guard('markRetry', () =>
    pool.query(
      `UPDATE outbox
          SET lease_until = NULL, last_error = $2, next_attempt_at = $3
        WHERE id = $1 AND status = 'pending'`,
      [id, code, nextAt],
    ),
  )
}

// Échec définitif. `alertId` non nul : l'alerte `send_failed` est écrite dans la même transaction,
// seulement si le message était encore en attente (pas d'alerte en double) et n'est pas lui-même
// une alerte (jamais d'alerte sur une alerte, même si l'appelant en demande une).
export async function markFailed(
  pool: Pool,
  id: string,
  code: string,
  alertId: string | null,
): Promise<void> {
  assertId(id, 'Identifiant du message')
  assertCode(code)
  if (alertId !== null) assertId(alertId, 'Identifiant de l’alerte')
  await guard('markFailed', () =>
    withTransaction(pool, async (client) => {
      const { rows } = await client.query<{ template: OutboxTemplate }>(
        `UPDATE outbox
            SET status = 'failed', lease_until = NULL, last_error = $2
          WHERE id = $1 AND status = 'pending'
        RETURNING template`,
        [id, code],
      )
      if (alertId !== null && needsAlert(rows[0]?.template)) {
        await client.query(INSERT_ALERT, [alertId, 'send_failed', id])
      }
    }),
  )
}

// Messages à bout de tentatives (10, plafond de la table : envois interrompus à répétition, que la
// réservation ne reprend plus) : échec `exhausted` hors bail, et une alerte `send_failed` pour
// chacun, sauf pour une alerte. Une seule transaction ; renvoie le nombre de messages passés en échec.
export async function failExhausted(pool: Pool, now: Date, newId: () => string): Promise<number> {
  assertDate(now, 'Date de contrôle')
  if (typeof newId !== 'function') throw new RangeError('Générateur d’identifiants invalide')
  return guard('failExhausted', () =>
    withTransaction(pool, async (client) => {
      const { rows } = await client.query<{ id: string; template: OutboxTemplate }>(
        `UPDATE outbox
            SET status = 'failed', lease_until = NULL, last_error = 'exhausted'
          WHERE status = 'pending' AND attempts >= 10
            AND (lease_until IS NULL OR lease_until <= $1)
        RETURNING id, template`,
        [now],
      )
      for (const row of rows) {
        if (row.template === 'technical_alert') continue
        await client.query(INSERT_ALERT, [newId(), 'send_failed', row.id])
      }
      return rows.length
    }),
  )
}

// Gabarits envoyés par SMS (seven) : hors du suivi de livraison de TEM, qui ne connaît que les e-mails.
export const SMS_OUTBOX_TEMPLATES: readonly OutboxTemplate[] = [
  'booking_sms_confirmation',
  'booking_sms_reminder',
  'cat_call_sms',
]

// Messages acceptés par le prestataire, dont la livraison reste à suivre : les plus anciens d'abord.
export async function listAccepted(pool: Pool, limit: number): Promise<AcceptedItem[]> {
  assertLimit(limit)
  return guard('listAccepted', async () => {
    const { rows } = await pool.query<AcceptedRow>(
      // Les SMS (3.12, 3.13) n'ont pas de suivi : TEM ne connaît que les e-mails (D77 n° 4).
      `SELECT id, template, provider_id, accepted_at FROM outbox
        WHERE status = 'accepted'
          AND template <> ALL ($2::text[])
        ORDER BY accepted_at, id
        LIMIT $1`,
      [limit, SMS_OUTBOX_TEMPLATES],
    )
    return rows.map((row) => ({
      id: row.id,
      template: row.template,
      providerId: row.provider_id,
      acceptedAt: row.accepted_at,
    }))
  })
}

// Issue de la livraison d'un message accepté. `alertId` non nul : l'alerte (`alertEvent`) est
// écrite dans la même transaction, seulement si le message était encore accepté et n'est pas
// lui-même une alerte.
export async function recordDelivery(
  pool: Pool,
  id: string,
  outcome: DeliveryOutcome,
  flags: string[],
  alertId: string | null,
  alertEvent: MessageAlertEvent | null,
): Promise<void> {
  assertId(id, 'Identifiant du message')
  if (!OUTCOMES.includes(outcome)) throw new RangeError('Issue de livraison invalide')
  if (
    !Array.isArray(flags) ||
    flags.length > MAX_FLAGS ||
    !flags.every((flag) => typeof flag === 'string' && FLAG.test(flag))
  ) {
    throw new RangeError('Indicateur du prestataire invalide')
  }
  if (alertEvent !== null && !MESSAGE_ALERT_EVENTS.includes(alertEvent)) {
    throw new RangeError('Événement d’alerte invalide')
  }
  if (alertId !== null) {
    assertId(alertId, 'Identifiant de l’alerte')
    if (alertEvent === null) throw new RangeError('Événement d’alerte manquant')
  }
  await guard('recordDelivery', () =>
    withTransaction(pool, async (client) => {
      const { rows } = await client.query<{ template: OutboxTemplate }>(
        `UPDATE outbox SET status = $2, provider_flags = $3
          WHERE id = $1 AND status = 'accepted'
        RETURNING template`,
        [id, outcome, flags],
      )
      if (alertId !== null && needsAlert(rows[0]?.template)) {
        await client.query(INSERT_ALERT, [alertId, alertEvent, id])
      }
    }),
  )
}

// Efface les lignes créées avant `before` (conservation : 30 jours, schedule.ts) ; renvoie le
// nombre de lignes effacées.
export async function purgeOutbox(pool: Pool, before: Date): Promise<number> {
  assertDate(before, 'Date de purge')
  return guard('purgeOutbox', async () => {
    // Seulement les messages terminés : un rappel programmé pour un appel lointain (horizon jusqu'à
    // 90 jours) reste en attente plus de 30 jours et ne doit pas disparaître avant de partir
    // (relecture sécurité de la 3.12 C). Un message bloqué en attente finit en échec
    // (`failExhausted`), puis purgé.
    const { rowCount } = await pool.query(
      "DELETE FROM outbox WHERE created_at < $1 AND status <> 'pending'",
      [before],
    )
    return rowCount ?? 0
  })
}
