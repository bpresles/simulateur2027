import type {
  LegislativeDuelPolls2024Data,
  SecondRoundReferenceMatricesData,
  SimulationData,
} from '../../domain/shared/types'
import type { P3AuditJson } from '../../domain/validation/secondRoundP3'
import type { SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import type { EvaluationDataProvider } from '../evaluation/ports'

export interface ReferenceDataSource extends EvaluationDataProvider {
  legislativeDuelPolls2024(): LegislativeDuelPolls2024Data
  sigmaCalibration(): SigmaCalibration
  p3Audit(): P3AuditJson
}

export interface ReferenceData {
  simulationData: SimulationData
  secondRoundReferenceMatrices: SecondRoundReferenceMatricesData
  legislativeDuelPolls2024: LegislativeDuelPolls2024Data
  sigmaCalibration: SigmaCalibration
  p3Audit: P3AuditJson
}

export interface GetReferenceDataOptions {
  source: ReferenceDataSource
}

/** Données affichées par l'interface : simulation, matrices de référence, législatives 2024, calibrages. */
export class GetReferenceData {
  constructor(private readonly options: GetReferenceDataOptions) {}

  execute(): ReferenceData {
    const { source } = this.options
    return {
      simulationData: source.simulationData(),
      secondRoundReferenceMatrices: source.secondRoundReferenceMatrices(),
      legislativeDuelPolls2024: source.legislativeDuelPolls2024(),
      sigmaCalibration: source.sigmaCalibration(),
      p3Audit: source.p3Audit(),
    }
  }
}
