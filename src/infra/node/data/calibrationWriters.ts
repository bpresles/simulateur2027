// Écriture des fichiers de calibrage dans src/data/ (scripts calibrate-sigma et evaluate-p3 --write).
import { writeFile } from 'node:fs/promises'
import type { P3AuditWriter } from '../../../application/evaluation/EvaluateP3'
import type { SigmaCalibrationWriter } from '../../../application/calibration/CalibrateSigma'

export const createSigmaCalibrationWriter = (path: string): SigmaCalibrationWriter => ({
  write: (calibration) => writeFile(path, JSON.stringify(calibration, null, 2) + '\n', 'utf8'),
})

export const createP3AuditWriter = (path: string): P3AuditWriter => ({
  write: (audit) => writeFile(path, `${JSON.stringify(audit, null, 2)}\n`, 'utf8'),
})
