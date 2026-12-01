import { execFileSync } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import pg from 'pg'

import { ecarts, tabulerJusquAuRetour } from './support/clavier'
import { remettreAZero } from './support/parcours'

// Clavier sur les pages à jeton de la réservation d'appel (story 5.3, mêmes contrôles que
// clavier.spec.ts) : page de réservation, page de gestion, confirmation de l'annulation, page d'un
// appel annulé, FR et EN, au bureau et au téléphone, avec et sans JavaScript ; axe WCAG 2.2 AA sur
// les huit pages (en complément de reservation-parcours.spec.ts, stories 3.10 et 3.11) et reflux à
// 320 px.
// IGNORÉ PAR DÉFAUT sans `RESERVATION_E2E_DATABASE_URL` : base jetable (nom en _test, VIDÉE par le
// test) et serveur dédié du projet `reservation` (voir reservation-parcours.spec.ts). Liens d'accès
// posés directement en base (empreinte seule), comme le ferait le coffre ; réservations faites sans
// JavaScript, données factices.

const BASE = process.env.RESERVATION_E2E_DATABASE_URL
const RACINE = `${resolve(__dirname, '../..')}/`
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']

const VUES = [
  { nom: 'bureau', viewport: { width: 1280, height: 800 } },
  { nom: 'téléphone', viewport: { width: 390, height: 844 } },
] as const

// Base vidée, migrée, rôles posés : par un sous-processus Node (modules du projet).
function preparer(): void {
  const url = (chemin: string) => JSON.stringify(pathToFileURL(`${RACINE}${chemin}`).href)
  const script = `
    import { readFile } from 'node:fs/promises'
    import { fileURLToPath } from 'node:url'
    import pg from 'pg'
    import { migrate } from ${url('src/lib/db/migrate.ts')}
    const base = process.env.BASE
    if (!decodeURIComponent(new URL(base).pathname.slice(1)).endsWith('_test')) {
      throw new Error('Base refusée : le nom doit finir par _test')
    }
    const admin = new pg.Pool({ connectionString: base })
    await admin.query('DROP SCHEMA public CASCADE')
    await admin.query('CREATE SCHEMA public')
    await migrate(admin, fileURLToPath(${url('db/migrations')}))
    for (const role of ['site_public', 'coffre']) {
      await admin.query(await readFile(new URL(\`db/roles/\${role}.sql\`, ${url('')}), 'utf8'))
    }
    await admin.end()
  `
  execFileSync(
    process.execPath,
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', '--input-type=module', '-e', script],
    { cwd: RACINE, env: { ...process.env, BASE } },
  )
}

async function lienDAcces(base: pg.Pool): Promise<string> {
  const jeton = randomBytes(32).toString('base64url')
  await base.query(
    `INSERT INTO booking_tokens (id, token_hash, purpose, created_at, expires_at)
     VALUES ($1, $2, 'access', now(), now() + interval '47 hours')`,
    [randomUUID(), createHash('sha256').update(jeton).digest()],
  )
  return jeton
}

/** Réserve sans JavaScript le premier moment libre ; renvoie le chemin de la page de gestion. */
async function reserver(browser: Browser, jeton: string): Promise<string> {
  const contexte = await browser.newContext({ javaScriptEnabled: false })
  try {
    const page = await contexte.newPage()
    await page.goto(`/fr/contact/appel/${jeton}`)
    await page
      .getByRole('group', { name: 'Les prochains moments libres' })
      .getByRole('radio')
      .first()
      .check()
    await page.getByLabel('Votre nom').fill('Clavier Factice')
    await page.getByLabel('Votre numéro').fill('+32 470 00 00 00')
    await page.getByLabel(/^J’accepte que Maison Triona/).check()
    await page.getByRole('button', { name: 'Convenir de cet appel' }).click()
    await page.waitForURL(/\/fr\/contact\/appel\/gerer\/[A-Za-z0-9_-]{43}$/)
    return new URL(page.url()).pathname
  } finally {
    await contexte.close()
  }
}

async function annuler(browser: Browser, gestion: string): Promise<void> {
  const contexte = await browser.newContext({ javaScriptEnabled: false })
  try {
    const page = await contexte.newPage()
    await page.goto(`${gestion}/annuler`)
    await page.getByRole('button', { name: 'Confirmer l’annulation' }).click()
    await page.waitForURL(/\/gerer\/[A-Za-z0-9_-]{43}$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Votre appel est annulé.')
  } finally {
    await contexte.close()
  }
}

async function controler(page: Page, chemin: string, evitement: string) {
  await page.goto(chemin)
  const { arrets, boucle } = await tabulerJusquAuRetour(page)
  expect(boucle, `${chemin} : retour au premier arrêt`).toBe(true)
  expect(arrets[0]?.nom, chemin).toBe(evitement)
  expect(ecarts(arrets), chemin).toEqual([])
}

test.describe('clavier sur les pages à jeton de la réservation', () => {
  test.skip(
    !BASE,
    'RESERVATION_E2E_DATABASE_URL absente : base et serveur dédiés requis (voir en tête)',
  )
  test.describe.configure({ mode: 'serial', timeout: 240_000 })

  let pages: string[] = []

  test.beforeAll(async ({ browser }) => {
    preparer()
    await remettreAZero()
    const base = new pg.Pool({ connectionString: BASE })
    try {
      const reservation = await lienDAcces(base)
      const gestion = await reserver(browser, await lienDAcces(base))
      const annule = await reserver(browser, await lienDAcces(base))
      await annuler(browser, annule)
      const enAnglais = (chemin: string) => chemin.replace('/fr/', '/en/')
      pages = [
        `/fr/contact/appel/${reservation}`,
        `/en/contact/appel/${reservation}`,
        gestion,
        enAnglais(gestion),
        `${gestion}/annuler`,
        `${enAnglais(gestion)}/annuler`,
        annule,
        enAnglais(annule),
      ]
    } finally {
      await base.end()
    }
  })

  for (const javaScript of [true, false]) {
    for (const vue of VUES) {
      test(`${vue.nom}, JavaScript ${javaScript ? 'actif' : 'coupé'} : réservation, gestion, annulation, appel annulé, FR et EN`, async ({
        browser,
      }) => {
        const contexte = await browser.newContext({
          viewport: vue.viewport,
          javaScriptEnabled: javaScript,
        })
        try {
          const page = await contexte.newPage()
          for (const chemin of pages) {
            await test.step(chemin.replace(/[A-Za-z0-9_-]{43}/, '‹jeton›'), async () => {
              await controler(
                page,
                chemin,
                chemin.startsWith('/en/') ? 'Skip to content' : 'Aller au contenu',
              )
              // axe sur les huit pages (reservation-parcours.spec.ts n'a ni l'annulation en
              // anglais ni la page d'un appel annulé).
              if (javaScript && vue.nom === 'bureau') {
                const axe = await new AxeBuilder({ page }).withTags(TAGS).analyze()
                expect(
                  axe.violations.map(({ id, nodes }) => ({ id, nodes: nodes.length })),
                  chemin,
                ).toEqual([])
              }
              // Reflux (1.4.10) : aucun défilement en largeur à 320 px.
              if (javaScript && vue.nom === 'téléphone') {
                await page.setViewportSize({ width: 320, height: 800 })
                expect(
                  await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
                  chemin,
                ).toBeLessThanOrEqual(0)
                await page.setViewportSize(vue.viewport)
              }
            })
          }
        } finally {
          await contexte.close()
        }
      })
    }
  }

  test('les tabulations n’ont rien écrit en base', async () => {
    const base = new pg.Pool({ connectionString: BASE })
    try {
      const { rows } = await base.query<{ statut: string; n: number }>(
        `SELECT status AS statut, count(*)::int AS n FROM bookings GROUP BY status ORDER BY status`,
      )
      expect(rows).toEqual([
        { statut: 'cancelled_by_guest', n: 1 },
        { statut: 'confirmed', n: 1 },
      ])
    } finally {
      await base.end()
    }
  })
})
