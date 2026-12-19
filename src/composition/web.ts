// Racine de composition de l'interface : assemble l'adaptateur de données embarquées et les cas d'usage.
// Évalué une fois au chargement du module (les données sont statiques, lues de façon synchrone).
import { ComputeSensitivity } from '../application/simulation/ComputeSensitivity'
import { SimulateElection } from '../application/simulation/SimulateElection'
import { newVoterRates } from '../domain/simulation/newVoters'
import { bundledDataSource } from '../infra/data/bundledDataSource'

export const simulationData = bundledDataSource.simulationData()
export const legislativeDuelPolls2024 = bundledDataSource.legislativeDuelPolls2024()
export const newVoterReferenceRates = newVoterRates(simulationData)

export const simulateElection = new SimulateElection({ data: bundledDataSource })
export const computeSensitivity = new ComputeSensitivity({ data: bundledDataSource })
