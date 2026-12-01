// Messages programmés d'un appel (story 3.12, décisions 2 et 3 du plan) : e-mail la veille à 17 h
// (heure de Bruxelles), SMS de confirmation tout de suite et SMS deux heures avant si la personne
// l'a choisi. Un message dont l'heure est passée n'est pas programmé. Fonction pure.
import { addDays, zonedParts, zonedTimeToUtc } from './zoned-time.ts'

export type ReminderTemplate =
  'booking_reminder_email' | 'booking_sms_confirmation' | 'booking_sms_reminder'

export interface PlannedMessage {
  template: ReminderTemplate
  sendAt: Date
}

const ZONE = 'Europe/Brussels'
const EVE_HOUR = '17:00'
const SMS_BEFORE_MS = 2 * 60 * 60 * 1000

export function planReminders(input: {
  startsAt: Date
  now: Date
  sms: boolean
}): PlannedMessage[] {
  const { startsAt, now, sms } = input
  const plan: PlannedMessage[] = []
  if (sms) plan.push({ template: 'booking_sms_confirmation', sendAt: now })
  const eve = zonedTimeToUtc(addDays(zonedParts(startsAt, ZONE).date, -1), EVE_HOUR, ZONE)
  if (eve > now) plan.push({ template: 'booking_reminder_email', sendAt: eve })
  const smsAt = new Date(startsAt.getTime() - SMS_BEFORE_MS)
  if (sms && smsAt > now) plan.push({ template: 'booking_sms_reminder', sendAt: smsAt })
  return plan
}
