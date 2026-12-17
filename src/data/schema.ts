// Réexport provisoire (migration hexagonale) : supprimé une fois les imports basculés vers infra/data/*.
export { attachChoiceUncertainty } from '../domain/choiceUncertainty/attach'
export {
  validateData,
  validateLegislativeDuelPolls2024,
  validateSecondRoundReferenceMatrices,
} from '../domain/shared/dataValidation'
export { legislativeDuelPolls2024, secondRoundReferenceMatrices, simulationData } from '../infra/data/bundledData'
export { parseData, parseLegislativeDuelPolls2024, parseSecondRoundReferenceMatrices } from '../infra/data/parsers'
export { secondRoundReferenceMatricesSchema } from '../infra/data/schemas'
