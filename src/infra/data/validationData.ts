// Données de validation historique, chargées par la racine lazy `composition/webValidation.ts`
// (page `/methodologie`) et par les scripts d'évaluation : noyau complet + référence 2012 +
// sondages de campagne 2017/2022 + matrices de référence + calibrage σ + audit P3 + comparaison des poids.
// `parseHistoricalData` y exige et valide l'historique complet (campagnes et 2012 compris).
import candidacyWeightsComparisonJson from '../../data/candidacy-weights-comparison.json'
import campaignPolls2017Json from '../../data/campaign-polls-2017.json'
import campaignPolls2022Json from '../../data/campaign-polls-2022.json'
import choiceUncertaintyJson from '../../data/choice-uncertainty-2027.json'
import pollsJson from '../../data/polls-2027.json'
import pollsHistoryJson from '../../data/polls-history-2027.json'
import reference2012Json from '../../data/reference-2012.json'
import reference2017Json from '../../data/reference-2017.json'
import reference2022Json from '../../data/reference-2022.json'
import p3AuditJson from '../../data/second-round-p3-audit.json'
import secondRoundDropoutJson from '../../data/second-round-dropout.json'
import secondRoundPollBiasJson from '../../data/second-round-poll-bias.json'
import secondRoundReferenceMatricesJson from '../../data/second-round-reference-matrices.json'
import sigmaCalibrationJson from '../../data/sigma-calibration.json'
import transfersJson from '../../data/transfers-legislatives-2024.json'
import declaredTransfersJson from '../../data/transfers-2027-declared.json'
import type {
  CandidacyWeightsComparison,
  SecondRoundReferenceMatricesData,
  SimulationData,
} from '../../domain/shared/types'
import type { P3AuditJson } from '../../domain/validation/secondRoundP3'
import type { SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import {
  parseCandidacyWeightsComparison,
  parseP3AuditJson,
  parseSigmaCalibration,
} from './calibrationFiles'
import { parseHistoricalData, parseSecondRoundReferenceMatrices } from './parsers'

/** Entrée brute complète, partagée avec les tests qui vérifient les données historiques obligatoires. */
export const historicalDataInput = {
  polls: pollsJson,
  choiceUncertainty: choiceUncertaintyJson,
  pollHistory: pollsHistoryJson,
  reference2022: reference2022Json,
  reference2017: reference2017Json,
  reference2012: reference2012Json,
  campaignPolls2022: campaignPolls2022Json,
  campaignPolls2017: campaignPolls2017Json,
  transfers: transfersJson,
  declaredTransfers: declaredTransfersJson,
  secondRoundDropout: secondRoundDropoutJson,
  secondRoundPollBias: secondRoundPollBiasJson,
}

/** Données complètes : noyau + historique, validées en une passe par `parseHistoricalData`. */
export const simulationData: SimulationData = parseHistoricalData(historicalDataInput)

/** Matrices brutes 2017–2022 validées ; non branchées sur le moteur par défaut tant que P1 n'est pas adopté (R1.12). */
export const secondRoundReferenceMatrices: SecondRoundReferenceMatricesData = parseSecondRoundReferenceMatrices(
  secondRoundReferenceMatricesJson,
  { '2017': simulationData.reference2017, '2022': simulationData.reference2022 },
)

/** Calage de σ_ref par couverture : JSON produit hors application par `scripts/calibrate-sigma.ts`. */
export const sigmaCalibration: SigmaCalibration = parseSigmaCalibration(sigmaCalibrationJson)

/** Audit P3 : JSON produit hors application par `scripts/evaluate-p3.ts --write`. */
export const p3Audit: P3AuditJson = parseP3AuditJson(p3AuditJson)

/** Comparaison des poids de candidatures, chargée uniquement avec la racine de validation. */
export const candidacyWeightsComparison: CandidacyWeightsComparison =
  parseCandidacyWeightsComparison(candidacyWeightsComparisonJson)
