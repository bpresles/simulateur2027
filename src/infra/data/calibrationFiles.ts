// Lecture et validation des fichiers de calibrage et de comparaison générés hors application.
import type { CandidacyWeightsComparison } from '../../domain/shared/types'
import { CALIBRATION_YEARS, type SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import type { P3AuditJson } from '../../domain/validation/secondRoundP3'
import { candidacyWeightsComparisonSchema } from './schemas'

type SigmaCalibrationCheck = [label: string, isValid: (r: Partial<SigmaCalibration>) => boolean]

const isNumber = (v: unknown) => typeof v === 'number'
const hasLength = (v: unknown, n: number) => Array.isArray(v) && v.length === n

/** Contrôles de forme, évalués dans l'ordre : le premier qui échoue désigne le champ fautif. */
const SIGMA_CALIBRATION_CHECKS: SigmaCalibrationCheck[] = [
  ['sigmaRef', (r) => typeof r.sigmaRef === 'number' && r.sigmaRef > 0],
  ['coverageTarget', (r) => isNumber(r.coverageTarget)],
  ['coverageAtSigmaRef', (r) => isNumber(r.coverageAtSigmaRef)],
  ['crpsAtSigmaRef', (r) => isNumber(r.crpsAtSigmaRef)],
  ['crpsArgmin', (r) => Boolean(r.crpsArgmin) && isNumber(r.crpsArgmin!.sigma)],
  ['curve', (r) => Array.isArray(r.curve) && r.curve.length > 0],
  ['curve (couverture)', (r) => r.curve!.every((c) => isNumber(c.coverageMean) && isNumber(c.coveragePooled))],
  ['leaveOneOut', (r) => hasLength(r.leaveOneOut, CALIBRATION_YEARS.length)],
  ['datesByElection', (r) => hasLength(r.datesByElection, CALIBRATION_YEARS.length)],
  [
    'coverage',
    (r) => Boolean(r.coverage?.pooled) && Array.isArray(r.coverage!.byYear) && Array.isArray(r.coverage!.byHorizonBand),
  ],
  ['rawControl', (r) => Boolean(r.rawControl)],
  ['sigmaRef absent de la courbe', (r) => r.curve!.some((c) => Math.abs(c.sigma - r.sigmaRef!) < 1e-9)],
]

/** Valide et renvoie le JSON de calibration ; lève une erreur explicite s'il est incomplet ou incohérent. */
export function parseSigmaCalibration(raw: unknown): SigmaCalibration {
  const r = raw as Partial<SigmaCalibration> | null
  if (!r || typeof r !== 'object') throw new Error('sigma-calibration.json invalide : objet attendu')
  const failed = SIGMA_CALIBRATION_CHECKS.find(([, isValid]) => !isValid(r))
  if (failed) throw new Error(`sigma-calibration.json invalide : ${failed[0]}`)
  return r as SigmaCalibration
}

export function parseCandidacyWeightsComparison(raw: unknown): CandidacyWeightsComparison {
  return candidacyWeightsComparisonSchema.parse(raw)
}

export function parseP3AuditJson(raw: unknown): P3AuditJson {
  const data = raw as P3AuditJson
  if (!data || typeof data !== 'object' || !Array.isArray(data.curves?.primary_leg2024_r25?.grid)) {
    throw new Error('Fichier second-round-p3-audit.json invalide')
  }
  return data
}
