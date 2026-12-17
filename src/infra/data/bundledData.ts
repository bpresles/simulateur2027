import choiceUncertaintyJson from '../../data/choice-uncertainty-2027.json'
import legislativeDuelPolls2024Json from '../../data/legislative-duel-polls-2024.json'
import pollsJson from '../../data/polls-2027.json'
import pollsHistoryJson from '../../data/polls-history-2027.json'
import reference2012Json from '../../data/reference-2012.json'
import reference2017Json from '../../data/reference-2017.json'
import referenceJson from '../../data/reference-2022.json'
import secondRoundDropoutJson from '../../data/second-round-dropout.json'
import secondRoundPollBiasJson from '../../data/second-round-poll-bias.json'
import secondRoundReferenceMatricesJson from '../../data/second-round-reference-matrices.json'
import transfersJson from '../../data/transfers-legislatives-2024.json'
import declaredTransfersJson from '../../data/transfers-2027-declared.json'
import type { LegislativeDuelPolls2024Data, SecondRoundReferenceMatricesData, SimulationData } from '../../domain/shared/types'
import { parseData, parseLegislativeDuelPolls2024, parseSecondRoundReferenceMatrices } from './parsers'

export const simulationData: SimulationData = parseData({
  polls: pollsJson,
  choiceUncertainty: choiceUncertaintyJson,
  pollHistory: pollsHistoryJson,
  reference2022: referenceJson,
  reference2017: reference2017Json,
  reference2012: reference2012Json,
  transfers: transfersJson,
  declaredTransfers: declaredTransfersJson,
  secondRoundDropout: secondRoundDropoutJson,
  secondRoundPollBias: secondRoundPollBiasJson,
})

/** Matrices brutes 2017–2022 validées ; non branchées sur le moteur par défaut tant que P1 n'est pas adopté (R1.12). */
export const secondRoundReferenceMatrices: SecondRoundReferenceMatricesData = parseSecondRoundReferenceMatrices(
  secondRoundReferenceMatricesJson,
  { '2017': simulationData.reference2017, '2022': simulationData.reference2022 },
)

/** Sondages de circonscription d'entre-deux-tours des législatives 2024 (P4, affichage seulement, jamais dans les calculs). */
export const legislativeDuelPolls2024: LegislativeDuelPolls2024Data = parseLegislativeDuelPolls2024(
  legislativeDuelPolls2024Json,
  simulationData.polls,
)
