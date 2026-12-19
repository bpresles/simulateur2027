import { attachChoiceUncertainty } from '../../domain/choiceUncertainty/attach'
import {
  validateData,
  validateLegislativeDuelPolls2024,
  validateSecondRoundReferenceMatrices,
} from '../../domain/shared/dataValidation'
import { campaignPollsOf, reference2012Of } from '../../domain/shared/types'
import type {
  LegislativeDuelPolls2024Data,
  PollsData,
  Reference2017,
  Reference2022,
  SecondRoundReferenceMatricesData,
  SimulationData,
} from '../../domain/shared/types'
import {
  campaignPollsSchema,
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

export interface SimulationDataInput {
  polls: unknown
  choiceUncertainty?: unknown
  pollHistory: unknown
  reference2022: unknown
  reference2017: unknown
  /** Absente du noyau initial : `reference-2012.json`, chargé par la racine de validation. */
  reference2012?: unknown
  /** Sondages de campagne (fichiers `campaign-polls-*.json`) : absents du noyau initial. */
  campaignPolls2022?: unknown
  campaignPolls2017?: unknown
  transfers: unknown
  declaredTransfers: unknown
  secondRoundDropout: unknown
  secondRoundPollBias: unknown
}

export function parseData(raw: SimulationDataInput): SimulationData {
  const choiceUncertainty = choiceUncertaintySchema.parse(raw.choiceUncertainty ?? { description: '', entries: [] })
  const reference2022 = referenceSchema.parse(raw.reference2022)
  const reference2017 = reference2017Schema.parse(raw.reference2017)
  const data: SimulationData = {
    polls: attachChoiceUncertainty(pollsSchema.parse(raw.polls), choiceUncertainty.entries),
    choiceUncertainty,
    pollHistory: pollHistorySchema.parse(raw.pollHistory),
    reference2022:
      raw.campaignPolls2022 === undefined
        ? reference2022
        : { ...reference2022, campaignPolls: campaignPollsSchema.parse(raw.campaignPolls2022) },
    reference2017:
      raw.campaignPolls2017 === undefined
        ? reference2017
        : { ...reference2017, campaignPolls: campaignPollsSchema.parse(raw.campaignPolls2017) },
    transfers: transfersSchema.parse(raw.transfers),
    declaredTransfers: declaredTransfersSchema.parse(raw.declaredTransfers),
    secondRoundDropout: secondRoundDropoutSchema.parse(raw.secondRoundDropout),
    secondRoundPollBias: secondRoundPollBiasSchema.parse(raw.secondRoundPollBias),
  }
  if (raw.reference2012 !== undefined) data.reference2012 = reference2012Schema.parse(raw.reference2012)
  // Validation complète de ce qui est fourni : noyau seul (racine web) ou noyau + historique (racine de
  // validation, scripts, tests) — les contrôles historiques ne s'exécutent que si les données sont présentes.
  const errors = validateData(data)
  if (errors.length > 0) throw new Error(`Données invalides :\n- ${errors.join('\n- ')}`)
  return data
}

/** Racine historique : référence 2012 (campagne inline comprise) et campagnes 2017/2022 obligatoires. */
export function parseHistoricalData(
  raw: SimulationDataInput & { reference2012: unknown; campaignPolls2022: unknown; campaignPolls2017: unknown },
): SimulationData {
  const data = parseData(raw)
  campaignPollsOf(reference2012Of(data))
  campaignPollsOf(data.reference2022)
  campaignPollsOf(data.reference2017)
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
