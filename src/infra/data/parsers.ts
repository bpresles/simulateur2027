import { attachChoiceUncertainty } from '../../domain/choiceUncertainty/attach'
import {
  validateData,
  validateLegislativeDuelPolls2024,
  validateSecondRoundReferenceMatrices,
} from '../../domain/shared/dataValidation'
import type {
  LegislativeDuelPolls2024Data,
  PollsData,
  Reference2017,
  Reference2022,
  SecondRoundReferenceMatricesData,
  SimulationData,
} from '../../domain/shared/types'
import {
  choiceUncertaintySchema,
  declaredTransfersSchema,
  legislativeDuelPolls2024Schema,
  pollHistorySchema,
  pollsSchema,
  reference2012Schema,
  reference2017Schema,
  referenceSchema,
  secondRoundDropoutSchema,
  secondRoundPollBiasSchema,
  secondRoundReferenceMatricesSchema,
  transfersSchema,
} from './schemas'

export function parseData(raw: {
  polls: unknown
  choiceUncertainty?: unknown
  pollHistory: unknown
  reference2022: unknown
  reference2017: unknown
  reference2012: unknown
  transfers: unknown
  declaredTransfers: unknown
  secondRoundDropout: unknown
  secondRoundPollBias: unknown
}): SimulationData {
  const choiceUncertainty = choiceUncertaintySchema.parse(raw.choiceUncertainty ?? { description: '', entries: [] })
  const data: SimulationData = {
    polls: attachChoiceUncertainty(pollsSchema.parse(raw.polls), choiceUncertainty.entries),
    choiceUncertainty,
    pollHistory: pollHistorySchema.parse(raw.pollHistory),
    reference2022: referenceSchema.parse(raw.reference2022),
    reference2017: reference2017Schema.parse(raw.reference2017),
    reference2012: reference2012Schema.parse(raw.reference2012),
    transfers: transfersSchema.parse(raw.transfers),
    declaredTransfers: declaredTransfersSchema.parse(raw.declaredTransfers),
    secondRoundDropout: secondRoundDropoutSchema.parse(raw.secondRoundDropout),
    secondRoundPollBias: secondRoundPollBiasSchema.parse(raw.secondRoundPollBias),
  }
  const errors = validateData(data)
  if (errors.length > 0) throw new Error(`Données invalides :\n- ${errors.join('\n- ')}`)
  return data
}

export function parseSecondRoundReferenceMatrices(
  raw: unknown,
  refs: { '2017': Pick<Reference2017, 'candidates'>; '2022': Pick<Reference2022, 'candidates'> },
): SecondRoundReferenceMatricesData {
  const parsed = secondRoundReferenceMatricesSchema.parse(raw)
  const errors = validateSecondRoundReferenceMatrices(parsed, refs)
  if (errors.length > 0) throw new Error(`Matrices de référence 2nd tour invalides :\n- ${errors.join('\n- ')}`)
  return parsed
}

export function parseLegislativeDuelPolls2024(
  raw: unknown,
  polls: Pick<PollsData, 'candidates'>,
): LegislativeDuelPolls2024Data {
  const parsed = legislativeDuelPolls2024Schema.parse(raw)
  const errors = validateLegislativeDuelPolls2024(parsed, polls)
  if (errors.length > 0) throw new Error(`Sondages législatifs 2024 invalides :\n- ${errors.join('\n- ')}`)
  return parsed
}
