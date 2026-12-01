import localFont from 'next/font/local'

// Police du site, auto-hébergée par next/font (aucune requête du navigateur vers un tiers).
// D79 : Inter seule, titres compris, pour une typographie plus épurée et plus sobre (Sady, 01/12/2026).
// Police variable réduite aux graisses 400 à 600 et au latin du français par scripts/polices-kit.py,
// axe de taille optique gardé (14 à 32) : le navigateur prend le dessin « texte » pour le corps et le
// dessin « Display » pour les titres (font-optical-sizing: auto). 36 ko préchargés, pour un budget de
// 80 ko. Licence OFL dans src/fonts/. Repli Arial ajusté pour limiter le décalage au chargement.
// Kits précédents gardés dans src/fonts/ pour revenir en arrière (Plus Jakarta Sans D76, Garamond D50).
export const fontText = localFont({
  src: '../fonts/inter.woff2',
  weight: '400 600',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: 'Arial',
  variable: '--font-text-face',
})
