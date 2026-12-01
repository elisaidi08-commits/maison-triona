import type { Page } from '@playwright/test'

// Tabulation complète d'une page et contrôles de chaque arrêt (story 5.3), partagés par
// clavier.spec.ts (pages sans base) et clavier-reservation-parcours.spec.ts (pages à jeton).

const MAX_ARRETS = 200

export type Arret = {
  id: string
  nom: string
  zone: number
  avant: boolean
  tabindex: number
  contour: string
  visible: boolean
  largeur: number
  hauteur: number
  enLigne: boolean
}

export async function stabiliser(page: Page) {
  // Défilement doux (M12) : attendre que la page ne bouge plus. Relevé depuis Node, par lectures
  // synchrones : sans JavaScript, les minuteries de la page ne se déclenchent pas.
  let last = -1
  let still = 0
  for (let index = 0; index < 40 && still < 3; index++) {
    const y = await page.evaluate(() => scrollY)
    still = y === last ? still + 1 : 0
    last = y
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

/** L'élément qui a le focus, décrit pour les contrôles ; `null` si personne (corps du document). */
export async function decrireFocus(page: Page, precedent: string | null): Promise<Arret | null> {
  return page.evaluate((precedent) => {
    const element = document.activeElement as HTMLElement | null
    if (!element || element === document.body || element === document.documentElement) return null
    if (!element.dataset.qaArret) element.dataset.qaArret = crypto.randomUUID()
    const avant =
      precedent === null
        ? true
        : (() => {
            const autre = document.querySelector(`[data-qa-arret="${precedent}"]`)
            return (
              autre === null ||
              Boolean(autre.compareDocumentPosition(element) & Node.DOCUMENT_POSITION_FOLLOWING)
            )
          })()
    // Zone : lien d'évitement, en-tête, contenu, pied de page, puis ce qui suit (suggestion de
    // langue, barre mobile). L'ordre ne doit jamais revenir en arrière.
    const zone = element.matches('a[href="#contenu"]')
      ? 0
      : element.closest('body > header')
        ? 1
        : element.closest('main')
          ? 2
          : element.closest('body > footer')
            ? 3
            : 4
    const boite = element.getBoundingClientRect()
    // Bouton radio ou case : la cible est la ligne entière (son label).
    const label =
      element instanceof HTMLInputElement && ['radio', 'checkbox'].includes(element.type)
        ? (element.labels?.[0] ?? null)
        : null
    const cible = (label ?? element).getBoundingClientRect()
    const style = getComputedStyle(element)
    const points: [number, number][] = [
      [boite.left + boite.width / 2, boite.top + boite.height / 2],
      [boite.left + 2, boite.top + 2],
      [boite.right - 2, boite.bottom - 2],
    ]
    // Un champ haut (zone de message) n'est amené qu'en partie à l'écran par le navigateur : un point
    // hors de la fenêtre ne compte pas, mais au moins un point doit y être, et aucun point à l'écran
    // ne doit être recouvert par un autre élément (2.4.11).
    const dansLaFenetre = points.filter(
      ([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight,
    )
    const visible =
      dansLaFenetre.length > 0 &&
      dansLaFenetre.every(([x, y]) => {
        const dessus = document.elementFromPoint(x, y)
        return (
          dessus !== null &&
          (dessus === element || element.contains(dessus) || (label?.contains(dessus) ?? false))
        )
      })
    // Lien dans une phrase (exception « inline » du critère 2.5.8).
    const enLigne = style.display === 'inline' && element.closest('p, li, dd, td') !== null
    return {
      id: element.dataset.qaArret,
      nom: (element.getAttribute('aria-label') ?? element.textContent ?? element.tagName)
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 60),
      zone,
      avant,
      tabindex: Number(element.getAttribute('tabindex') ?? 0),
      contour: `${style.outlineStyle} ${style.outlineWidth}`,
      visible,
      largeur: Math.round(cible.width),
      hauteur: Math.round(cible.height),
      enLigne,
    }
  }, precedent)
}

/** Tabulation depuis le haut de la page jusqu'au retour au premier arrêt. */
export async function tabulerJusquAuRetour(
  page: Page,
): Promise<{ arrets: Arret[]; boucle: boolean }> {
  const arrets: Arret[] = []
  for (let index = 0; index < MAX_ARRETS; index++) {
    await page.keyboard.press('Tab')
    await stabiliser(page)
    const arret = await decrireFocus(page, arrets.at(-1)?.id ?? null)
    if (arret === null) continue
    if (arrets.length > 0 && arret.id === arrets[0]!.id) return { arrets, boucle: true }
    arrets.push(arret)
  }
  return { arrets, boucle: false }
}

/** Contrôles communs à chaque arrêt ; renvoie la liste des écarts (vide si tout va bien). */
export function ecarts(arrets: Arret[]): string[] {
  const liste: string[] = []
  let zone = 0
  for (const [index, arret] of arrets.entries()) {
    const nom = `n° ${index + 1} « ${arret.nom} »`
    if (arret.tabindex > 0) liste.push(`${nom} : tabindex positif`)
    if (index > 0 && !arret.avant) liste.push(`${nom} : revient en arrière dans le document`)
    if (arret.zone < zone) liste.push(`${nom} : zone ${arret.zone} après la zone ${zone}`)
    zone = Math.max(zone, arret.zone)
    if (!/^solid (3|[4-9])(\.\d+)?px$/.test(arret.contour)) {
      liste.push(`${nom} : anneau « ${arret.contour} »`)
    }
    if (!arret.visible) liste.push(`${nom} : focus masqué`)
    if (!arret.enLigne && (arret.largeur < 48 || arret.hauteur < 48)) {
      liste.push(`${nom} : cible de ${arret.largeur} × ${arret.hauteur} px`)
    }
  }
  return liste
}
