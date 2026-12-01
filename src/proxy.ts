import createMiddleware from 'next-intl/middleware'
import { NextResponse } from 'next/server'
import type { NextRequest } from 'next/server'

import { routing } from './i18n/routing'
import { estDeploye } from './lib/deploiement'
import {
  cheminDemandeMalForme,
  creerNonce,
  cspCoffre,
  estCheminCoffre,
  estCheminLecture,
  PAGE_INTROUVABLE,
} from './lib/coffre/securite'

// Site public : préfixe de langue (/ → /fr) et chemins localisés, sans détection ni cookie
// (routing.ts). Coffre (/coffre, story 3.2 C et D) : hors de next-intl ; CSP à nonce, neuve à chaque
// requête, posée sur la requête (Next y lit le nonce de ses scripts) et sur la réponse. Les autres
// en-têtes du coffre (noindex, no-store…) sont dans next.config.ts.

const intl = createMiddleware(routing)
const dev = process.env.NODE_ENV === 'development'
// `upgrade-insecure-requests` : sur tout déploiement, et dès que la page est servie en https (repli
// si l'environnement n'est pas lisible dans la fonction du proxy). Jamais sur `next start` en http.
const deploye = estDeploye()

export default function proxy(request: NextRequest) {
  if (!estCheminCoffre(request.nextUrl.pathname)) return intl(request)

  const chemin = request.nextUrl.pathname
  const https = request.nextUrl.protocol === 'https:'
  const csp = cspCoffre(creerNonce(), {
    dev,
    deploye: deploye || https,
    wasm: estCheminLecture(chemin),
  })
  const entetes = new Headers(request.headers)
  entetes.set('Content-Security-Policy', csp)
  // Adresse de demande mal formée (story 3.2 D) : un vrai 404, décidé ici, avant tout rendu (avec
  // Cache Components, un notFound() de la page partirait en 200). Rien n'est lu, aucune session.
  if (cheminDemandeMalForme(chemin)) {
    return new Response(PAGE_INTROUVABLE, {
      status: 404,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy': csp,
        'Cache-Control': 'no-store',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    })
  }
  const reponse = NextResponse.next({ request: { headers: entetes } })
  reponse.headers.set('Content-Security-Policy', csp)
  return reponse
}

// Second motif : tout /coffre, y compris une adresse avec un point (`/coffre/x.y`), que le premier
// écarte ; elle reçoit aussi la CSP du coffre.
export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)', '/coffre/:path*'],
}
