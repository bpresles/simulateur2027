// Sérialisation stable des tests de référence (golden master) : clés triées, nombres arrondis à
// 10 chiffres significatifs (tolère un réordonnancement flottant sans laisser passer un vrai changement),
// longs tableaux de nombres résumés par des statistiques.

/** Au-delà de cette longueur, un tableau de nombres est remplacé par ses statistiques (garde chaque fichier léger). */
export const MAX_NUMBERS_PER_ARRAY = 1000

const SIGNIFICANT_DIGITS = 10
const QUANTILES = [0.01, 0.1, 0.25, 0.5, 0.75, 0.9, 0.99] as const

const round = (x: number): number | string => {
  if (Number.isNaN(x)) return 'NaN'
  if (!Number.isFinite(x)) return x > 0 ? 'Infinity' : '-Infinity'
  return Number(x.toPrecision(SIGNIFICANT_DIGITS))
}

function summarize(values: ArrayLike<number>) {
  const sorted = Array.from(values).sort((a, b) => a - b)
  const quantile = (q: number) => sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))]!
  return {
    '__résumé__': `tableau de ${sorted.length} nombres, remplacé par ses statistiques`,
    length: sorted.length,
    sum: round(sorted.reduce((s, x) => s + x, 0)),
    min: round(sorted[0]!),
    max: round(sorted[sorted.length - 1]!),
    quantiles: Object.fromEntries(QUANTILES.map((q) => [`p${Math.round(q * 100)}`, round(quantile(q))])),
  }
}

const isNumberArray = (v: unknown[]): v is number[] => v.every((x) => typeof x === 'number')

/** Objets non plats ramenés à une forme JSON : Map, Set et tableaux typés. */
function flatten(value: object): unknown {
  if (value instanceof Map) return Object.fromEntries([...value.entries()].map(([k, v]) => [String(k), v]))
  if (value instanceof Set) return [...value]
  if (ArrayBuffer.isView(value)) return Array.from(value as unknown as ArrayLike<number>)
  return value
}

function canonicalArray(value: unknown[]): unknown {
  if (value.length > MAX_NUMBERS_PER_ARRAY && isNumberArray(value)) return summarize(value)
  return value.map((v) => (v === undefined ? null : canonical(v)))
}

const byKey = ([a]: [string, unknown], [b]: [string, unknown]) => (a < b ? -1 : a > b ? 1 : 0)

function canonicalObject(value: Record<string, unknown>): unknown {
  const entries = Object.entries(value)
    .filter(([, v]) => v !== undefined && typeof v !== 'function')
    .sort(byKey)
  return Object.fromEntries(entries.map(([k, v]) => [k, canonical(v)]))
}

/** Valeur canonique : objets aux clés triées, nombres arrondis, `undefined` omis, Map/Set/tableaux typés convertis. */
export function canonical(value: unknown): unknown {
  if (typeof value === 'number') return round(value)
  if (value === null || typeof value !== 'object') return value
  const flat = flatten(value)
  return Array.isArray(flat) ? canonicalArray(flat) : canonicalObject(flat as Record<string, unknown>)
}

/** JSON lisible et stable, terminé par un saut de ligne. */
export function serialize(value: unknown): string {
  return `${JSON.stringify(canonical(value), null, 2)}\n`
}
