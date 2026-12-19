import type { SimulationDataValidator } from '../../application/sync/ports'
import campaignPolls2017 from '../../data/campaign-polls-2017.json'
import campaignPolls2022 from '../../data/campaign-polls-2022.json'
import reference2012 from '../../data/reference-2012.json'
import reference2017 from '../../data/reference-2017.json'
import reference2022 from '../../data/reference-2022.json'
import secondRoundDropout from '../../data/second-round-dropout.json'
import secondRoundPollBias from '../../data/second-round-poll-bias.json'
import declaredTransfers from '../../data/transfers-2027-declared.json'
import transfers from '../../data/transfers-legislatives-2024.json'
import { parseHistoricalData } from './parsers'

/** Même validation que l'application (zod puis contrôles croisés), avec les JSON de référence embarqués, campagnes comprises. */
export const staticDataValidator: SimulationDataValidator = {
  validate: ({ polls, choiceUncertainty, pollHistory }) => {
    parseHistoricalData({
      polls,
      choiceUncertainty,
      pollHistory,
      reference2022,
      reference2017,
      reference2012,
      campaignPolls2022,
      campaignPolls2017,
      transfers,
      declaredTransfers,
      secondRoundDropout,
      secondRoundPollBias,
    })
  },
}
