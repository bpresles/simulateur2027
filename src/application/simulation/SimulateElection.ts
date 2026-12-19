import { simulate } from '../../domain/simulation/simulate'
import type { SimulateOptions } from '../../domain/simulation/simulate'
import type { Settings, SimulationResult } from '../../domain/shared/types'
import type { SimulationDataProvider } from './ports'

export interface SimulateElectionOptions {
  data: SimulationDataProvider
}

/** Simule l'élection pour les réglages courants. */
export class SimulateElection {
  constructor(private readonly options: SimulateElectionOptions) {}

  execute({ settings, options }: { settings: Settings; options?: SimulateOptions }): SimulationResult {
    const data = this.options.data.simulationData()
    return options ? simulate(data, settings, options) : simulate(data, settings)
  }
}
