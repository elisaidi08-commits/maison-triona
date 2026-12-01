// Messages INTERNES à Cat autour des appels (options de la story 3.13, D84 ; spec §3.3) : nouvel
// appel, appel déplacé, appel annulé, récapitulatif du matin. Toujours sans nom (D06) : un jour, une
// heure, un lien vers le coffre (qui demande sa connexion). Sujets neutres (TEM garde le sujet).
// Textes internes : français seulement, en texte brut, en constantes, comme `templates.ts`.
// Imports relatifs seulement : testé par node --test.
import { libelleHeure, libelleJour } from '../booking/display.ts'
import { zonedParts } from '../booking/zoned-time.ts'
import type { RenderedEmail } from './templates.ts'

const ZONE = 'Europe/Brussels'
// Espace insécable (U+00A0) : avant « : », et dans la date et l'heure.
const NBSP = ' '
const insecable = (texte: string) => texte.replace(/ /g, NBSP)
const HTTPS = /^https:\/\/[^\s]+$/

export type CatCallKind = 'new' | 'moved' | 'cancelled_by_guest' | 'cancelled_by_house'

function quand(startsAt: Date): { jour: string; heure: string } {
  if (!(startsAt instanceof Date) || Number.isNaN(startsAt.getTime())) {
    throw new RangeError('Date invalide.')
  }
  const { date, time } = zonedParts(startsAt, ZONE)
  const jour = libelleJour(date, 'fr')
  return {
    jour: insecable(jour.charAt(0).toLowerCase() + jour.slice(1)),
    heure: insecable(libelleHeure(time, 'fr')),
  }
}

function lien(url: string): string {
  if (!HTTPS.test(url)) throw new RangeError('Lien invalide.')
  return url
}

const SUJETS: Record<CatCallKind, string> = {
  new: 'Nouvel appel · Maison Triona',
  moved: 'Appel déplacé · Maison Triona',
  cancelled_by_guest: 'Appel annulé · Maison Triona',
  cancelled_by_house: 'Appel annulé · Maison Triona',
}

export function renderCatCall(input: {
  kind: CatCallKind
  startsAt: Date
  /** Page de l'appel dans le coffre. */
  callUrl: string
}): RenderedEmail {
  const { jour, heure } = quand(input.startsAt)
  const premiere = {
    new: `Un appel est réservé pour le ${jour} à ${heure} (heure de Bruxelles).`,
    moved: `Un appel est déplacé au ${jour} à ${heure} (heure de Bruxelles).`,
    cancelled_by_guest: `L’appel du ${jour} à ${heure} (heure de Bruxelles) est annulé par la personne.`,
    cancelled_by_house: `L’appel du ${jour} à ${heure} (heure de Bruxelles) est annulé par la maison.`,
  }[input.kind]
  return {
    subject: SUJETS[input.kind],
    text: [premiere, '', `L’appel dans le coffre${NBSP}:`, lien(input.callUrl)].join('\n'),
  }
}

export function renderCatRecap(input: {
  starts: readonly Date[]
  /** Agenda des appels dans le coffre. */
  agendaUrl: string
}): RenderedEmail {
  if (input.starts.length === 0) throw new RangeError('Aucun appel.')
  const heures = [...input.starts]
    .sort((a, b) => a.getTime() - b.getTime())
    .map((start) => quand(start).heure)
  return {
    subject: 'Vos appels du jour · Maison Triona',
    text: [
      heures.length === 1
        ? `Votre appel du jour${NBSP}: ${heures[0]} (heure de Bruxelles).`
        : `Vos appels du jour${NBSP}: ${heures.join(', ')} (heure de Bruxelles).`,
      '',
      `L’agenda dans le coffre${NBSP}:`,
      lien(input.agendaUrl),
    ].join('\n'),
  }
}
