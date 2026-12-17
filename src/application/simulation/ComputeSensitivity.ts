import { computeSensitivity } from '../../domain/simulation/sensitivity'
import type { SensitivityRow } from '../../domain/simulation/sensitivity'
import type { Settings } from '../../domain/shared/types'
import type { SimulationDataProvider } from './ports'

export interface ComputeSensitivityOptions {
  data: SimulationDataProvider
}

/** Tableau de sensibilité du duel de 2nd tour aux réglages. */
export class ComputeSensitivity {
  constructor(private readonly options: ComputeSensitivityOptions) {}

  execute({ settings }: { settings: Settings }): SensitivityRow[] {
    return computeSensitivity(this.options.data.simulationData(), settings)
  }
}
