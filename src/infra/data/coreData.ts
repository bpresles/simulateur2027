// Noyau de données du simulateur, chargé dans le chunk initial : sondages, reports et références
// 2017/2022 allégées. Les données de validation historique (référence 2012, sondages de campagne,
// matrices, calibrages) vivent dans `validationData.ts`, chargé par la racine lazy de `/methodologie`.
import choiceUncertaintyJson from '../../data/choice-uncertainty-2027.json'
import legislativeDuelPolls2024Json from '../../data/legislative-duel-polls-2024.json'
import pollsJson from '../../data/polls-2027.json'
import pollsHistoryJson from '../../data/polls-history-2027.json'
import reference2017Json from '../../data/reference-2017.json'
import reference2022Json from '../../data/reference-2022.json'
import secondRoundDropoutJson from '../../data/second-round-dropout.json'
import secondRoundPollBiasJson from '../../data/second-round-poll-bias.json'
import transfersJson from '../../data/transfers-legislatives-2024.json'
import declaredTransfersJson from '../../data/transfers-2027-declared.json'
import type { LegislativeDuelPolls2024Data, SimulationData } from '../../domain/shared/types'
import { parseData, parseLegislativeDuelPolls2024 } from './parsers'

export const simulationData: SimulationData = parseData({
  polls: pollsJson,
  choiceUncertainty: choiceUncertaintyJson,
  pollHistory: pollsHistoryJson,
  reference2022: reference2022Json,
  reference2017: reference2017Json,
  transfers: transfersJson,
  declaredTransfers: declaredTransfersJson,
  secondRoundDropout: secondRoundDropoutJson,
  secondRoundPollBias: secondRoundPollBiasJson,
})

/** Sondages de circonscription d'entre-deux-tours des législatives 2024 (P4, affichage seulement, jamais dans les calculs). */
export const legislativeDuelPolls2024: LegislativeDuelPolls2024Data = parseLegislativeDuelPolls2024(
  legislativeDuelPolls2024Json,
  simulationData.polls,
)
