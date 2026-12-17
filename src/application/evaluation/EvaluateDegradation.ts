import { computeStep2Report } from '../../domain/validation/secondRoundDegradation'
import type { Step2YearReport } from '../../domain/validation/secondRoundDegradation'
import type { ReferenceMatrixYear } from '../../domain/shared/types'
import type { EvaluationDataProvider } from './ports'

export interface EvaluateDegradationOptions {
  data: EvaluationDataProvider
}

/** P1, étape 2 : configuration de référence, dégradations et borne de (c), pour 2017 et 2022. */
export class EvaluateDegradation {
  constructor(private readonly options: EvaluateDegradationOptions) {}

  execute(): Record<ReferenceMatrixYear, Step2YearReport> {
    const simulationData = this.options.data.simulationData()
    const matrices = this.options.data.secondRoundReferenceMatrices()
    return {
      '2017': computeStep2Report('2017', simulationData.reference2017, matrices, simulationData.transfers),
      '2022': computeStep2Report('2022', simulationData.reference2022, matrices, simulationData.transfers),
    }
  }
}
