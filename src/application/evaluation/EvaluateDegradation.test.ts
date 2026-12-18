import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeStep2Report } from '../../domain/validation/secondRoundDegradation'
import type { Step2YearReport } from '../../domain/validation/secondRoundDegradation'
import type { SimulationData } from '../../domain/shared/types'
import { referenceMatricesMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { EvaluateDegradation } from './EvaluateDegradation'

vi.mock('../../domain/validation/secondRoundDegradation', () => ({ computeStep2Report: vi.fn() }))

describe('EvaluateDegradation', () => {
  beforeEach(() => vi.clearAllMocks())

  it('calcule le rapport de 2017 puis de 2022 avec leur référence et les reports', () => {
    const ref2017 = opaque<SimulationData['reference2017']>('ref2017')
    const ref2022 = opaque<SimulationData['reference2022']>('ref2022')
    const transfers = opaque<SimulationData['transfers']>('transfers')
    const simulationData = { reference2017: ref2017, reference2022: ref2022, transfers } as SimulationData
    const r2017 = opaque<Step2YearReport>('r2017')
    const r2022 = opaque<Step2YearReport>('r2022')
    vi.mocked(computeStep2Report).mockReturnValueOnce(r2017).mockReturnValueOnce(r2022)
    const data = {
      simulationData: vi.fn(() => simulationData),
      secondRoundReferenceMatrices: vi.fn(() => referenceMatricesMock),
    }

    expect(new EvaluateDegradation({ data }).execute()).toEqual({ '2017': r2017, '2022': r2022 })
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(data.secondRoundReferenceMatrices).toHaveBeenCalledTimes(1)
    expect(computeStep2Report).toHaveBeenCalledTimes(2)
    expect(computeStep2Report).toHaveBeenNthCalledWith(1, '2017', ref2017, referenceMatricesMock, transfers)
    expect(computeStep2Report).toHaveBeenNthCalledWith(2, '2022', ref2022, referenceMatricesMock, transfers)
  })
})
