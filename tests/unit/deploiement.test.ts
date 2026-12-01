import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import {
  adresseApercu,
  deploiement,
  estDeploye,
  estHoteTechnique,
  estProduction,
  verifierDeploiementAuBuild,
} from '../../src/lib/deploiement.ts'

// Détection du déploiement (D83) : Netlify et Vercel, et dans le doute, déployé (jamais un repli de
// développement sur un serveur en ligne).

describe('deploiement', () => {
  it('poste local et CI : aucun marqueur d’hébergeur', () => {
    assert.equal(deploiement({}), null)
    assert.equal(deploiement({ NODE_ENV: 'production', CI: 'true' }), null)
    assert.equal(estDeploye({}), false)
    assert.equal(estProduction({}), false)
  })

  it('Vercel : VERCEL_ENV', () => {
    assert.equal(deploiement({ VERCEL_ENV: 'production' }), 'production')
    assert.equal(deploiement({ VERCEL_ENV: 'preview' }), 'preview')
    assert.equal(deploiement({ VERCEL_ENV: 'development' }), 'preview')
  })

  it('Netlify à l’exécution : DEPLOY_ENV posée par contexte', () => {
    assert.equal(deploiement({ DEPLOY_ENV: 'production', SITE_ID: 'x' }), 'production')
    assert.equal(deploiement({ DEPLOY_ENV: 'preview', SITE_ID: 'x' }), 'preview')
    // Valeur inconnue : aperçu, jamais production.
    assert.equal(deploiement({ DEPLOY_ENV: 'prod' }), 'preview')
  })

  it('Netlify au build : CONTEXT', () => {
    assert.equal(deploiement({ NETLIFY: 'true', CONTEXT: 'production' }), 'production')
    assert.equal(deploiement({ NETLIFY: 'true', CONTEXT: 'deploy-preview' }), 'preview')
    assert.equal(deploiement({ NETLIFY: 'true', CONTEXT: 'branch-deploy' }), 'preview')
    // DEPLOY_ENV l'emporte sur CONTEXT.
    assert.equal(deploiement({ CONTEXT: 'production', DEPLOY_ENV: 'preview' }), 'preview')
  })

  it('Netlify sans DEPLOY_ENV à l’exécution : aperçu (déployé, jamais local)', () => {
    assert.equal(deploiement({ SITE_ID: 'abc', URL: 'https://maisontriona.com' }), 'preview')
    assert.equal(deploiement({ NETLIFY: 'true' }), 'preview')
    assert.equal(estDeploye({ SITE_ID: 'abc' }), true)
    assert.equal(estProduction({ SITE_ID: 'abc' }), false)
  })

  it('valeurs vides ou blanches ignorées', () => {
    assert.equal(deploiement({ VERCEL_ENV: '  ', DEPLOY_ENV: '', SITE_ID: ' ' }), null)
  })
})

describe('adresseApercu', () => {
  it('Vercel : VERCEL_URL en https', () => {
    assert.equal(
      adresseApercu({ VERCEL_ENV: 'preview', VERCEL_URL: 'mt-abc.vercel.app' }),
      'https://mt-abc.vercel.app',
    )
  })

  it('Netlify : DEPLOY_PRIME_URL, sans barre finale', () => {
    assert.equal(
      adresseApercu({ CONTEXT: 'deploy-preview', DEPLOY_PRIME_URL: 'https://p--mt.netlify.app/' }),
      'https://p--mt.netlify.app',
    )
  })

  it('jamais en production ni en local', () => {
    assert.equal(adresseApercu({ VERCEL_ENV: 'production', VERCEL_URL: 'x.vercel.app' }), undefined)
    assert.equal(adresseApercu({ DEPLOY_PRIME_URL: 'https://x.netlify.app' }), undefined)
  })
})

describe('estHoteTechnique', () => {
  it('vercel.app et netlify.app, pas le domaine', () => {
    assert.equal(estHoteTechnique('maison-triona.vercel.app'), true)
    assert.equal(estHoteTechnique('maison-triona.netlify.app'), true)
    assert.equal(estHoteTechnique('maisontriona.com'), false)
  })
})

describe('verifierDeploiementAuBuild', () => {
  it('build Netlify de production sans DEPLOY_ENV=production : échec', () => {
    assert.throws(() => verifierDeploiementAuBuild({ NETLIFY: 'true', CONTEXT: 'production' }))
    assert.throws(() =>
      verifierDeploiementAuBuild({ CONTEXT: 'production', DEPLOY_ENV: 'preview' }),
    )
  })

  it('passe avec DEPLOY_ENV=production, sur un aperçu, en local et sur Vercel', () => {
    verifierDeploiementAuBuild({ CONTEXT: 'production', DEPLOY_ENV: 'production' })
    verifierDeploiementAuBuild({ CONTEXT: 'deploy-preview' })
    verifierDeploiementAuBuild({})
    verifierDeploiementAuBuild({ VERCEL_ENV: 'production' })
  })
})
