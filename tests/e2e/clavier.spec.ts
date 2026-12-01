import { expect, test } from '@playwright/test'

import { decrireFocus, ecarts, tabulerJusquAuRetour, type Arret } from './support/clavier'

// Clavier page par page (story 5.3 ; WCAG 2.1.1, 2.1.2, 2.4.1, 2.4.3, 2.4.7, 2.4.11, 2.5.8 ;
// CLAUDE.md § Accessibilité). Sur chaque page publique, FR et EN, au bureau (1280 × 800) et au
// téléphone (390 × 844) : tabulation complète jusqu'au retour au premier arrêt (aucun piège), lien
// d'évitement en premier et qui mène au contenu, ordre logique (en-tête, contenu, pied de page, sans
// retour en arrière ni `tabindex` positif), anneau de focus de 3 px sur chaque arrêt, jamais masqué
// (2.4.11), cibles d'au moins 48 × 48 px (exigence du projet ; un lien dans une phrase en est
// exempté, comme dans le critère 2.5.8). Playwright navigue en anglais : sur une page française, la
// suggestion de langue est affichée, le cas le plus contraignant pour le bas de l'écran.
// Les pages à jeton (réservation, gestion, annulation) sont dans clavier-reservation-parcours.spec.ts
// (projet `reservation`, avec base) ; ici, sans base, le lien de réservation n'est jamais valable.

const JETON_INCONNU = 'A'.repeat(43)

// Pages publiques de la suite axe (tests/a11y/pages.spec.ts), hors démo, plus le lien de
// réservation qui ne vaut plus et la 404, FR et EN.
const PAGES = [
  '/fr',
  '/en',
  '/fr/services',
  '/en/services',
  '/fr/services/conciergerie',
  '/en/services/concierge',
  '/fr/services/grand-age',
  '/en/services/later-life',
  '/fr/services/enfants',
  '/en/services/childcare',
  '/fr/la-maison',
  '/en/the-house',
  '/fr/territoires',
  '/en/where-we-work',
  '/fr/faq',
  '/en/faq',
  '/fr/comment-ca-se-passe',
  '/en/how-it-works',
  '/fr/comment-ca-se-passe/langage-simple',
  '/en/how-it-works/easy-read',
  '/fr/notre-independance',
  '/en/our-independence',
  '/fr/contact',
  '/en/contact',
  '/fr/contact/merci',
  '/en/contact/merci',
  '/fr/contact/appel',
  '/en/contact/call',
  '/fr/contact/appel/envoye',
  '/en/contact/call/sent',
  '/fr/mentions-legales',
  '/en/legal-notice',
  '/fr/confidentialite',
  '/en/privacy',
  '/fr/accessibilite',
  '/en/accessibility',
  `/fr/contact/appel/${JETON_INCONNU}`,
  `/en/contact/appel/${JETON_INCONNU}`,
  '/fr/adresse-inconnue',
  '/en/unknown-address',
]

const VUES = [
  { nom: 'bureau', viewport: { width: 1280, height: 800 } },
  { nom: 'téléphone', viewport: { width: 390, height: 844 } },
] as const

const EVITEMENT = { fr: 'Aller au contenu', en: 'Skip to content' } as const

for (const vue of VUES) {
  test.describe(`clavier, ${vue.nom}`, () => {
    test.use({ viewport: vue.viewport })

    for (const chemin of PAGES) {
      test(`${chemin} : tabulation complète, sans piège ni focus masqué`, async ({ page }) => {
        await page.goto(chemin)
        const { arrets, boucle } = await tabulerJusquAuRetour(page)
        expect(boucle, 'la tabulation revient au premier arrêt').toBe(true)
        expect(arrets.length).toBeGreaterThan(0)
        // La 404 globale est servie sans en-tête ni lien d'évitement (global-not-found.tsx).
        const quatreCentQuatre = /adresse-inconnue|unknown-address/.test(chemin)
        if (!quatreCentQuatre) {
          const langue = chemin.startsWith('/en') ? 'en' : 'fr'
          expect(arrets[0]!.nom).toBe(EVITEMENT[langue])
        }
        expect(ecarts(arrets)).toEqual([])
      })
    }
  })
}

test.describe('lien d’évitement', () => {
  for (const chemin of ['/fr', '/en/faq', '/fr/contact', '/en/services/later-life']) {
    test(`${chemin} : il mène au contenu, et la tabulation reprend dans le contenu`, async ({
      page,
    }) => {
      await page.goto(chemin)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Enter')
      await expect(page.locator('#contenu')).toBeFocused()
      await page.keyboard.press('Tab')
      expect(
        await page.evaluate(() => document.activeElement?.closest('main') !== null),
        'premier arrêt après le lien d’évitement dans <main>',
      ).toBe(true)
    })
  }
})

// Sans JavaScript : tout reste atteignable et visible, et le menu mobile (<details>) s'ouvre et se
// ferme au clavier. Sans JavaScript, le reste de la page n'est pas rendu inerte quand le menu est
// ouvert : le contrôle s'arrête au dernier lien du menu.
test.describe('clavier sans JavaScript', () => {
  test.use({ javaScriptEnabled: false })

  for (const vue of VUES) {
    for (const chemin of ['/fr', '/en/contact', '/fr/faq', '/en/services', '/fr/territoires']) {
      test(`${vue.nom}, ${chemin} : tabulation complète`, async ({ page }) => {
        await page.setViewportSize(vue.viewport)
        await page.goto(chemin)
        const { arrets, boucle } = await tabulerJusquAuRetour(page)
        expect(boucle).toBe(true)
        expect(ecarts(arrets)).toEqual([])
      })
    }
  }

  test('téléphone : le menu s’ouvre et se ferme au clavier, ses liens ont le focus visible', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/fr/faq')
    const menu = page.locator('header summary')
    await menu.focus()
    await page.keyboard.press('Enter')
    const nav = page.locator('header details[open]')
    await expect(nav).toHaveCount(1)
    const liens = nav.locator('a')
    const nombre = await liens.count()
    expect(nombre).toBeGreaterThan(0)
    const arrets: Arret[] = []
    for (let index = 0; index < nombre; index++) {
      await page.keyboard.press('Tab')
      const arret = await decrireFocus(page, arrets.at(-1)?.id ?? null)
      expect(arret).not.toBeNull()
      arrets.push(arret!)
    }
    expect(ecarts(arrets)).toEqual([])
    await menu.focus()
    await page.keyboard.press('Enter')
    await expect(nav).toHaveCount(0)
  })
})
