import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

// WCAG 2.2 AA (CLAUDE.md § Accessibilité). La liste s'allonge à chaque story, FR et EN dès la story 1.4.
const PAGES = [
  '/fr',
  '/en',
  '/fr/la-maison',
  '/en/the-house',
  '/fr/contact',
  '/en/contact',
  '/fr/contact/merci',
  '/en/contact/merci',
  '/fr/contact/appel',
  '/en/contact/call',
  '/fr/contact/appel/envoye',
  '/en/contact/call/sent',
  '/fr/faq',
  '/en/faq',
  '/fr/comment-ca-se-passe',
  '/en/how-it-works',
  '/fr/comment-ca-se-passe/langage-simple',
  '/en/how-it-works/easy-read',
  '/fr/notre-independance',
  '/en/our-independence',
  '/fr/accessibilite',
  '/en/accessibility',
  '/fr/services',
  '/en/services',
  '/fr/services/conciergerie',
  '/fr/services/grand-age',
  '/fr/services/enfants',
  '/en/services/concierge',
  '/en/services/childcare',
  '/fr/territoires',
  '/en/where-we-work',
  '/en/services/later-life',
  '/fr/mentions-legales',
  '/en/legal-notice',
  '/fr/confidentialite',
  '/en/privacy',
  '/fr/demo',
  '/en/demo',
  '/fr/adresse-inconnue',
  // Lien de réservation qui ne vaut plus (sans base, tout lien est refusé ; story 5.3).
  `/fr/contact/appel/${'A'.repeat(43)}`,
  `/en/contact/appel/${'A'.repeat(43)}`,
  `/fr/contact/appel/gerer/${'A'.repeat(43)}`,
]
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

for (const path of PAGES) {
  test(`axe : ${path}`, async ({ page }) => {
    await page.goto(path)
    // État final de la page : on la parcourt pour que les fondus (image des services de l'accueil,
    // 1 s) soient finis ; axe ne mesure pas un état transitoire.
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
        window.scrollTo({ top: y, behavior: 'instant' })
        await new Promise((resolve) => setTimeout(resolve, 40))
      }
      window.scrollTo({ top: 0, behavior: 'instant' })
    })
    await page.waitForTimeout(1000)
    const results = await new AxeBuilder({ page }).withTags(TAGS).analyze()
    expect(
      results.violations.map(({ id, help, nodes }) => ({ id, help, nodes: nodes.length })),
    ).toEqual([])
  })
}
