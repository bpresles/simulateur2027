import { evaluateP2Report } from '../../domain/validation/secondRoundP2'
import type { P2Report } from '../../domain/validation/secondRoundP2'
import type { EvaluationDataProvider } from './ports'

export interface EvaluateP2Options {
  data: EvaluationDataProvider
}

/** B4 (P2) : position s_2017, variantes, trois ancres et leave-one-out R2.4 sur P1 bis. */
export class EvaluateP2 {
  constructor(private readonly options: EvaluateP2Options) {}

  execute(): P2Report {
    return evaluateP2Report(this.options.data.simulationData(), this.options.data.secondRoundReferenceMatrices())
  }
}
