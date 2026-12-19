// Racine chargée avec la page Méthodologie : les calculs coûteux sont exécutés à la première demande,
// puis mémorisés, et non au chargement du simulateur.
import { EvaluateDegradation } from '../application/evaluation/EvaluateDegradation'
import { EvaluateStep3 } from '../application/evaluation/EvaluateStep3'
import { ReproduceSecondRound } from '../application/evaluation/ReproduceSecondRound'
import { GetReferenceData } from '../application/referenceData/GetReferenceData'
import { GetHistoricalValidation } from '../application/validation/GetHistoricalValidation'
import { bundledDataSource } from '../infra/data/bundledDataSource'

export const referenceData = new GetReferenceData({ source: bundledDataSource }).execute()
export const { sigmaCalibration, p3Audit } = referenceData

const getHistoricalValidation = new GetHistoricalValidation({ data: bundledDataSource })
const reproduceSecondRound = new ReproduceSecondRound({ data: bundledDataSource })
const evaluateDegradation = new EvaluateDegradation({ data: bundledDataSource })
const evaluateStep3 = new EvaluateStep3({ data: bundledDataSource })

type HistoricalValidation = ReturnType<typeof getHistoricalValidation.execute>

export interface MethodologyValidation {
  bt: HistoricalValidation['backtest']
  rates: HistoricalValidation['newVoterRates']
  p1Step1: ReturnType<typeof reproduceSecondRound.execute>
  p1Step2: ReturnType<typeof evaluateDegradation.execute>
  p1Step3: ReturnType<typeof evaluateStep3.execute>
}

let validation: MethodologyValidation | undefined

/** Exécute les audits une seule fois par session, au premier affichage de la méthodologie. */
export function getMethodologyValidation(): MethodologyValidation {
  if (validation) return validation
  const historical = getHistoricalValidation.execute()
  const p1Step1 = reproduceSecondRound.execute()
  const p1Step2 = evaluateDegradation.execute()
  const p1Step3 = evaluateStep3.execute({ backtest: historical.backtest })
  validation = {
    bt: historical.backtest,
    rates: historical.newVoterRates,
    p1Step1,
    p1Step2,
    p1Step3,
  }
  return validation
}
