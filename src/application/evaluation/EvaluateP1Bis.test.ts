import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeP1BisReport } from '../../domain/validation/secondRoundP1Bis'
import type { P1BisReport } from '../../domain/validation/secondRoundP1Bis'
import { mockEvaluationDataProvider, referenceMatricesMock, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { EvaluateP1Bis } from './EvaluateP1Bis'

vi.mock('../../domain/validation/secondRoundP1Bis', () => ({ computeP1BisReport: vi.fn() }))

describe('EvaluateP1Bis', () => {
  beforeEach(() => vi.clearAllMocks())

  it('évalue P1 bis sur les données et les matrices de référence', () => {
    const report = opaque<P1BisReport>('report')
    vi.mocked(computeP1BisReport).mockReturnValue(report)
    const data = mockEvaluationDataProvider()

    expect(new EvaluateP1Bis({ data }).execute()).toBe(report)
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(data.secondRoundReferenceMatrices).toHaveBeenCalledTimes(1)
    expect(computeP1BisReport).toHaveBeenCalledWith(simulationDataMock, referenceMatricesMock)
  })
})
