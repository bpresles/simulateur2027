// Validation historique calculée au chargement : importé par `useSimulation.ts` seulement, pour que les modules
// qui n'ont besoin que des données ne déclenchent pas ce calcul coûteux.
import { GetHistoricalValidation } from '../application/validation/GetHistoricalValidation'
import { bundledDataSource } from '../infra/data/bundledDataSource'

export const historicalValidation = new GetHistoricalValidation({ data: bundledDataSource }).execute()
