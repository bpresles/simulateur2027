import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { BacktestReport } from '../../domain/validation/backtest'
import { computeStep3Report } from '../../domain/validation/secondRoundStep3'
import type { Step3Report } from '../../domain/validation/secondRoundStep3'
import { mockEvaluationDataProvider, referenceMatricesMock, simulationDataMock } from '../../test/mocks/dataProviders'
import { opaque } from '../../test/mocks/opaque'
import { EvaluateStep3 } from './EvaluateStep3'

vi.mock('../../domain/validation/secondRoundStep3', () => ({ computeStep3Report: vi.fn() }))

describe('EvaluateStep3', () => {
  beforeEach(() => vi.clearAllMocks())

  it.each([
    ['sans backtest', undefined],
    ['avec backtest', opaque<BacktestReport>('backtest')],
  ])('évalue l\'étape 3 %s', (_label, backtest) => {
    const report = opaque<Step3Report>('report')
    vi.mocked(computeStep3Report).mockReturnValue(report)
    const data = mockEvaluationDataProvider()

    expect(new EvaluateStep3({ data }).execute(backtest ? { backtest } : undefined)).toBe(report)
    expect(data.simulationData).toHaveBeenCalledTimes(1)
    expect(data.secondRoundReferenceMatrices).toHaveBeenCalledTimes(1)
    expect(computeStep3Report).toHaveBeenCalledWith(simulationDataMock, referenceMatricesMock, backtest)
  })
})
