import type { SimulationDataValidator } from '../../application/sync/ports'
import reference2012 from '../../data/reference-2012.json'
import reference2017 from '../../data/reference-2017.json'
import reference2022 from '../../data/reference-2022.json'
import secondRoundDropout from '../../data/second-round-dropout.json'
import secondRoundPollBias from '../../data/second-round-poll-bias.json'
import declaredTransfers from '../../data/transfers-2027-declared.json'
import transfers from '../../data/transfers-legislatives-2024.json'
import { parseData } from './parsers'

/** Même validation que l'application (zod puis contrôles croisés), avec les JSON de référence embarqués. */
export const staticDataValidator: SimulationDataValidator = {
  validate: ({ polls, choiceUncertainty, pollHistory }) => {
    parseData({
      polls,
      choiceUncertainty,
      pollHistory,
      reference2022,
      reference2017,
      reference2012,
      transfers,
      declaredTransfers,
      secondRoundDropout,
      secondRoundPollBias,
    })
  },
}
