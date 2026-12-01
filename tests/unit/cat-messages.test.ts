import assert from 'node:assert/strict'
import test from 'node:test'
import { recapDay } from '../../src/lib/booking/recap.ts'
import { renderCatCall, renderCatRecap } from '../../src/lib/email/cat-messages.ts'

const APPEL = 'https://maisontriona.com/coffre/appels/0b3f6f1e-9a1c-4c7e-8d2a-1f2e3d4c5b6a'
const DEBUT = new Date('2026-11-24T09:30:00Z')

test('messages à Cat : sujet neutre, jour, heure, lien vers le coffre, aucun nom', () => {
  for (const kind of ['new', 'moved', 'cancelled_by_guest', 'cancelled_by_house'] as const) {
    const mail = renderCatCall({ kind, startsAt: DEBUT, callUrl: APPEL })
    assert.match(mail.subject, /· Maison Triona$/)
    assert.match(mail.text, /mardi 24 novembre/)
    assert.match(mail.text, /10 h 30/)
    assert.ok(mail.text.includes(APPEL))
  }
  assert.match(
    renderCatCall({ kind: 'new', startsAt: DEBUT, callUrl: APPEL }).subject,
    /^Nouvel appel/,
  )
  assert.throws(
    () => renderCatCall({ kind: 'new', startsAt: DEBUT, callUrl: 'http://x' }),
    RangeError,
  )
})

test('récapitulatif : heures dans l’ordre, jamais vide', () => {
  const mail = renderCatRecap({
    starts: [new Date('2026-11-24T15:00:00Z'), DEBUT],
    agendaUrl: 'https://maisontriona.com/coffre/appels',
  })
  assert.match(mail.text, /10 h 30, 16 h/)
  const seul = renderCatRecap({
    starts: [DEBUT],
    agendaUrl: 'https://maisontriona.com/coffre/appels',
  })
  assert.match(seul.text, /^Votre appel du jour\u00a0: 10\u00a0h\u00a030 \(heure de Bruxelles\)\./)
  assert.throws(() => renderCatRecap({ starts: [], agendaUrl: 'https://x.test' }), RangeError)
})

test('récapitulatif dû du lundi au vendredi, de 8 h à midi, heure de Bruxelles', () => {
  assert.equal(recapDay(new Date('2026-11-24T07:00:00Z')), '2026-11-24') // mardi 8 h (hiver)
  assert.equal(recapDay(new Date('2026-11-24T06:59:00Z')), null) // 7 h 59
  assert.equal(recapDay(new Date('2026-11-24T11:00:00Z')), null) // midi
  assert.equal(recapDay(new Date('2026-11-28T09:00:00Z')), null) // samedi
  assert.equal(recapDay(new Date('2027-06-15T06:00:00Z')), '2027-06-15') // mardi 8 h (été)
})
