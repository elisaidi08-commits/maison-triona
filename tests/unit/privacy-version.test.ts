import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, it } from 'node:test'

import { PRIVACY_ANCHORS, PRIVACY_POLICY_VERSION, privacyHref } from '../../src/lib/privacy.ts'

// Version de la politique de confidentialité enregistrée avec chaque demande (preuve du
// consentement, migration 0002). Garde-fou : si le texte de la politique (`Privacy`, FR et EN)
// change, ce test échoue tant que PRIVACY_POLICY_VERSION et l'empreinte ci-dessous ne sont pas
// mises à jour ensemble.

const lire = (langue: string) =>
  (
    JSON.parse(readFileSync(new URL(`../../messages/${langue}.json`, import.meta.url), 'utf8')) as {
      Privacy: unknown
    }
  ).Privacy

const EMPREINTES: Record<string, string> = {
  '2026-11-18': 'b178f13d77d1d90e8e4b57e4b06ce3c5790d8badf480ce40632a6c37cc41f807',
  // Réservation d'appel (story 3.10) : la politique ne décrit que ce qui existe (ni e-mail, ni SMS,
  // ni agenda Google pour les appels).
  '2026-11-19': '23e8ca2001bcc658bdf252a3e7bf771ff6993f92847d2633314a36e00bb5430b',
  // Demande de lien (story 3.9) : l'adresse e-mail, son empreinte et le fournisseur d'envoi.
  '2026-11-20': 'd2652a7f307185c59e2e15a6c9afa7db1a2c631bd6a172e11cdb940ddae40e4d',
  // Suites de la demande de lien (D72) : plus de confirmation promise au visiteur (D69), la limite
  // de l'e-mail d'accès saisi par un autre, une phrase française restée de la 3.10 retirée.
  '2026-11-20.2': '88116d4b97b351b235d00051a00e059be98db2f18fe4514a30574b67e3327905',
  // Mesure d'audience (story 5.2) : aucun script de Plausible, notre serveur transmet la page vue
  // avec l'adresse IP et le navigateur.
  '2026-11-20.3': '1f7e60f507840814168a04022465b17bafe25e59ea39617c9ede9eb4c4752191',
  // Changement d'hébergeur (D83) : Netlify au lieu de Vercel, fonctions aux États-Unis.
  '2026-12-01': 'b077d46abf426f307eef1edaf01afefbc2f1308a621ada4b7dd2018b99ba37ae',
  // Appel (3.11, 3.12, 3.12 C) : adresse gardée chiffrée par la clé serveur, lien de gestion,
  // e-mails et SMS à la personne (seven), conservation après une annulation (D78, D81), limites.
  '2026-12-01.2': 'cf9388017254d6e5d0bd9af085da2f4d85a02069ad2855f914547f391b4ea30d',
  // Limites : recoupement possible dans les statistiques avec peu de visiteurs (risque n° 12, D85).
  '2026-12-01.3': 'bebaa48bef6cc0bf46271ea18e3eb8efdd4849de4f5864f0b377a17637b3f25c',
  // Appel : la maison note l'heure de l'appel dans son agenda, sans nom ni coordonnées (3.13, D84, D85).
  '2026-12-01.4': '5aeb0f434dd956be6590fadfb3256e0768f43fd5c2ce02b40193c34ce6f36d2f',
}

describe('PRIVACY_POLICY_VERSION', () => {
  it('suit le texte publié de la politique de confidentialité', () => {
    const empreinte = createHash('sha256')
      .update(JSON.stringify([lire('fr'), lire('en')]))
      .digest('hex')
    assert.equal(
      empreinte,
      EMPREINTES[PRIVACY_POLICY_VERSION],
      'Politique modifiée : nouvelle PRIVACY_POLICY_VERSION (src/lib/privacy.ts) et son empreinte ici',
    )
  })

  it('tient dans la colonne privacy_version (1 à 40 caractères)', () => {
    assert.match(PRIVACY_POLICY_VERSION, /^[A-Za-z0-9.-]{1,40}$/)
  })
})

// Les formulaires renvoient à leur section de la politique : l'ancre doit exister dans la langue de
// la page (D72 : `#demande` et `#appel` n'existaient pas en anglais).
describe('ancres de la politique', () => {
  it('existent en FR et en EN, et le lien suit la langue', () => {
    for (const langue of ['fr', 'en'] as const) {
      const ids = (lire(langue) as { sections: { id: string }[] }).sections.map((s) => s.id)
      for (const ancres of Object.values(PRIVACY_ANCHORS)) {
        assert.ok(ids.includes(ancres[langue]), `${langue} : #${ancres[langue]}`)
      }
    }
    assert.equal(privacyHref('demande', 'fr'), '/fr/confidentialite#demande')
    assert.equal(privacyHref('demande', 'en'), '/en/privacy#enquiry')
    assert.equal(privacyHref('appel', 'fr'), '/fr/confidentialite#appel')
    assert.equal(privacyHref('appel', 'en'), '/en/privacy#call')
  })
})
