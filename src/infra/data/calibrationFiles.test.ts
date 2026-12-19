import { describe, expect, it } from 'vitest'
import comparisonJson from '../../data/candidacy-weights-comparison.json'
import { parseCandidacyWeightsComparison } from './calibrationFiles'

describe('parseCandidacyWeightsComparison', () => {
  it('accepte le JSON de comparaison versionné', () => {
    expect(parseCandidacyWeightsComparison(comparisonJson)).toEqual(comparisonJson)
  })

  it('refuse un nombre de tirages invalide', () => {
    const invalid = structuredClone(comparisonJson)
    invalid.iterations = 0
    expect(() => parseCandidacyWeightsComparison(invalid)).toThrow()
  })

  it('refuse une variante sans poids', () => {
    const invalid = structuredClone(comparisonJson)
    invalid.variants.uniform.weights = []
    expect(() => parseCandidacyWeightsComparison(invalid)).toThrow()
  })

  it('refuse une probabilité hors de [0 ; 100]', () => {
    const invalid = structuredClone(comparisonJson)
    invalid.variants.current.candidates.lepen!.winProb = 101
    expect(() => parseCandidacyWeightsComparison(invalid)).toThrow()
  })
})
