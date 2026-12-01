import assert from 'node:assert/strict'
import test from 'node:test'
import { renderBookingReminder } from '../../src/lib/email/booking-reminder.ts'

test('rappel de la veille en français : date et heure de Bruxelles, aucun service nommé', () => {
  const mail = renderBookingReminder({ locale: 'fr', startsAt: new Date('2026-11-24T09:30:00Z') })
  assert.match(mail.subject, /Maison Triona/)
  assert.match(mail.text, /mardi\u00a024\u00a0novembre/)
  assert.match(mail.text, /10\u00a0h\u00a030/)
  assert.doesNotMatch(`${mail.subject} ${mail.text}`, /concierg|âge|enfant|aide|soins/i)
})

test('rappel de la veille en anglais', () => {
  const mail = renderBookingReminder({ locale: 'en', startsAt: new Date('2026-11-24T09:30:00Z') })
  assert.match(mail.text, /Tuesday\u00a024\u00a0November/)
  assert.match(mail.text, /10:30/)
})
