import assert from 'node:assert/strict'
import test from 'node:test'
import { planReminders } from '../../src/lib/booking/reminders.ts'

test('appel mardi 24/11 à 10 h 30 (hiver), réservé le samedi : trois messages', () => {
  const startsAt = new Date('2026-11-24T09:30:00Z')
  const now = new Date('2026-11-21T12:00:00Z')
  assert.deepEqual(planReminders({ startsAt, now, sms: true }), [
    { template: 'booking_sms_confirmation', sendAt: now },
    { template: 'booking_reminder_email', sendAt: new Date('2026-11-23T16:00:00Z') },
    { template: 'booking_sms_reminder', sendAt: new Date('2026-11-24T07:30:00Z') },
  ])
})

test('sans SMS : l’e-mail de la veille seulement', () => {
  const plan = planReminders({
    startsAt: new Date('2026-11-24T09:30:00Z'),
    now: new Date('2026-11-21T12:00:00Z'),
    sms: false,
  })
  assert.deepEqual(
    plan.map((p) => p.template),
    ['booking_reminder_email'],
  )
})

test('heure d’été : la veille à 17 h de Bruxelles vaut 15 h UTC', () => {
  const plan = planReminders({
    startsAt: new Date('2027-06-15T08:00:00Z'),
    now: new Date('2027-06-01T08:00:00Z'),
    sms: false,
  })
  assert.deepEqual(plan[0], {
    template: 'booking_reminder_email',
    sendAt: new Date('2027-06-14T15:00:00Z'),
  })
})

test('réservé après 17 h la veille : pas d’e-mail de veille, SMS deux heures avant', () => {
  const plan = planReminders({
    startsAt: new Date('2026-11-24T09:30:00Z'),
    now: new Date('2026-11-23T18:00:00Z'),
    sms: true,
  })
  assert.deepEqual(
    plan.map((p) => p.template),
    ['booking_sms_confirmation', 'booking_sms_reminder'],
  )
})

test('réservé moins de deux heures avant : la confirmation seule', () => {
  const plan = planReminders({
    startsAt: new Date('2026-11-24T09:30:00Z'),
    now: new Date('2026-11-24T08:00:00Z'),
    sms: true,
  })
  assert.deepEqual(
    plan.map((p) => p.template),
    ['booking_sms_confirmation'],
  )
})

test('passage à l’heure d’hiver : appel le lundi 26/10/2026 à 9 h, veille le dimanche à 17 h', () => {
  const plan = planReminders({
    startsAt: new Date('2026-10-26T08:00:00Z'),
    now: new Date('2026-10-20T08:00:00Z'),
    sms: false,
  })
  assert.deepEqual(plan[0], {
    template: 'booking_reminder_email',
    sendAt: new Date('2026-10-25T16:00:00Z'),
  })
})
