import type { ReferenceDataSource } from '../../application/referenceData/GetReferenceData'
import * as bundled from './bundledData'

/** Les constantes sont lues à l'appel (et non copiées) : un module de données simulé reste respecté. */
export const bundledDataSource: ReferenceDataSource = {
  simulationData: () => bundled.simulationData,
  secondRoundReferenceMatrices: () => bundled.secondRoundReferenceMatrices,
  legislativeDuelPolls2024: () => bundled.legislativeDuelPolls2024,
  sigmaCalibration: () => bundled.sigmaCalibration,
  p3Audit: () => bundled.p3Audit,
}
