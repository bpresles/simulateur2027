// Racine de composition de l'interface : assemble l'adaptateur de données embarquées et les cas d'usage.
// Évalué une fois au chargement du module (les données sont statiques, lues de façon synchrone).
import { ComputeSensitivity } from '../application/simulation/ComputeSensitivity'
import { EvaluateDegradation } from '../application/evaluation/EvaluateDegradation'
import { EvaluateStep3 } from '../application/evaluation/EvaluateStep3'
import { GetReferenceData } from '../application/referenceData/GetReferenceData'
import { ReproduceSecondRound } from '../application/evaluation/ReproduceSecondRound'
import { SimulateElection } from '../application/simulation/SimulateElection'
import { bundledDataSource } from '../infra/data/bundledDataSource'

export const referenceData = new GetReferenceData({ source: bundledDataSource }).execute()
export const { simulationData, secondRoundReferenceMatrices, legislativeDuelPolls2024, sigmaCalibration, p3Audit } =
  referenceData

export const simulateElection = new SimulateElection({ data: bundledDataSource })
export const computeSensitivity = new ComputeSensitivity({ data: bundledDataSource })
export const reproduceSecondRound = new ReproduceSecondRound({ data: bundledDataSource })
export const evaluateDegradation = new EvaluateDegradation({ data: bundledDataSource })
export const evaluateStep3 = new EvaluateStep3({ data: bundledDataSource })
