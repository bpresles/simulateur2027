import { describe, expect, it, vi } from 'vitest'
import {
  clamp,
  createNormalSampler,
  quantile,
  sampleDirichlet3,
  sampleGamma,
  sampleTriangular,
} from './sampling'

const sequence = (values: number[]) => {
  let index = 0
  return vi.fn(() => values[index++]!)
}

describe('primitives d’échantillonnage partagées', () => {
  it('borne les nombres et interpole les quantiles, y compris aux limites', () => {
    expect(clamp(-1, 0, 1)).toBe(0)
    expect(clamp(2, 0, 1)).toBe(1)
    expect(quantile([], 0.5)).toBe(0)
    expect(quantile([4], 0.5)).toBe(4)
    expect(quantile([0, 10], 0.5)).toBe(5)
    expect(quantile([0, 10], -1)).toBe(0)
    expect(quantile([0, 10], 2)).toBe(10)
  })

  it('évalue les deux branches de la triangulaire et ses dégénérescences', () => {
    expect(sampleTriangular(2, 2, 2, 0.5)).toBe(2)
    expect(sampleTriangular(0, 10, 2, 0.1)).toBeCloseTo(Math.sqrt(0.1 * 10 * 2))
    expect(sampleTriangular(0, 10, 2, 0.9)).toBeCloseTo(10 - Math.sqrt(0.1 * 10 * 8))
    expect(sampleTriangular(0, 10, -5, 0)).toBe(0)
    expect(sampleTriangular(0, 10, 15, 0.9)).toBeCloseTo(Math.sqrt(0.9 * 10 * 10))
  })

  it('rejette les tirages normaux invalides et réutilise la seconde valeur sans consommer le RNG', () => {
    const rng = sequence([0.5, 0.5, 0.999, 0, 0.75, 0.25, 0.75, 0.25])
    const nextNormal = createNormalSampler(rng)
    const first = nextNormal()
    expect(first).toBeCloseTo(0.5 * Math.sqrt(-2 * Math.log(0.5) / 0.5), 12)
    expect(rng).toHaveBeenCalledTimes(6)
    expect(nextNormal()).toBeCloseTo(-first, 12)
    expect(rng).toHaveBeenCalledTimes(6)
    nextNormal()
    expect(rng).toHaveBeenCalledTimes(8)
  })

  it('gère alpha non positif et la récursion gamma pour alpha < 1', () => {
    const rng = sequence([0.25, 0.5])
    const nextNormal = vi.fn(() => 0)
    expect(sampleGamma(0, rng, nextNormal)).toBe(0)
    expect(sampleGamma(0.5, rng, nextNormal)).toBeCloseTo((1.5 - 1 / 3) * 0.25 ** 2, 12)
    expect(rng).toHaveBeenCalledTimes(2)
  })

  it('rééchantillonne une normale jusqu’à obtenir v > 0 dans le gamma', () => {
    const rng = vi.fn(() => 0.5)
    const nextNormal = sequence([-10, 0])
    expect(sampleGamma(1, rng, nextNormal)).toBeCloseTo(2 / 3, 12)
    expect(nextNormal).toHaveBeenCalledTimes(2)
  })

  it('utilise le second critère gamma puis répète le tirage après un double rejet', () => {
    const d = 2 / 3
    const v = (1 + 1 / Math.sqrt(9 * d)) ** 3
    expect(sampleGamma(1, vi.fn(() => 0.97), vi.fn(() => 1))).toBeCloseTo(d * v, 12)

    const rng = sequence([0.999, 0.5])
    const nextNormal = sequence([1, 0])
    expect(sampleGamma(1, rng, nextNormal)).toBeCloseTo(d, 12)
    expect(rng).toHaveBeenCalledTimes(2)
    expect(nextNormal).toHaveBeenCalledTimes(2)
  })

  it('revient aux parts initiales si le Dirichlet dégénère', () => {
    const rng = vi.fn(() => 0.5)
    const nextNormal = vi.fn(() => 0)
    expect(sampleDirichlet3(0.00001, 0.00002, 0, 40, rng, nextNormal)).toEqual([0.00001 / 100, 0.00002 / 100])
    expect(rng).not.toHaveBeenCalled()
  })

  it('normalise un Dirichlet non dégénéré avec chacune des composantes à zéro', () => {
    const rng = vi.fn(() => 0.5)
    const nextNormal = vi.fn(() => 0)
    expect(sampleDirichlet3(0, 50, 50, 40, rng, nextNormal)).toEqual([0, 0.5])
    expect(sampleDirichlet3(50, 0, 50, 40, rng, nextNormal)).toEqual([0.5, 0])
  })
})
