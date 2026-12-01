import type { Pool } from 'pg'

import { bookingPath, localizedPath, managePath } from '../../i18n/pathnames.ts'
import { renderAccessLink, type LangueLien } from '../email/access-link.ts'
import type { EmailConfig } from '../email/config.ts'
import type { EmailTransport, OutgoingEmail, SendResult, StatusResult } from '../email/tem.ts'
import { openBookingContact, type BookingContact } from '../booking/contact.ts'
import { bookingInvitation, catInvitation } from '../email/booking-invitation.ts'
import { recapDay } from '../booking/recap.ts'
import { renderCatCall, renderCatRecap, type CatCallKind } from '../email/cat-messages.ts'
import { renderBookingMessage, type BookingMessageKind } from '../email/booking-messages.ts'
import { renderBookingReminder } from '../email/booking-reminder.ts'
import { renderAlert, renderNotification } from '../email/templates.ts'
import type { ServerKey } from '../kms/scaleway.ts'
import type { SmsTransport } from '../sms/seven.ts'
import { renderBookingSms, renderCatSms } from '../sms/templates.ts'
import type { RenderedEmail } from '../email/templates.ts'
import {
  claimDue,
  claimOne,
  failExhausted,
  listAccepted,
  markAccepted,
  markFailed,
  markRetry,
  confirmedCallsOfDay,
  enqueueMorningRecap,
  eraseCancelledContact,
  purgeOutbox,
  readBookingForMessage,
  recordDelivery,
  BOOKING_MESSAGE_TEMPLATES,
} from './repository.ts'
import type {
  AcceptedItem,
  BookingMessageTemplate,
  OutboxItem,
  OutboxTemplate,
} from './repository.ts'
import { MAX_ATTEMPTS, nextAttemptAt, purgeBefore, trackingExpired } from './schedule.ts'

// Envoi des messages de la boîte d'envoi (story 3.3) : premier essai juste après la demande
// (`sendNow`, appelé par `after()`), puis une passe de la tâche Vercel Cron toutes les 5 minutes
// (`runOutbox`) : reprises, suivi de la livraison par interrogation de TEM (pas de webhook),
// purge. Aucun import de Next : le module est appelé par une Server Action et un Route Handler.
// - Journal : `(statut, identifiant du message)` seulement ; jamais une adresse, un sujet, une
//   réponse du prestataire ni un message d'erreur.
// - TEM n'offre pas de clé d'idempotence : un envoi accepté dont le marquage échoue sera repris à
//   la fin du bail, d'où un doublon possible. Ce risque rare est accepté (décision du 18/11/2026).
// - Jamais d'alerte sur une alerte (le dépôt le garantit aussi).
// - E-mail d'accès (story 3.9, `booking_access`) : l'adresse et le jeton ne sont jamais en base. Seul
//   `sendAccessLinkNow`, appelé juste après la demande avec ce qu'elle a en mémoire, peut l'envoyer
//   (deux essais rapprochés au plus) ; la tâche planifiée le passe en échec `no_contact`, avec une
//   alerte, s'il est resté en attente.
// Imports relatifs seulement : testé par node --test.

export type OutboxLogStatus =
  | 'sent'
  | 'retry'
  | 'failed:provider'
  | 'failed:alert'
  | 'failed:exhausted'
  | 'failed:db'
  | 'failed:no-contact'
  | 'delivered'
  | 'undelivered'
  | 'abandoned'

export interface OutboxDeps {
  pool: Pool
  transport: EmailTransport
  config: EmailConfig
  now: () => Date
  /** `crypto.randomUUID` en production : identifiant des alertes. */
  newId: () => string
  log: (status: OutboxLogStatus, id: string) => void
  /** Story 3.12 : clé serveur (Scaleway Key Manager) ; absente, les messages d'appel échouent. */
  serverKey?: ServerKey | null
  /** Story 3.12 : transport SMS (seven) et expéditeur ; absent, les SMS sont abandonnés. */
  sms?: { transport: SmsTransport; sender: string } | null
  /** Options de la 3.13 (D84) : numéro de Cat pour le SMS « nouvel appel » ; absent, aucun. */
  catSmsTo?: string | null
  /** Options de la 3.13 (D84) : récapitulatif du matin activé (`BOOKING_CAT_RECAP=true`). */
  recapEnabled?: boolean
}

export interface OutboxRunSummary {
  sent: number
  retried: number
  failed: number
  exhausted: number
  delivered: number
  undelivered: number
  purged: number
  /** Erreurs de la base (ou du marquage) sur un message, dans l'une ou l'autre boucle. */
  errors: number
}

export interface OutboxRunOptions {
  /** Au-delà, la passe ne réserve plus rien (la route a `maxDuration = 60`). */
  budgetMs?: number
  maxSends?: number
  maxChecks?: number
}

// Marge sous `maxDuration = 60` de la route : le dernier envoi ou suivi commence avant 30 s. Au
// pire, il attend la réservation 5 s (`statement_timeout`, src/lib/db/config.ts), TEM 10 s (délai
// du transport), le marquage 5 s, puis la purge 5 s ; en pratique, quelques millisecondes pour
// chaque appel à la base. 30 s + 5 s + 10 s + 5 s + 5 s ≈ 55 s < 60 s. Cas extrême : le marquage
// final d'un échec est une transaction de plusieurs requêtes (alerte comprise), chacune sous 5 s,
// et peut porter la passe un peu au-delà de 60 s. La fonction est alors arrêtée, le bail expire,
// le message est repris à une passe suivante et, au pire, un doublon rare part (accepté, D69).
const DEFAULT_BUDGET_MS = 30_000
const DEFAULT_MAX_SENDS = 20
const DEFAULT_MAX_CHECKS = 20

// Indicateurs de TEM qui valent non-livraison, même si l'état annoncé est « délivré ».
const UNDELIVERED_FLAGS: readonly string[] = [
  'hard_bounce',
  'spam',
  'blocklisted',
  'mailbox_not_found',
]

// Identifiant de l'alerte à écrire si le message échoue : aucune pour une alerte.
function alertIdFor(deps: OutboxDeps, template: OutboxTemplate): string | null {
  return template === 'technical_alert' ? null : deps.newId()
}

// Journalise sans jamais lever, pour tous les statuts : un journal en panne ne doit ni changer
// l'issue d'un message (un envoi accepté compté comme une erreur de la base), ni arrêter la passe,
// ni faire lever le premier essai.
function logSafely(deps: OutboxDeps, status: OutboxLogStatus, id: string): void {
  try {
    deps.log(status, id)
  } catch {
    // Journal indisponible : rien de plus à faire, le message reste en base.
  }
}

function failedStatus(item: OutboxItem): OutboxLogStatus {
  return item.template === 'technical_alert' ? 'failed:alert' : 'failed:provider'
}

// Lève si la ligne est incohérente (identifiant ou événement manquant ou invalide) : échec `render`.
// Les alertes de plafond (`notify_cap`, `link_cap`) n'ont pas d'identifiant : `renderAlert` en
// vérifie la forme.
function render(item: OutboxItem, config: EmailConfig): { to: string; mail: RenderedEmail } {
  if (item.template === 'technical_alert') {
    if (item.alertEvent === null) throw new RangeError('Alerte incomplète')
    return {
      to: config.alertTo,
      mail: renderAlert({
        event: item.alertEvent,
        subjectId: item.alertSubject,
        createdAt: item.createdAt,
      }),
    }
  }
  if (item.template !== 'request_notification') throw new RangeError('Gabarit sans destinataire')
  if (item.requestId === null) throw new RangeError('Notification sans demande')
  return {
    to: config.notifyTo,
    mail: renderNotification({
      requestId: item.requestId,
      priority: item.priority,
      createdAt: item.createdAt,
      siteUrl: config.siteUrl,
    }),
  }
}

// Une panne inattendue du transport (il ne devrait jamais lever) est traitée comme une panne
// passagère : le message est repris.
async function safeSend(
  transport: EmailTransport,
  message: Parameters<EmailTransport['send']>[0],
): Promise<SendResult> {
  try {
    return await transport.send(message)
  } catch {
    return { ok: false, retryable: true, code: 'exception' }
  }
}

async function safeStatus(transport: EmailTransport, providerId: string): Promise<StatusResult> {
  try {
    return await transport.status(providerId)
  } catch {
    return { ok: false, code: 'exception' }
  }
}

function isBookingMessage(template: OutboxTemplate): template is BookingMessageTemplate {
  return (BOOKING_MESSAGE_TEMPLATES as readonly string[]).includes(template)
}

// Validité d'un SMS de rappel : passé l'heure de l'appel, il n'a plus de sens.
const SMS_REMINDER_VALID_MINUTES = 120

// Erreur du Key Manager (`kms_network`, `kms_http_5xx`) : passagère, le message est repris.
function kmsRetryable(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ''
  return message === 'kms_network' || /^kms_http_(429|5\d\d)$/.test(message)
}

/**
 * Message d'un appel (story 3.12, D77) : abandonné sans alerte s'il n'a plus d'objet (appel annulé ou
 * qualifié, déplacé depuis sa programmation, coordonnées effacées, SMS non choisi, STOP, SMS non
 * configuré) ; repris si le Key Manager ou le fournisseur est passagèrement en panne ; en échec avec
 * alerte à Sady sinon. Aucune coordonnée n'est journalisée ni renvoyée.
 */
async function sendBookingItem(
  deps: OutboxDeps,
  item: OutboxItem,
  template: BookingMessageTemplate,
): Promise<'accepted' | 'retry' | 'failed'> {
  const { pool } = deps
  const abandonner = async (code: string) => {
    await markFailed(pool, item.id, code, null)
    logSafely(deps, 'abandoned', item.id)
    return 'failed' as const
  }
  const echouer = async (code: string) => {
    await markFailed(pool, item.id, code, alertIdFor(deps, template))
    logSafely(deps, 'failed:provider', item.id)
    return 'failed' as const
  }
  const reprendre = async (code: string) => {
    const next = nextAttemptAt(item.attempts, deps.now())
    if (next === null) return echouer(code)
    await markRetry(pool, item.id, code, next)
    logSafely(deps, 'retry', item.id)
    return 'retry' as const
  }

  if (item.attempts > MAX_ATTEMPTS) {
    await markFailed(pool, item.id, 'exhausted', alertIdFor(deps, template))
    logSafely(deps, 'failed:exhausted', item.id)
    return 'failed'
  }
  if (item.bookingId === null || item.bookingSequence === null) return echouer('render')
  const appel = await readBookingForMessage(pool, item.bookingId)
  if (appel === null) return abandonner('cancelled')
  const annule = appel.status === 'cancelled_by_guest' || appel.status === 'cancelled_by_house'
  // L'e-mail d'annulation vise un appel annulé ; l'e-mail à Cat, un appel confirmé ou annulé ;
  // tous les autres, un appel confirmé (3.12 C, 3.13).
  const statutAttendu =
    template === 'booking_cancelled_email'
      ? annule
      : template === 'cat_call_email'
        ? annule || appel.status === 'confirmed'
        : appel.status === 'confirmed'
  if (!statutAttendu) return abandonner('cancelled')
  // Un appel déplacé entre-temps : le message prévu ne vaut plus. Sauf le SMS « nouvel appel » à Cat,
  // qui dit l'heure actuelle d'un appel toujours confirmé (sinon, perdu si l'appel bouge avant l'envoi).
  if (appel.sequence !== item.bookingSequence && template !== 'cat_call_sms') {
    return abandonner('stale')
  }
  // Après le début de l'appel, un message à venir n'a plus de sens (reprises comprises) ;
  // l'annulation, elle, retire encore l'invitation.
  if (
    !(template === 'booking_cancelled_email' || (template === 'cat_call_email' && annule)) &&
    deps.now().getTime() >= appel.startsAt.getTime()
  ) {
    return abandonner('past')
  }

  // Messages à Cat (options de la 3.13, D84) : aucune coordonnée de la personne.
  if (template === 'cat_call_email' || template === 'cat_call_sms') {
    return sendCatItem(deps, item, template, item.bookingId, appel, annule, {
      abandonner,
      echouer,
      reprendre,
    })
  }
  if (appel.contactKms === null) return abandonner('no_contact')
  const cle = deps.serverKey ?? null
  if (cle === null) return echouer('kms_disabled')

  let contact: BookingContact
  try {
    contact = await openBookingContact(cle, item.bookingId, appel.contactKms)
  } catch (error) {
    return kmsRetryable(error) ? reprendre('kms_unavailable') : echouer('kms_failed')
  }

  if (template.endsWith('_email')) {
    const site = deps.config.siteUrl.replace(/\/+$/, '')
    const manageUrl =
      contact.manageToken === undefined
        ? undefined
        : `${site}${managePath(contact.locale, contact.manageToken)}`
    // Confirmation et déplacement donnent le lien de gestion : sans lui (appel réservé avant la
    // 3.12 C), rien à envoyer.
    if (
      (template === 'booking_confirmation_email' || template === 'booking_moved_email') &&
      manageUrl === undefined
    ) {
      return abandonner('no_link')
    }
    let mail: RenderedEmail
    let attachments: OutgoingEmail['attachments']
    try {
      if (template === 'booking_reminder_email') {
        mail = renderBookingReminder({
          locale: contact.locale,
          startsAt: appel.startsAt,
          manageUrl,
        })
      } else {
        const kind: BookingMessageKind =
          template === 'booking_confirmation_email'
            ? 'confirmation'
            : template === 'booking_moved_email'
              ? 'moved'
              : appel.status === 'cancelled_by_house'
                ? 'cancelled_by_house'
                : 'cancelled_by_guest'
        mail = renderBookingMessage({
          kind,
          locale: contact.locale,
          startsAt: appel.startsAt,
          manageUrl,
          newCallUrl: `${site}${localizedPath('/contact/appel', contact.locale)}`,
        })
        attachments = [
          bookingInvitation({
            bookingId: item.bookingId,
            start: appel.startsAt,
            end: appel.endsAt,
            sequence: appel.sequence,
            locale: contact.locale,
            attendee: contact.email,
            method: template === 'booking_cancelled_email' ? 'CANCEL' : 'REQUEST',
            now: deps.now(),
          }),
        ]
      }
    } catch {
      return echouer('render')
    }
    const result = await safeSend(deps.transport, {
      from: deps.config.from,
      to: contact.email,
      subject: mail.subject,
      text: mail.text,
      ...(attachments ? { attachments } : {}),
    })
    if (result.ok) {
      await markAccepted(pool, item.id, result.providerId, deps.now())
      logSafely(deps, 'sent', item.id)
      // D81 : l'annulation partie, les coordonnées n'ont plus d'usage.
      if (template === 'booking_cancelled_email') await eraseCancelledContact(pool, item.bookingId)
      return 'accepted'
    }
    return result.retryable ? reprendre(result.code) : echouer(result.code)
  }

  // SMS : seulement si la personne l'a choisi (numéro gardé) et si l'envoi est configuré.
  if (contact.phone === null) return abandonner('no_phone')
  const sms = deps.sms ?? null
  if (sms === null) return abandonner('sms_disabled')
  let text: string
  try {
    text = renderBookingSms({
      kind: template === 'booking_sms_reminder' ? 'reminder' : 'confirmation',
      locale: contact.locale,
      startsAt: appel.startsAt,
    })
  } catch {
    return echouer('render')
  }
  let result: Awaited<ReturnType<SmsTransport['send']>>
  try {
    result = await sms.transport.send({
      to: contact.phone,
      text,
      from: sms.sender,
      foreignId: item.id,
      validForMinutes: template === 'booking_sms_reminder' ? SMS_REMINDER_VALID_MINUTES : undefined,
    })
  } catch {
    result = { ok: false, retryable: true, code: 'exception' }
  }
  if (result.ok) {
    await markAccepted(pool, item.id, result.providerId, deps.now())
    logSafely(deps, 'sent', item.id)
    return 'accepted'
  }
  // Doublon bloqué par seven : le SMS est déjà parti (plan, D71).
  if (result.code === 'duplicate') {
    await markAccepted(pool, item.id, 'seven:duplicate', deps.now())
    logSafely(deps, 'sent', item.id)
    return 'accepted'
  }
  // STOP envoyé par la personne (D77 n° 6) : rien d'autre à faire.
  if (result.code === 'unsubscribed') return abandonner('unsubscribed')
  return result.retryable ? reprendre(result.code) : echouer(result.code)
}

type Issue = 'accepted' | 'retry' | 'failed'
interface Issues {
  abandonner: (code: string) => Promise<Issue>
  echouer: (code: string) => Promise<Issue>
  reprendre: (code: string) => Promise<Issue>
}

/**
 * Options de la 3.13 (D84) : e-mail à Cat (nouvel appel, déplacé, annulé) avec l'invitation de son
 * agenda, ou SMS à Cat (nouvel appel). Sans nom (D06), sans coordonnée de la personne.
 */
async function sendCatItem(
  deps: OutboxDeps,
  item: OutboxItem,
  template: 'cat_call_email' | 'cat_call_sms',
  bookingId: string,
  appel: { status: string; startsAt: Date; endsAt: Date; sequence: number },
  annule: boolean,
  issues: Issues,
): Promise<Issue> {
  const { pool, config } = deps
  const site = config.siteUrl.replace(/\/+$/, '')
  const callUrl = `${site}/coffre/appels/${bookingId}`

  if (template === 'cat_call_sms') {
    const to = deps.catSmsTo ?? null
    const sms = deps.sms ?? null
    if (to === null || sms === null) return issues.abandonner('sms_disabled')
    let text: string
    try {
      text = renderCatSms({ startsAt: appel.startsAt })
    } catch {
      return issues.echouer('render')
    }
    let result: Awaited<ReturnType<SmsTransport['send']>>
    try {
      result = await sms.transport.send({ to, text, from: sms.sender, foreignId: item.id })
    } catch {
      result = { ok: false, retryable: true, code: 'exception' }
    }
    if (result.ok || result.code === 'duplicate') {
      await markAccepted(
        pool,
        item.id,
        result.ok ? result.providerId : 'seven:duplicate',
        deps.now(),
      )
      logSafely(deps, 'sent', item.id)
      return 'accepted'
    }
    if (result.code === 'unsubscribed') return issues.abandonner('unsubscribed')
    return result.retryable ? issues.reprendre(result.code) : issues.echouer(result.code)
  }

  const kind: CatCallKind = annule
    ? appel.status === 'cancelled_by_house'
      ? 'cancelled_by_house'
      : 'cancelled_by_guest'
    : appel.sequence === 0
      ? 'new'
      : 'moved'
  let mail: RenderedEmail
  let attachments: OutgoingEmail['attachments']
  try {
    mail = renderCatCall({ kind, startsAt: appel.startsAt, callUrl })
    attachments = [
      catInvitation({
        bookingId,
        start: appel.startsAt,
        end: appel.endsAt,
        sequence: appel.sequence,
        attendee: config.notifyTo,
        callUrl,
        method: annule ? 'CANCEL' : 'REQUEST',
        now: deps.now(),
      }),
    ]
  } catch {
    return issues.echouer('render')
  }
  const result = await safeSend(deps.transport, {
    from: config.from,
    to: config.notifyTo,
    subject: mail.subject,
    text: mail.text,
    attachments,
  })
  if (result.ok) {
    await markAccepted(pool, item.id, result.providerId, deps.now())
    logSafely(deps, 'sent', item.id)
    return 'accepted'
  }
  return result.retryable ? issues.reprendre(result.code) : issues.echouer(result.code)
}

/** Récapitulatif du matin à Cat (options de la 3.13) : les heures des appels confirmés du jour. */
async function sendRecapItem(deps: OutboxDeps, item: OutboxItem): Promise<Issue> {
  const { pool, config } = deps
  const abandonner = async (code: string) => {
    await markFailed(pool, item.id, code, null)
    logSafely(deps, 'abandoned', item.id)
    return 'failed' as const
  }
  if (item.recapDay === null) return abandonner('render')
  // Le jour même seulement : un récapitulatif en retard d'un jour n'a plus de sens.
  if (recapDay(deps.now()) !== item.recapDay) return abandonner('past')
  const starts = await confirmedCallsOfDay(pool, item.recapDay, deps.now())
  if (starts.length === 0) return abandonner('no_calls')
  let mail: RenderedEmail
  try {
    mail = renderCatRecap({
      starts,
      agendaUrl: `${config.siteUrl.replace(/\/+$/, '')}/coffre/appels`,
    })
  } catch {
    await markFailed(pool, item.id, 'render', alertIdFor(deps, item.template))
    logSafely(deps, 'failed:provider', item.id)
    return 'failed'
  }
  const result = await safeSend(deps.transport, {
    from: config.from,
    to: config.notifyTo,
    subject: mail.subject,
    text: mail.text,
  })
  if (result.ok) {
    await markAccepted(pool, item.id, result.providerId, deps.now())
    logSafely(deps, 'sent', item.id)
    return 'accepted'
  }
  const next = result.retryable ? nextAttemptAt(item.attempts, deps.now()) : null
  if (next !== null) {
    await markRetry(pool, item.id, result.code, next)
    logSafely(deps, 'retry', item.id)
    return 'retry'
  }
  await markFailed(pool, item.id, result.code, alertIdFor(deps, item.template))
  logSafely(deps, 'failed:provider', item.id)
  return 'failed'
}

/**
 * Options de la 3.13 (D84) : à chaque passe de la tâche d'envoi, programme le récapitulatif du matin
 * s'il est dû (jour ouvré, de 8 h à midi, heure de Bruxelles) et s'il y a des appels ce jour-là ;
 * la base n'en accepte qu'un par jour. Ne lève jamais.
 */
async function maybeEnqueueRecap(deps: OutboxDeps): Promise<void> {
  if (!deps.recapEnabled) return
  const day = recapDay(deps.now())
  if (day === null) return
  try {
    const starts = await confirmedCallsOfDay(deps.pool, day, deps.now())
    if (starts.length > 0) await enqueueMorningRecap(deps.pool, deps.newId(), day)
  } catch {
    logSafely(deps, 'failed:db', 'recap')
  }
}

/**
 * Envoie un message déjà réservé (`claimDue` ou `claimOne`) et note l'issue. Les erreurs de la
 * base au marquage remontent à l'appelant.
 */
export async function sendItem(
  deps: OutboxDeps,
  item: OutboxItem,
): Promise<'accepted' | 'retry' | 'failed'> {
  const { pool, transport, config } = deps
  const isAlert = item.template === 'technical_alert'

  // Envois interrompus à répétition (bail échu sans marquage) : on renonce sans renvoyer.
  if (item.attempts > MAX_ATTEMPTS) {
    await markFailed(pool, item.id, 'exhausted', alertIdFor(deps, item.template))
    logSafely(deps, isAlert ? 'failed:alert' : 'failed:exhausted', item.id)
    return 'failed'
  }

  // Récapitulatif du matin à Cat (options de la 3.13).
  if (item.template === 'cat_morning_recap') return sendRecapItem(deps, item)

  // Messages d'un appel (story 3.12) : coordonnées lues et déchiffrées au moment d'envoyer.
  if (isBookingMessage(item.template)) return sendBookingItem(deps, item, item.template)

  // E-mail d'accès : ni adresse ni jeton en base, rien à reprendre (story 3.9).
  if (item.template === 'booking_access') {
    await markFailed(pool, item.id, 'no_contact', alertIdFor(deps, item.template))
    logSafely(deps, 'failed:no-contact', item.id)
    return 'failed'
  }

  let rendered: { to: string; mail: RenderedEmail }
  try {
    rendered = render(item, config)
  } catch {
    await markFailed(pool, item.id, 'render', alertIdFor(deps, item.template))
    logSafely(deps, failedStatus(item), item.id)
    return 'failed'
  }

  const result = await safeSend(transport, {
    from: config.from,
    to: rendered.to,
    subject: rendered.mail.subject,
    text: rendered.mail.text,
  })
  if (result.ok) {
    await markAccepted(pool, item.id, result.providerId, deps.now())
    logSafely(deps, 'sent', item.id)
    return 'accepted'
  }

  const next = result.retryable ? nextAttemptAt(item.attempts, deps.now()) : null
  if (next !== null) {
    await markRetry(pool, item.id, result.code, next)
    logSafely(deps, 'retry', item.id)
    return 'retry'
  }
  await markFailed(pool, item.id, result.code, alertIdFor(deps, item.template))
  logSafely(deps, failedStatus(item), item.id)
  return 'failed'
}

/**
 * Premier essai, juste après l'enregistrement de la demande. Ne lève jamais : en cas d'erreur, le
 * message reste en base et la tâche planifiée le reprend.
 */
export async function sendNow(deps: OutboxDeps, id: string): Promise<void> {
  try {
    const item = await claimOne(deps.pool, id, deps.now())
    if (item === null) return
    await sendItem(deps, item)
  } catch {
    logSafely(deps, 'failed:db', id)
  }
}

/** Ce que la demande de lien a en mémoire : jamais en base, jamais dans un journal. */
export interface AccessLinkContent {
  to: string
  token: string
  locale: LangueLien
}

export interface AccessLinkOptions {
  /** Essais rapprochés au plus, quand TEM répond une erreur passagère (2 par défaut). */
  attempts?: number
  /** Pause entre deux essais (2 s par défaut). */
  pauseMs?: number
  sleep?: (ms: number) => Promise<void>
}

const ACCESS_LINK_ATTEMPTS = 2
const ACCESS_LINK_PAUSE_MS = 2000
/** Marge d'horloge entre le serveur et la base, pour réserver un e-mail d'accès tout juste écrit. */
const CLOCK_TOLERANCE_MS = 60_000

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))

/**
 * Premier (et seul) envoi d'un e-mail d'accès, juste après la demande de lien (story 3.9). L'adresse
 * et le jeton viennent de la mémoire de la demande ; rien n'est relu ni écrit ailleurs qu'en base
 * (statut du message). Une erreur passagère de TEM laisse un second essai, 2 secondes après ; puis
 * échec définitif et alerte à Sady (identifiant du message seulement). Ne lève jamais : en cas
 * d'erreur de la base, le message reste en attente et la tâche planifiée le passe en échec.
 */
export async function sendAccessLinkNow(
  deps: OutboxDeps,
  id: string,
  content: AccessLinkContent,
  options: AccessLinkOptions = {},
): Promise<void> {
  const attempts = Math.max(1, Math.min(options.attempts ?? ACCESS_LINK_ATTEMPTS, 3))
  const sleep = options.sleep ?? pause
  const { pool, transport, config } = deps
  try {
    // La ligne vient d'être écrite avec l'heure de la base (`now()`, en microsecondes) : l'horloge du
    // serveur peut la précéder de quelques millisecondes, ou plus d'un serveur à l'autre. Sans marge,
    // la ligne ne serait pas encore « due » et, faute de reprise possible, l'e-mail serait perdu.
    const item = await claimOne(pool, id, new Date(deps.now().getTime() + CLOCK_TOLERANCE_MS))
    if (item === null) return
    if (item.template !== 'booking_access') {
      // Jamais le cas en pratique : le message réservé n'est pas un e-mail d'accès. On le rend à la
      // tâche planifiée sans rien envoyer.
      await markRetry(pool, item.id, 'wrong_template', deps.now())
      logSafely(deps, 'retry', item.id)
      return
    }

    let mail: RenderedEmail
    try {
      mail = renderAccessLink({
        locale: content.locale,
        link: `${config.siteUrl}${bookingPath(content.locale, content.token)}`,
      })
    } catch {
      await markFailed(pool, item.id, 'render', alertIdFor(deps, item.template))
      logSafely(deps, 'failed:provider', item.id)
      return
    }

    let result: SendResult = { ok: false, retryable: false, code: 'not_sent' }
    for (let essai = 1; essai <= attempts; essai += 1) {
      if (essai > 1) await sleep(options.pauseMs ?? ACCESS_LINK_PAUSE_MS)
      result = await safeSend(transport, {
        from: config.from,
        to: content.to,
        subject: mail.subject,
        text: mail.text,
      })
      if (result.ok || !result.retryable) break
    }
    if (result.ok) {
      await markAccepted(pool, item.id, result.providerId, deps.now())
      logSafely(deps, 'sent', item.id)
      return
    }
    await markFailed(pool, item.id, result.code, alertIdFor(deps, item.template))
    logSafely(deps, 'failed:provider', item.id)
  } catch {
    logSafely(deps, 'failed:db', id)
  }
}

// Suivi d'un message accepté : 'pending' quand il faut repasser plus tard.
async function track(
  deps: OutboxDeps,
  item: AcceptedItem,
): Promise<'delivered' | 'undelivered' | 'pending'> {
  const { pool } = deps
  const status = await safeStatus(deps.transport, item.providerId)
  if (status.ok) {
    // Dédoublonnés : un indicateur répété ne doit pas dépasser le plafond du dépôt.
    const flags = [...new Set(status.flags)]
    if (status.state === 'undelivered' || flags.some((flag) => UNDELIVERED_FLAGS.includes(flag))) {
      const alertId = alertIdFor(deps, item.template)
      await recordDelivery(pool, item.id, 'undelivered', flags, alertId, 'undelivered')
      logSafely(deps, 'undelivered', item.id)
      return 'undelivered'
    }
    if (status.state === 'delivered') {
      await recordDelivery(pool, item.id, 'delivered', flags, null, null)
      logSafely(deps, 'delivered', item.id)
      return 'delivered'
    }
  }
  // Toujours en attente, ou TEM injoignable : on repasse, jusqu'à 72 heures.
  if (trackingExpired(item.acceptedAt, deps.now())) {
    const alertId = alertIdFor(deps, item.template)
    await recordDelivery(pool, item.id, 'undelivered', [], alertId, 'tracking_expired')
    logSafely(deps, 'undelivered', item.id)
    return 'undelivered'
  }
  return 'pending'
}

/**
 * Une passe de la tâche planifiée. Vercel peut la lancer deux fois en même temps et ne la relance
 * pas : la réservation (bail, `SKIP LOCKED`) garantit qu'un message n'est envoyé que par une passe.
 * Une erreur de la base sur un message est journalisée et la passe continue ; une erreur hors d'un
 * message (base injoignable) remonte à l'appelant.
 */
export async function runOutbox(
  deps: OutboxDeps,
  options: OutboxRunOptions = {},
): Promise<OutboxRunSummary> {
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS
  const maxSends = options.maxSends ?? DEFAULT_MAX_SENDS
  const maxChecks = options.maxChecks ?? DEFAULT_MAX_CHECKS
  const startedAt = deps.now().getTime()
  const withinBudget = (): boolean => deps.now().getTime() - startedAt < budgetMs

  const summary: OutboxRunSummary = {
    sent: 0,
    retried: 0,
    failed: 0,
    exhausted: 0,
    delivered: 0,
    undelivered: 0,
    purged: 0,
    errors: 0,
  }

  summary.exhausted = await failExhausted(deps.pool, deps.now(), deps.newId)
  await maybeEnqueueRecap(deps)

  // Un message à la fois : réserver d'avance des lignes que la fonction n'aurait pas le temps de
  // traiter (arrêt au budget, ou fonction coupée) brûlerait une tentative pour rien.
  for (let sends = 0; sends < maxSends && withinBudget(); sends += 1) {
    const [item] = await claimDue(deps.pool, deps.now(), 1)
    if (item === undefined) break
    try {
      const outcome = await sendItem(deps, item)
      if (outcome === 'accepted') summary.sent += 1
      else if (outcome === 'retry') summary.retried += 1
      else summary.failed += 1
    } catch {
      // Le message reste sous bail : il sera repris à l'échéance, pas dans cette passe.
      logSafely(deps, 'failed:db', item.id)
      summary.errors += 1
    }
  }

  // Budget déjà épuisé : aucun suivi, pas même la liste ; la passe suivante s'en charge.
  const accepted = withinBudget() ? await listAccepted(deps.pool, maxChecks) : []
  for (const item of accepted) {
    if (!withinBudget()) break
    try {
      const outcome = await track(deps, item)
      if (outcome === 'delivered') summary.delivered += 1
      else if (outcome === 'undelivered') summary.undelivered += 1
    } catch {
      logSafely(deps, 'failed:db', item.id)
      summary.errors += 1
    }
  }

  summary.purged = await purgeOutbox(deps.pool, purgeBefore(deps.now()))
  return summary
}
