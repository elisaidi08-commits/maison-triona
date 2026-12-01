import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { smsACat, smsPropose } from '../../src/lib/booking/options.ts'

// Case SMS de la réservation (stories 3.10 et 3.12) : proposée seulement si l'option est ouverte et
// si le SMS et la clé serveur sont configurés.

const ENVOI = {
  SEVEN_API_KEY: 'cle-factice',
  SMS_SENDER: 'Triona',
  KMS_KEY_ID: '11111111-2222-4333-8444-555555555555',
  KMS_SECRET_KEY: 'secret-factice',
}

describe('option SMS de la réservation', () => {
  it('n’est proposée que si BOOKING_SMS_OPT_IN vaut « true »', () => {
    assert.equal(smsPropose({}), false)
    for (const valeur of ['', 'false', '1', 'oui', 'TRUE ', 'yes']) {
      assert.equal(smsPropose({ ...ENVOI, BOOKING_SMS_OPT_IN: valeur }), false, valeur)
    }
    assert.equal(smsPropose({ ...ENVOI, BOOKING_SMS_OPT_IN: 'true' }), true)
    assert.equal(smsPropose({ ...ENVOI, BOOKING_SMS_OPT_IN: ' true ' }), true)
  })

  it('reste masquée sans SMS ou sans clé serveur configurés, ou si la configuration est invalide', () => {
    const sansSms = { ...ENVOI, SEVEN_API_KEY: undefined }
    const sansCle = { ...ENVOI, KMS_SECRET_KEY: undefined }
    assert.equal(smsPropose({ BOOKING_SMS_OPT_IN: 'true' }), false)
    assert.equal(smsPropose({ ...sansSms, BOOKING_SMS_OPT_IN: 'true' }), false)
    assert.equal(smsPropose({ ...sansCle, BOOKING_SMS_OPT_IN: 'true' }), false)
    assert.equal(
      smsPropose({ ...ENVOI, KMS_KEY_ID: 'pas-un-uuid', BOOKING_SMS_OPT_IN: 'true' }),
      false,
    )
  })
})

describe('SMS à Cat (options de la 3.13, D84)', () => {
  it('n’est programmé qu’avec la configuration SMS et un numéro de Cat valide', () => {
    const sms = { SEVEN_API_KEY: 'cle-factice', SMS_SENDER: 'Triona' }
    assert.equal(smsACat({}), false)
    assert.equal(smsACat(sms), false)
    assert.equal(smsACat({ CAT_SMS_TO: '+32499000000' }), false)
    assert.equal(smsACat({ ...sms, CAT_SMS_TO: '0499 00 00 00' }), false)
    assert.equal(smsACat({ ...sms, CAT_SMS_TO: '+32499000000' }), true)
  })
})
