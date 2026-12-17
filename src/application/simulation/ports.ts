import type { SimulationData } from '../../domain/shared/types'

/** Données de simulation (sondages, références, reports) : lecture seule, déjà validées. */
export interface SimulationDataProvider {
  simulationData(): SimulationData
}
