import type { ReferenceDataSource } from '../../application/referenceData/GetReferenceData'
import * as core from './coreData'
import * as validation from './validationData'

/**
 * Source complète (racine de validation lazy de `/methodologie` et scripts d'évaluation) :
 * noyau + données historiques, lues à l'appel (et non copiées) : un module de données simulé reste respecté.
 */
export const bundledFullDataSource: ReferenceDataSource = {
  simulationData: () => validation.simulationData,
  secondRoundReferenceMatrices: () => validation.secondRoundReferenceMatrices,
  legislativeDuelPolls2024: () => core.legislativeDuelPolls2024,
  sigmaCalibration: () => validation.sigmaCalibration,
  p3Audit: () => validation.p3Audit,
}
