import { expect, test, type Page } from '@playwright/test'

// Reflux, zoom, mouvement réduit et pause des vidéos sur toutes les pages publiques (story 5.3 ;
// WCAG 1.4.4, 1.4.10, 2.2.2, 2.3.3 ; CLAUDE.md § Accessibilité) :
// - aucun défilement en largeur à 320 px de large (reflux) ni à 1280 × 800 zoomé à 200 %
//   (640 × 400 px CSS) ;
// - `prefers-reduced-motion: reduce` : version statique complète (aucun texte laissé invisible par
//   une révélation, aucune animation qui tourne, aucune vidéo demandée ni en lecture) ;
// - au bureau, toute vidéo en boucle ou de plus de 5 s a son bouton pause nommé et visible.
// Le lien de réservation qui ne vaut plus (sans base) et la 404 sont inclus ; les pages à jeton
// valables le sont dans clavier-reservation-parcours.spec.ts pour le clavier.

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
  `/fr/contact/appel/${'A'.repeat(43)}`,
  '/fr/adresse-inconnue',
]

/** Parcourt la page de haut en bas (révélations, vidéos chargées à l'approche), puis remonte. */
async function parcourir(page: Page) {
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight / 2) {
      window.scrollTo({ top: y, behavior: 'instant' })
      await new Promise((resolve) => setTimeout(resolve, 40))
    }
    window.scrollTo({ top: 0, behavior: 'instant' })
  })
}

const debordement = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)

for (const chemin of PAGES) {
  test.describe(chemin, () => {
    for (const [largeur, hauteur, cas] of [
      [320, 800, 'reflux à 320 px'],
      [640, 400, 'zoom 200 % sur 1280 × 800'],
    ] as const) {
      test(`${cas} : aucun défilement en largeur`, async ({ page }) => {
        await page.setViewportSize({ width: largeur, height: hauteur })
        await page.goto(chemin)
        await parcourir(page)
        expect(await debordement(page)).toBeLessThanOrEqual(0)
      })
    }

    test('mouvement réduit : tout le texte est visible, rien ne bouge, aucune vidéo', async ({
      page,
    }) => {
      const videos: string[] = []
      page.on('request', (requete) => {
        if (/\.(mp4|webm)(\?|$)/.test(requete.url())) videos.push(requete.url())
      })
      await page.emulateMedia({ reducedMotion: 'reduce' })
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.goto(chemin)
      await parcourir(page)
      await page.waitForTimeout(500)
      const constat = await page.evaluate(() => {
        // Opacité effective : produit des opacités de l'élément et de ses parents.
        const opacite = (element: Element | null): number => {
          let valeur = 1
          for (let node = element; node; node = node.parentElement) {
            valeur *= Number(getComputedStyle(node).opacity)
          }
          return valeur
        }
        const invisibles = [...document.querySelectorAll('main :is(h1, h2, h3, p, li, a, button)')]
          .filter((element) => (element as HTMLElement).offsetParent !== null)
          .filter((element) => element.textContent?.trim())
          .filter((element) => opacite(element) < 0.99)
          .map((element) => element.textContent!.trim().slice(0, 40))
        const enCours = document
          .getAnimations()
          .filter((animation) => animation.playState === 'running')
          .map((animation) => (animation as CSSAnimation).animationName ?? animation.id)
        // Les <video> de l'immersion des services restent dans la page, vides et à l'arrêt.
        const lecture = [...document.querySelectorAll('video')].filter(
          (video) => !video.paused && !video.ended,
        ).length
        return { invisibles, enCours, lecture }
      })
      expect(constat).toEqual({ invisibles: [], enCours: [], lecture: 0 })
      expect(videos).toEqual([])
    })

    test('bureau : toute vidéo en boucle ou de plus de 5 s a son bouton pause visible', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 1280, height: 800 })
      await page.goto(chemin)
      await parcourir(page)
      await page.waitForTimeout(500)
      // WCAG 2.2.2 : pause exigée pour une vidéo en boucle ou de plus de 5 s. L'ouverture des portes
      // de l'accueil (V10, 5 s, jouée une fois, OuverturePortes.tsx) en est dispensée.
      const exigees = await page.evaluate(
        () =>
          [...document.querySelectorAll('video')].filter(
            (video) => video.loop || !(video.duration <= 5.05),
          ).length,
      )
      if (exigees === 0) return
      const pause = page.getByRole('button', { name: /vidéo|video/i })
      await expect(pause.first()).toBeVisible()
      expect(await pause.count()).toBeGreaterThan(0)
    })
  })
}
