import { afterEach, describe, expect, it, vi } from 'vitest'
import { EvaluateDegradation } from '../application/evaluation/EvaluateDegradation'
import { EvaluateStep3 } from '../application/evaluation/EvaluateStep3'
import { ReproduceSecondRound } from '../application/evaluation/ReproduceSecondRound'
import { GetHistoricalValidation } from '../application/validation/GetHistoricalValidation'

const source = vi.hoisted(() => ({
  simulationData: vi.fn(() => ({ marker: 'simulation' })),
  secondRoundReferenceMatrices: vi.fn(() => ({ marker: 'matrices' })),
  legislativeDuelPolls2024: vi.fn(() => ({ marker: 'legislative' })),
  sigmaCalibration: vi.fn(() => ({ sigma: 1 })),
  p3Audit: vi.fn(() => ({ audit: 1 })),
}))

vi.mock('../infra/data/bundledDataSource', () => ({ bundledDataSource: source }))

afterEach(() => vi.restoreAllMocks())

describe('composition webValidation', () => {
  it('lit les données par le port et exécute les audits à la première demande puis les mémorise', async () => {
    const historicalResult = { backtest: { marker: 'backtest' }, newVoterRates: { marker: 'rates' } }
    const historical = vi.spyOn(GetHistoricalValidation.prototype, 'execute').mockReturnValue(historicalResult as never)
    const reproduce = vi.spyOn(ReproduceSecondRound.prototype, 'execute').mockReturnValue({} as never)
    const degradation = vi.spyOn(EvaluateDegradation.prototype, 'execute').mockReturnValue({} as never)
    const step3 = vi.spyOn(EvaluateStep3.prototype, 'execute').mockReturnValue({} as never)

    const composition = await import('./webValidation')

    for (const accessor of Object.values(source)) {
      expect(accessor).toHaveBeenCalledTimes(1)
    }
    for (const execute of [historical, reproduce, degradation, step3]) {
      expect(execute).not.toHaveBeenCalled()
    }

    const first = composition.getMethodologyValidation()
    const second = composition.getMethodologyValidation()

    expect(second).toBe(first)
    expect(first.bt).toBe(historicalResult.backtest)
    expect(first.rates).toBe(historicalResult.newVoterRates)
    expect(step3).toHaveBeenCalledWith({ backtest: historicalResult.backtest })
    for (const execute of [historical, reproduce, degradation, step3]) {
      expect(execute).toHaveBeenCalledTimes(1)
    }
  })
})
