import { computeSigmaCalibration } from '../../domain/validation/sigmaCalibrationRun'
import type { SigmaCalibrationRun, SigmaCalibrationRunOptions } from '../../domain/validation/sigmaCalibrationRun'
import type { SigmaCalibration } from '../../domain/validation/sigmaCalibration'
import type { SimulationDataProvider } from '../simulation/ports'

/** Écriture du calibrage de σ (sigma-calibration.json). */
export interface SigmaCalibrationWriter {
  write(calibration: SigmaCalibration): Promise<void>
}

export interface CalibrateSigmaOptions {
  data: SimulationDataProvider
  writer: SigmaCalibrationWriter
}

/** Calibre σ de la campagne sur les élections passées et écrit le fichier de calibrage. */
export class CalibrateSigma {
  constructor(private readonly options: CalibrateSigmaOptions) {}

  async execute(run: SigmaCalibrationRunOptions): Promise<SigmaCalibrationRun> {
    const result = computeSigmaCalibration(this.options.data.simulationData(), run)
    await this.options.writer.write(result.calibration)
    return result
  }
}
