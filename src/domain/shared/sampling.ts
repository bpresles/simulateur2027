/** Primitives stochastiques et statistiques partagées, sans état global ni effet de bord. */

export const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

/** Générateur normal standard (Marsaglia polar, met en cache la seconde valeur). */
export function createNormalSampler(rng: () => number): () => number {
  let spare: number | null = null
  return () => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    let u: number
    let v: number
    let s: number
    do {
      u = rng() * 2 - 1
      v = rng() * 2 - 1
      s = u * u + v * v
    } while (s >= 1 || s === 0)
    const mul = Math.sqrt((-2 * Math.log(s)) / s)
    spare = v * mul
    return u * mul
  }
}

/** Tirage Gamma(alpha, 1) par Marsaglia & Tsang (2000). */
export function sampleGamma(alpha: number, rng: () => number, nextNormal: () => number): number {
  if (alpha <= 0) return 0
  if (alpha < 1) {
    const u = Math.max(1e-12, rng())
    return sampleGamma(alpha + 1, rng, nextNormal) * u ** (1 / alpha)
  }
  const d = alpha - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  while (true) {
    let x = nextNormal()
    let v = 1 + c * x
    while (v <= 0) {
      x = nextNormal()
      v = 1 + c * x
    }
    v = v * v * v
    const u = rng()
    if (u < 1 - 0.0331 * x * x * x * x) return d * v
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v
  }
}

/** Deux premières parts d'un tirage Dirichlet à trois composantes, exprimées en pourcentages. */
export function sampleDirichlet3(
  p1: number,
  p2: number,
  p3: number,
  kappa: number,
  rng: () => number,
  nextNormal: () => number,
): [number, number] {
  const g1 = p1 > 1e-4 ? sampleGamma((p1 / 100) * kappa, rng, nextNormal) : 0
  const g2 = p2 > 1e-4 ? sampleGamma((p2 / 100) * kappa, rng, nextNormal) : 0
  const g3 = p3 > 1e-4 ? sampleGamma((p3 / 100) * kappa, rng, nextNormal) : 0
  const total = g1 + g2 + g3
  if (total <= 0) return [p1 / 100, p2 / 100]
  return [g1 / total, g2 / total]
}

export function sampleTriangular(min: number, max: number, mode: number, u: number): number {
  if (max <= min) return min
  const m = clamp(mode, min, max)
  const fc = (m - min) / (max - min)
  if (u < fc) return min + Math.sqrt(u * (max - min) * (m - min))
  return max - Math.sqrt((1 - u) * (max - min) * (max - m))
}

/** Quantile linéaire sur une entrée déjà triée ; 0 pour un échantillon vide. */
export function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0
  const pos = clamp(q, 0, 1) * (sorted.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  if (lo === hi) return sorted[lo]!
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo)
}
