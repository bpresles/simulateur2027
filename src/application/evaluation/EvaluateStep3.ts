import { computeStep3Report } from '../../domain/validation/secondRoundStep3'
import type { Step3Report } from '../../domain/validation/secondRoundStep3'
import type { BacktestReport } from '../../domain/validation/backtest'
import type { EvaluationDataProvider } from './ports'

export interface EvaluateStep3Options {
  data: EvaluationDataProvider
}

/** P1, étape 3 : sélection des corrections (R1.3, R1.12, R1.14) et évaluation complète de R1.4. */
export class EvaluateStep3 {
  constructor(private readonly options: EvaluateStep3Options) {}

  execute({ backtest }: { backtest?: BacktestReport } = {}): Step3Report {
    return computeStep3Report(
      this.options.data.simulationData(),
      this.options.data.secondRoundReferenceMatrices(),
      backtest,
    )
  }
}
