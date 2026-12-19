// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import comparison from '../../data/candidacy-weights-comparison.json'
import { CandidacyWeightsComparison } from './CandidacyWeightsComparison'

vi.mock('../../composition/web', () => ({
  simulationData: {
    polls: {
      candidates: [
        { id: 'lepen', name: 'Marine Le Pen' },
        { id: 'melenchon', name: 'Jean-Luc Mélenchon' },
        { id: 'lisnard', name: 'David Lisnard' },
        { id: 'philippe', name: 'Édouard Philippe' },
      ],
      otherCandidates: [],
    },
    transfers: { profiles: [] },
  },
}))

describe('CandidacyWeightsComparison', () => {
  it('publie les probabilités actuelles, uniformes et le duel affiché', () => {
    const { container } = render(<CandidacyWeightsComparison comparison={comparison} />)
    const text = container.textContent

    expect(text).toContain('Poids des scénarios de candidatures : actuels contre uniformes')
    expect(text).toContain(comparison.description)
    expect(text).toContain('Marine Le Pen')
    expect(text).toContain('Jean-Luc Mélenchon')
    expect(text).toContain('32,85')
    expect(text).toContain('36,00')
    expect(text).toContain('49,40')
    expect(text).toContain('47,80')
    expect(text).toContain('scripts/evaluate-candidacy-weights.ts')
  })
})
