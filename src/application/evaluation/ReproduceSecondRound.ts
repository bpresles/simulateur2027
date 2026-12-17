import type { ReferenceMatrixYear } from '../../domain/shared/types'
import { ALL_REPRODUCTION_VARIANTS, reproduceReferenceElection } from '../../domain/validation/secondRoundReproduction'
import type { PartialReproductionResult, ReproductionVariant } from '../../domain/validation/secondRoundReproduction'
import type { EvaluationDataProvider } from './ports'

export interface ReproduceSecondRoundOptions {
  data: EvaluationDataProvider
}

export type SecondRoundReproductions = Record<ReferenceMatrixYear, Record<ReproductionVariant, PartialReproductionResult>>

/** P1, étape 1 : reproduction partielle des seconds tours 2017 et 2022, pour toutes les variantes. */
export class ReproduceSecondRound {
  constructor(private readonly options: ReproduceSecondRoundOptions) {}

  execute(): SecondRoundReproductions {
    const simulationData = this.options.data.simulationData()
    const matrices = this.options.data.secondRoundReferenceMatrices()
    const refs = { '2017': simulationData.reference2017, '2022': simulationData.reference2022 } as const
    const forYear = (year: ReferenceMatrixYear) =>
      Object.fromEntries(
        ALL_REPRODUCTION_VARIANTS.map((v) => [v, reproduceReferenceElection(year, refs[year], matrices, v)]),
      ) as Record<ReproductionVariant, PartialReproductionResult>
    return { '2017': forYear('2017'), '2022': forYear('2022') }
  }
}
