import assert from 'node:assert/strict'
import test from 'node:test'
import { renderBookingMessage } from '../../src/lib/email/booking-messages.ts'
import { renderBookingReminder } from '../../src/lib/email/booking-reminder.ts'

const DEBUT = new Date('2026-11-24T09:30:00Z')
const GESTION = 'https://maisontriona.com/fr/contact/appel/gerer/' + 'a'.repeat(43)
const NOUVEL = 'https://maisontriona.com/fr/contact/appel'
const INTERDITS = /concierg|grand âge|enfant|aide|soins|later life|childcare/i

test('confirmation et déplacement : date, heure, lien de gestion, aucun service', () => {
  for (const kind of ['confirmation', 'moved'] as const) {
    for (const locale of ['fr', 'en'] as const) {
      const mail = renderBookingMessage({ kind, locale, startsAt: DEBUT, manageUrl: GESTION })
      assert.match(mail.subject, /Maison Triona$/)
      assert.ok(mail.text.includes(GESTION), `${kind} ${locale}`)
      assert.match(mail.text, locale === 'fr' ? /10 h 30/ : /10:30/)
      assert.doesNotMatch(`${mail.subject} ${mail.text}`, INTERDITS)
    }
  }
})

test('annulation par la personne : aucun lien ; par la maison : lien pour un nouvel appel', () => {
  const parPersonne = renderBookingMessage({
    kind: 'cancelled_by_guest',
    locale: 'fr',
    startsAt: DEBUT,
  })
  assert.doesNotMatch(parPersonne.text, /https:/)
  const parMaison = renderBookingMessage({
    kind: 'cancelled_by_house',
    locale: 'en',
    startsAt: DEBUT,
    newCallUrl: NOUVEL,
  })
  assert.ok(parMaison.text.includes(NOUVEL))
  assert.match(parMaison.text, /apologies/)
})

test('un lien manquant ou qui n’est pas en https : refusé', () => {
  assert.throws(
    () => renderBookingMessage({ kind: 'confirmation', locale: 'fr', startsAt: DEBUT }),
    RangeError,
  )
  assert.throws(
    () =>
      renderBookingMessage({
        kind: 'moved',
        locale: 'fr',
        startsAt: DEBUT,
        manageUrl: 'http://exemple.test/x',
      }),
    RangeError,
  )
})

test('rappel de la veille : le lien de gestion quand il existe, sinon la page Contact', () => {
  assert.ok(
    renderBookingReminder({ locale: 'fr', startsAt: DEBUT, manageUrl: GESTION }).text.includes(
      GESTION,
    ),
  )
  assert.match(renderBookingReminder({ locale: 'en', startsAt: DEBUT }).text, /Contact page/)
})
