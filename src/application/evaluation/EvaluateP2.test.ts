import { beforeEach, describe, expect, it, vi } from 'vitest'
import { evaluateP2Report } from '../../domain/validation/secondRoundP2'
import type { P2Report } from '../../domain/validation/secondRoundP2'
import { mockEvaluationDataProvider, referenceMatricesMock, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { EvaluateP2 } from './EvaluateP2'

vi.mock('../../domain/validation/secondRoundP2', () => ({ evaluateP2Report: vi.fn() }))

describe('EvaluateP2', () => {
  beforeEach(() => vi.clearAllMocks())

  it('évalue P2 sur les données et les matrices de référence', () => {
    const report = opaque<P2Report>('report')
    vi.mocked(evaluateP2Report).mockReturnValue(report)
    const data = mockEvaluationDataProvider()

    expect(new EvaluateP2({ data }).execute()).toBe(report)
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(data.secondRoundReferenceMatrices).toHaveBeenCalledTimes(1)
    expect(evaluateP2Report).toHaveBeenCalledWith(simulationDataMock, referenceMatricesMock)
  })
})
