import { expect, test } from '@playwright/test'
import { estProduction } from '../../src/lib/deploiement'

// Socle : redirection vers /fr, aucune requête tierce, aucun cookie, noindex hors production.
test('/ mène à /fr, sans requête tierce ni cookie', async ({ page, context, baseURL }) => {
  const origin = new URL(baseURL ?? '').origin
  const external: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if ((url.protocol === 'http:' || url.protocol === 'https:') && url.origin !== origin) {
      external.push(request.url())
    }
  })

  const response = await page.goto('/')
  expect(response?.status()).toBe(200)
  await expect(page).toHaveURL(/\/fr$/)
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await page.waitForLoadState('networkidle')

  expect(external).toEqual([])
  expect(await context.cookies()).toEqual([])
})

test('le site reste en noindex tant que SITE_INDEXABLE ne vaut pas « true »', async ({ page }) => {
  test.skip(process.env.SITE_INDEXABLE === 'true', 'build indexable')
  await page.goto('/fr')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
})

test('le banc d’essai /fr/demo répond et n’est jamais indexé', async ({ page }) => {
  const response = await page.goto('/fr/demo')
  expect(response?.status()).toBe(200)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Tokens et typographie')
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/)
})

test('une adresse inconnue répond 404 avec la page bilingue', async ({ page }) => {
  for (const path of ['/fr/adresse-inconnue', '/en/unknown-page']) {
    const response = await page.goto(path)
    expect(response?.status()).toBe(404)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Cette page n’existe pas.')
    await expect(page.getByRole('link', { name: /Back to the home page/ })).toHaveAttribute(
      'href',
      '/en',
    )
  }
})

// La 404 est servie telle quelle (global-not-found) : son texte est dans le HTML, sans JavaScript.
test('la 404 se lit sans JavaScript', async ({ request }) => {
  const response = await request.get('/fr/services/adresse-inconnue')
  expect(response.status()).toBe(404)
  expect(await response.text()).toContain('Cette page n’existe pas.')
})

test('hors production, chaque réponse porte X-Robots-Tag noindex', async ({ request }) => {
  test.skip(estProduction(), 'production')
  for (const path of ['/fr', '/en/the-house', '/fr/demo']) {
    const response = await request.get(path)
    expect(response.headers()['x-robots-tag']).toContain('noindex')
  }
})
