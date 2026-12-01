import localFont from 'next/font/local'

// Polices du site, auto-hébergées par next/font (aucune requête du navigateur vers un tiers).
// D79 : la typographie de la maquette Figma, Plus Jakarta Sans pour les titres et Manrope pour le
// texte (Sady, 01/12/2026). Polices variables réduites aux graisses 400 à 500 et au latin du français
// par scripts/polices-kit.py : 15 ko + 19,5 ko préchargés, pour un budget de 80 ko. Licences OFL dans
// src/fonts/. Repli Arial ajusté pour limiter le décalage au chargement. Kits précédents gardés dans
// src/fonts/ pour revenir en arrière (Inter pour le texte, D76 ; kit Garamond, D50).

// Titres, nom et cachet : Plus Jakarta Sans, Regular et Medium.
export const fontDisplay = localFont({
  src: '../fonts/plus-jakarta-sans.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: 'Arial',
  variable: '--font-display-face',
})

// Texte, libellés et navigation : Manrope, Regular et Medium.
export const fontText = localFont({
  src: '../fonts/manrope.woff2',
  weight: '400 500',
  style: 'normal',
  display: 'swap',
  adjustFontFallback: 'Arial',
  variable: '--font-text-face',
})
