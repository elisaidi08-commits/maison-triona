import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { describe, it } from 'node:test'

import { HORS_TACHES_PLANIFIEES, redirectionsHotesTechniques } from '../../src/lib/redirections.ts'

// Redirection des adresses vercel.app et netlify.app vers le domaine (308, à l'ouverture, D83) :
// jamais sur les tâches planifiées, appelées sans suivre de redirection. La source est compilée par Next
// lui-même (`buildCustomRoute`, l'expression écrite dans routes-manifest.json), et la destination
// par `prepareDestination`, comme au moment de répondre.

const require = createRequire(import.meta.url)
const { buildCustomRoute } = require('next/dist/lib/build-custom-route.js') as {
  buildCustomRoute: (
    type: 'redirect',
    route: { source: string; destination: string; permanent: boolean },
    restricted: string[],
  ) => { regex: string; statusCode: number }
}
const { getPathMatch } = require('next/dist/shared/lib/router/utils/path-match.js') as {
  getPathMatch: (
    source: string,
    options: { removeUnnamedParams: boolean; strict: boolean },
  ) => (pathname: string) => Record<string, string> | false
}
const { prepareDestination } =
  require('next/dist/shared/lib/router/utils/prepare-destination.js') as {
    prepareDestination: (args: {
      appendParamsToQuery: boolean
      destination: string
      params: Record<string, string>
      query: Record<string, string>
    }) => { newUrl: string; parsedDestination: { hostname?: string; protocol?: string } }
  }

const DOMAINE = 'https://maisontriona.com'

function seule(): { source: string; destination: string; permanent: boolean } {
  const redirections = redirectionsHotesTechniques({ ouvert: true, siteUrl: `${DOMAINE}/` })
  assert.equal(redirections.length, 2)
  const [redirection] = redirections
  assert.ok(redirection)
  return redirection
}

describe('redirection des adresses vercel.app et netlify.app', () => {
  it('inactive avant l’ouverture, sans domaine, ou vers une adresse technique', () => {
    assert.deepEqual(redirectionsHotesTechniques({ ouvert: false, siteUrl: DOMAINE }), [])
    assert.deepEqual(redirectionsHotesTechniques({ ouvert: true, siteUrl: undefined }), [])
    assert.deepEqual(redirectionsHotesTechniques({ ouvert: true, siteUrl: '  ' }), [])
    assert.deepEqual(
      redirectionsHotesTechniques({ ouvert: true, siteUrl: 'https://maison-triona.vercel.app' }),
      [],
    )
    assert.deepEqual(
      redirectionsHotesTechniques({ ouvert: true, siteUrl: 'https://maison-triona.netlify.app' }),
      [],
    )
  })

  it('308 vers le domaine, seulement pour un hôte vercel.app ou netlify.app', () => {
    const redirection = seule()
    assert.equal(redirection.source, HORS_TACHES_PLANIFIEES)
    assert.equal(redirection.permanent, true)
    const hotes = redirectionsHotesTechniques({ ouvert: true, siteUrl: DOMAINE }).map((r) => r.has)
    assert.deepEqual(hotes, [
      [{ type: 'host', value: '.*\\.vercel\\.app' }],
      [{ type: 'host', value: '.*\\.netlify\\.app' }],
    ])
    assert.equal(buildCustomRoute('redirect', redirection, ['/_next']).statusCode, 308)
  })

  it('jamais sur les tâches planifiées', () => {
    const regex = new RegExp(buildCustomRoute('redirect', seule(), ['/_next']).regex)
    for (const chemin of ['/api/cron/retention', '/api/cron/envoi']) {
      assert.equal(regex.test(chemin), false, chemin)
    }
    for (const chemin of [
      '/',
      '/fr',
      '/en/contact',
      '/fr/contact/merci',
      '/coffre',
      '/api/autre',
    ]) {
      assert.equal(regex.test(chemin), true, chemin)
    }
  })

  it('garde le chemin vers le domaine', () => {
    const redirection = seule()
    const correspondance = getPathMatch(redirection.source, {
      removeUnnamedParams: true,
      strict: true,
    })
    for (const chemin of ['/', '/fr/contact/merci']) {
      const params = correspondance(chemin)
      assert.ok(params, chemin)
      const { newUrl, parsedDestination } = prepareDestination({
        appendParamsToQuery: false,
        destination: redirection.destination,
        params,
        query: {},
      })
      assert.equal(newUrl, chemin)
      assert.equal(parsedDestination.hostname, 'maisontriona.com')
    }
  })
})
