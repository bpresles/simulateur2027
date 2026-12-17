import { simulate } from '../../domain/simulation/simulate'
import type { Settings, SimulationResult } from '../../domain/shared/types'
import type { SimulationDataProvider } from './ports'

export interface SimulateElectionOptions {
  data: SimulationDataProvider
}

/** Simule l'élection pour les réglages courants. */
export class SimulateElection {
  constructor(private readonly options: SimulateElectionOptions) {}

  execute({ settings }: { settings: Settings }): SimulationResult {
    return simulate(this.options.data.simulationData(), settings)
  }
}
