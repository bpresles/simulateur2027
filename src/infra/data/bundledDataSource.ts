import type { SimulatorDataSource } from '../../application/simulation/ports'
import * as core from './coreData'

/** Source du noyau initial (simulateur) : les constantes sont lues à l'appel (et non copiées) : un module de données simulé reste respecté. */
export const bundledDataSource: SimulatorDataSource = {
  simulationData: () => core.simulationData,
  legislativeDuelPolls2024: () => core.legislativeDuelPolls2024,
}
