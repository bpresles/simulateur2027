import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { SimulationData } from '../../domain/shared/types'
import { reproduceReferenceElection } from '../../domain/validation/secondRoundReproduction'
import type { PartialReproductionResult } from '../../domain/validation/secondRoundReproduction'
import { referenceMatricesMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { ReproduceSecondRound } from './ReproduceSecondRound'

vi.mock('../../domain/validation/secondRoundReproduction', () => ({
  ALL_REPRODUCTION_VARIANTS: ['a', 'b'],
  reproduceReferenceElection: vi.fn(),
}))

describe('ReproduceSecondRound', () => {
  beforeEach(() => vi.clearAllMocks())

  it('reproduit chaque variante pour 2017 et 2022 avec la référence de l\'année', () => {
    const ref2017 = opaque<SimulationData['reference2017']>('ref2017')
    const ref2022 = opaque<SimulationData['reference2022']>('ref2022')
    const simulationData = { reference2017: ref2017, reference2022: ref2022 } as SimulationData
    vi.mocked(reproduceReferenceElection).mockImplementation(
      (year, _ref, _matrices, variant) => `${year}-${variant}` as unknown as PartialReproductionResult,
    )
    const data = {
      simulationData: vi.fn(() => simulationData),
      secondRoundReferenceMatrices: vi.fn(() => referenceMatricesMock),
    }

    expect(new ReproduceSecondRound({ data }).execute()).toEqual({
      '2017': { a: '2017-a', b: '2017-b' },
      '2022': { a: '2022-a', b: '2022-b' },
    })
    expect(reproduceReferenceElection).toHaveBeenCalledTimes(4)
    expect(reproduceReferenceElection).toHaveBeenCalledWith('2017', ref2017, referenceMatricesMock, 'a')
    expect(reproduceReferenceElection).toHaveBeenCalledWith('2022', ref2022, referenceMatricesMock, 'b')
  })
})
