import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { bookingInvitation, INVITATION_TEXTS } from '../../src/lib/email/booking-invitation.ts'

const lire = (langue: string) =>
  JSON.parse(readFileSync(new URL(`../../messages/${langue}.json`, import.meta.url), 'utf8'))
    .Booking.ics

test('les textes de l’invitation restent ceux de messages/*.json', () => {
  for (const langue of ['fr', 'en'] as const) {
    assert.deepEqual(INVITATION_TEXTS[langue], lire(langue))
  }
})

test('invitation jointe : REQUEST puis CANCEL, même UID, séquence de la base', () => {
  const base = {
    bookingId: '0b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a',
    start: new Date('2026-12-08T09:30:00Z'),
    end: new Date('2026-12-08T10:00:00Z'),
    locale: 'fr' as const,
    attendee: 'personne@exemple.test',
    now: new Date('2026-12-01T12:00:00Z'),
  }
  const invitation = bookingInvitation({ ...base, sequence: 0, method: 'REQUEST' })
  assert.equal(invitation.type, 'text/calendar')
  assert.equal(invitation.name, 'appel.ics')
  const ics = Buffer.from(invitation.content, 'base64').toString('utf8')
  assert.match(ics, /METHOD:REQUEST/)
  assert.match(ics, /UID:0b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a-guest@maisontriona\.com/)
  const annulation = Buffer.from(
    bookingInvitation({ ...base, sequence: 2, method: 'CANCEL' }).content,
    'base64',
  ).toString('utf8')
  assert.match(annulation, /METHOD:CANCEL/)
  assert.match(annulation, /SEQUENCE:2/)
  assert.match(annulation, /STATUS:CANCELLED/)
})
