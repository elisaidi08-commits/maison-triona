// node scripts/inp.mjs — INP des pages interactives (story 5.3), sur un build de production lancé.
//   npm run build && npm run start -- --port 3100     (dans un autre terminal)
//   node scripts/inp.mjs
//   INP_URL=http://localhost:3400 node scripts/inp.mjs
// Pages à jeton (réservation, gestion) : seulement si leurs chemins sont donnés, sur un serveur
// branché sur une base de test (projet Playwright `reservation`) :
//   INP_RESERVATION_URL=http://localhost:3200 INP_BOOKING=/fr/contact/appel/<jeton> \
//     INP_MANAGE=/fr/contact/appel/gerer/<jeton> node scripts/inp.mjs
// Méthode : Chromium de Playwright, PerformanceObserver de type `event` (Event Timing, seuil de
// 16 ms, le plus bas permis) posé avant le chargement ; vraies entrées (toucher au téléphone,
// clic au bureau, clavier) ; pour chaque interaction, la plus longue durée de ses événements (délai
// d'entrée + traitement + affichage suivant), comme l'INP. Téléphone : 412 × 823, processeur ralenti
// quatre fois (comme Lighthouse mobile) ; bureau : 1350 × 940, sans ralentissement. Seuil : 200 ms
// (docs/architecture.md §8). Code de sortie 1 si une interaction le dépasse. Une interaction sous
// 16 ms n'est pas rapportée par le navigateur : « < 16 ms ».
import { chromium } from '@playwright/test'

const BASE_URL = process.env.INP_URL ?? 'http://localhost:3100'
const RESERVATION_URL = process.env.INP_RESERVATION_URL ?? BASE_URL
const THRESHOLD = 200

const MOBILE = {
  viewport: { width: 412, height: 823 },
  deviceScaleFactor: 1.75,
  isMobile: true,
  hasTouch: true,
}
const DESKTOP = { viewport: { width: 1350, height: 940 } }

function observe() {
  window.__interactions = new Map()
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries()) {
      if (!entry.interactionId) continue
      const previous = window.__interactions.get(entry.interactionId)
      if (!previous || entry.duration > previous.duration) {
        window.__interactions.set(entry.interactionId, {
          duration: entry.duration,
          name: entry.name,
        })
      }
    }
  }).observe({ type: 'event', durationThreshold: 16, buffered: true })
}

// `press` : toucher au téléphone, clic au bureau.
const press = (page, mobile, locator) => (mobile ? locator.tap() : locator.click())

const SCENARIOS = [
  {
    name: 'Menu mobile : ouvrir, puis Échap',
    path: '/fr/faq',
    forms: ['mobile'],
    async run(page, mobile) {
      await press(page, mobile, page.locator('header summary'))
      await page.waitForTimeout(300)
      await page.keyboard.press('Escape')
    },
  },
  {
    name: 'Entrée par besoin : choix d’un service (lien)',
    path: '/fr',
    forms: ['mobile', 'desktop'],
    async run(page, mobile) {
      const choice = page.locator('main a[href="/fr/services/grand-age"]').first()
      await choice.scrollIntoViewIfNeeded()
      await page.waitForTimeout(300)
      await press(page, mobile, choice)
      await page.waitForURL('**/fr/services/grand-age')
    },
  },
  {
    name: 'Formulaire en étapes : besoin, Continuer, erreurs, choix au clavier',
    path: '/fr/contact',
    forms: ['mobile', 'desktop'],
    async run(page, mobile) {
      await press(page, mobile, page.locator('label[for="contact-besoin-enfants"]'))
      await press(page, mobile, page.getByRole('button', { name: 'Continuer', exact: true }))
      await page.waitForTimeout(300)
      // Étape suivante sans réponse : résumé d'erreurs focalisé ; puis un choix au clavier.
      await press(page, mobile, page.getByRole('button', { name: 'Continuer', exact: true }))
      await page.waitForTimeout(300)
      await page.keyboard.press('Tab')
      await page.keyboard.press('Space')
    },
  },
  {
    name: 'FAQ : ouvrir une question (<details>)',
    path: '/fr/faq',
    forms: ['mobile', 'desktop'],
    async run(page, mobile) {
      const summary = page.locator('main details summary').first()
      await summary.scrollIntoViewIfNeeded()
      await press(page, mobile, summary)
    },
  },
  {
    name: 'Suggestion de langue : fermer',
    path: '/fr/la-maison',
    forms: ['mobile', 'desktop'],
    async run(page, mobile) {
      await press(page, mobile, page.getByRole('button', { name: 'Close' }))
    },
  },
  {
    name: 'Services : bouton pause des vidéos',
    path: '/fr/services',
    forms: ['desktop'],
    async run(page, mobile) {
      const pause = page.getByRole('button', { name: /vidéo/ }).first()
      await pause.waitFor()
      await press(page, mobile, pause)
    },
  },
]

if (process.env.INP_BOOKING) {
  SCENARIOS.push({
    name: 'Réservation : choix d’un créneau, saisie du nom',
    base: RESERVATION_URL,
    path: process.env.INP_BOOKING,
    forms: ['mobile', 'desktop'],
    async run(page, mobile) {
      const slot = page.locator('input[name="creneau"]').first()
      await press(page, mobile, page.locator(`label[for="${await slot.getAttribute('id')}"]`))
      await press(page, mobile, page.getByLabel('Votre nom'))
      await page.keyboard.type('Ab', { delay: 50 })
    },
  })
}
if (process.env.INP_MANAGE) {
  SCENARIOS.push({
    name: 'Gestion : choix d’un autre moment, Déplacer sans choix',
    base: RESERVATION_URL,
    path: process.env.INP_MANAGE,
    forms: ['mobile', 'desktop'],
    async run(page, mobile) {
      // Sans choix : le résumé d'erreurs s'affiche (réponse du serveur), puis un moment choisi.
      await press(page, mobile, page.getByRole('button', { name: 'Déplacer l’appel' }))
      await page.locator('#deplacer-erreurs').waitFor()
      const slot = page.locator('#deplacer-creneau input[type="radio"]').first()
      await press(page, mobile, page.locator(`label[for="${await slot.getAttribute('id')}"]`))
    },
  })
}

const browser = await chromium.launch()
const rows = []
let failed = false
try {
  for (const scenario of SCENARIOS) {
    for (const form of scenario.forms) {
      const mobile = form === 'mobile'
      const context = await browser.newContext({
        ...(mobile ? MOBILE : DESKTOP),
        locale: 'en-US',
        baseURL: scenario.base ?? BASE_URL,
      })
      const page = await context.newPage()
      await page.addInitScript(observe)
      if (mobile) {
        const cdp = await context.newCDPSession(page)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 })
      }
      await page.goto(scenario.path, { waitUntil: 'load' })
      await page.waitForTimeout(1000)
      await scenario.run(page, mobile)
      await page.waitForTimeout(1000)
      const interactions = await page.evaluate(() => [...window.__interactions.values()])
      const worst = interactions.reduce((max, entry) => Math.max(max, entry.duration), 0)
      const slowest = interactions.find((entry) => entry.duration === worst)
      if (worst > THRESHOLD) failed = true
      rows.push({
        scénario: scenario.name,
        form,
        interactions: interactions.length,
        inp: worst > 0 ? `${Math.round(worst)} ms` : '< 16 ms',
        événement: slowest?.name ?? '—',
      })
      await context.close()
    }
  }
} finally {
  await browser.close()
}

console.table(rows)
if (failed) {
  console.error(`inp : au moins une interaction dépasse ${THRESHOLD} ms.`)
  process.exit(1)
}
console.log(`inp : toutes les interactions sont sous ${THRESHOLD} ms.`)
