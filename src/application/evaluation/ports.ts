import type { SecondRoundReferenceMatricesData } from '../../domain/shared/types'
import type { SimulationDataProvider } from '../simulation/ports'

/** Données des évaluations de 2nd tour : données de simulation et matrices de référence 2017-2022. */
export interface EvaluationDataProvider extends SimulationDataProvider {
  secondRoundReferenceMatrices(): SecondRoundReferenceMatricesData
}
