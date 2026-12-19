import { beforeEach, describe, expect, it, vi } from 'vitest'
import { computeStep3Report } from '../../domain/validation/secondRoundStep3'
import type { Step3Report } from '../../domain/validation/secondRoundStep3'
import { mockEvaluationDataProvider, referenceMatricesMock, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { EvaluateStep3 } from './EvaluateStep3'

vi.mock('../../domain/validation/secondRoundStep3', () => ({ computeStep3Report: vi.fn() }))

describe('EvaluateStep3', () => {
  beforeEach(() => vi.clearAllMocks())

  it("évalue l'étape 3 avec les données et les matrices", () => {
    const report = opaque<Step3Report>('report')
    vi.mocked(computeStep3Report).mockReturnValue(report)
    const data = mockEvaluationDataProvider()

    expect(new EvaluateStep3({ data }).execute()).toBe(report)
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(data.secondRoundReferenceMatrices).toHaveBeenCalledTimes(1)
    expect(computeStep3Report).toHaveBeenCalledWith(simulationDataMock, referenceMatricesMock)
  })
})
