import { computeP1BisReport } from '../../domain/validation/secondRoundP1Bis'
import type { P1BisReport } from '../../domain/validation/secondRoundP1Bis'
import type { EvaluationDataProvider } from './ports'

export interface EvaluateP1BisOptions {
  data: EvaluationDataProvider
}

/** Option B, étape B2 : évaluation complète de P1 bis (règles S1 à S5, R1.2-bis, R1.4-bis). */
export class EvaluateP1Bis {
  constructor(private readonly options: EvaluateP1BisOptions) {}

  execute(): P1BisReport {
    return computeP1BisReport(this.options.data.simulationData(), this.options.data.secondRoundReferenceMatrices())
  }
}
