// Dates françaises lues dans les sources externes : jour calendaire valide, nom de mois.

/** Date ISO d'un jour donné (mois de 0 à 11), ou undefined si ce jour n'existe pas. */
export function isoDate(year: number, month: number, day: number): string | undefined {
  const d = new Date(Date.UTC(year, month, day))
  return d.getUTCFullYear() === year && d.getUTCMonth() === month && d.getUTCDate() === day
    ? d.toISOString().slice(0, 10)
    : undefined
}

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const MONTHS = ['jan', 'fev', 'mar', 'avr', 'mai', 'juin', 'juil', 'aou', 'sep', 'oct', 'nov', 'dec']
/** Numéro du mois (0 à 11) d'un nom de mois, éventuellement abrégé (« sept. »), sinon -1. */
export const month = (name: string) => {
  const m = fold(name).replace(/\./g, '')
  return MONTHS.findIndex((p) => m.startsWith(p))
}
