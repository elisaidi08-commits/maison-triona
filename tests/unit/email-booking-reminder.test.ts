import assert from 'node:assert/strict'
import test from 'node:test'
import { renderBookingReminder } from '../../src/lib/email/booking-reminder.ts'

test('rappel de la veille en français : date et heure de Bruxelles, aucun service nommé', () => {
  const mail = renderBookingReminder({ locale: 'fr', startsAt: new Date('2026-11-24T09:30:00Z') })
  assert.match(mail.subject, /Maison Triona/)
  assert.match(mail.text, /mardi 24 novembre/)
  assert.match(mail.text, /10 h 30/)
  assert.doesNotMatch(`${mail.subject} ${mail.text}`, /concierg|âge|enfant|aide|soins/i)
})

test('rappel de la veille en anglais', () => {
  const mail = renderBookingReminder({ locale: 'en', startsAt: new Date('2026-11-24T09:30:00Z') })
  assert.match(mail.text, /Tuesday 24 November/)
  assert.match(mail.text, /10:30/)
})
