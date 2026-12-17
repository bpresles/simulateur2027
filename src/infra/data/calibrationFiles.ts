// Lecture des fichiers de calibrage (sigma-calibration.json, second-round-p3-audit.json) : contrôles de forme.
import { CALIBRATION_YEARS, type SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import type { P3AuditJson } from '../../domain/validation/secondRoundP3'

/** Valide et renvoie le JSON de calibration ; lève une erreur explicite s'il est incomplet ou incohérent. */
export function parseSigmaCalibration(raw: unknown): SigmaCalibration {
  const r = raw as Partial<SigmaCalibration> | null
  const fail = (m: string): never => {
    throw new Error(`sigma-calibration.json invalide : ${m}`)
  }
  if (!r || typeof r !== 'object') return fail('objet attendu')
  if (typeof r.sigmaRef !== 'number' || !(r.sigmaRef > 0)) return fail('sigmaRef')
  if (typeof r.coverageTarget !== 'number') return fail('coverageTarget')
  if (typeof r.coverageAtSigmaRef !== 'number') return fail('coverageAtSigmaRef')
  if (typeof r.crpsAtSigmaRef !== 'number') return fail('crpsAtSigmaRef')
  if (!r.crpsArgmin || typeof r.crpsArgmin.sigma !== 'number') return fail('crpsArgmin')
  if (!Array.isArray(r.curve) || r.curve.length === 0) return fail('curve')
  if (!r.curve.every((c) => typeof c.coverageMean === 'number' && typeof c.coveragePooled === 'number'))
    return fail('curve (couverture)')
  if (!Array.isArray(r.leaveOneOut) || r.leaveOneOut.length !== CALIBRATION_YEARS.length) return fail('leaveOneOut')
  if (!Array.isArray(r.datesByElection) || r.datesByElection.length !== CALIBRATION_YEARS.length) return fail('datesByElection')
  if (!r.coverage || !r.coverage.pooled || !Array.isArray(r.coverage.byYear) || !Array.isArray(r.coverage.byHorizonBand))
    return fail('coverage')
  if (!r.rawControl) return fail('rawControl')
  if (!r.curve.some((c) => Math.abs(c.sigma - r.sigmaRef!) < 1e-9)) return fail('sigmaRef absent de la courbe')
  return r as SigmaCalibration
}

export function parseP3AuditJson(raw: unknown): P3AuditJson {
  const data = raw as P3AuditJson
  if (!data || typeof data !== 'object' || !Array.isArray(data.curves?.primary_leg2024_r25?.grid)) {
    throw new Error('Fichier second-round-p3-audit.json invalide')
  }
  return data
}
