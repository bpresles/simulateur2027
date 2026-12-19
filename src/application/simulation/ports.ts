import type { LegislativeDuelPolls2024Data, SimulationData } from '../../domain/shared/types'

/** Données de simulation (sondages, références, reports) : lecture seule, déjà validées. */
export interface SimulationDataProvider {
  simulationData(): SimulationData
}

/** Données du noyau initial : simulation et sondages de duels des législatives 2024, affichés sans calcul. */
export interface SimulatorDataSource extends SimulationDataProvider {
  legislativeDuelPolls2024(): LegislativeDuelPolls2024Data
}
