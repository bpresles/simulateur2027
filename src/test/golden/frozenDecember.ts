// Données figées du 10/12/2026 reconstruites avec le `parseData` fourni : `vi.mock` du module de données doit
// pouvoir les construire à partir du module réel, sans repasser par le module simulé (qui importerait `frozenData.ts`).
import frozenPollsDecember from '../../data/__fixtures__/polls-2027-20261210.json'
import frozenPollHistoryDecember from '../../data/__fixtures__/polls-history-2027-20261210.json'
import frozenChoiceUncertaintyDecember from '../../data/__fixtures__/choice-uncertainty-2027-20261210.json'
import campaignPolls2017 from '../../data/campaign-polls-2017.json'
import campaignPolls2022 from '../../data/campaign-polls-2022.json'
import reference2012 from '../../data/reference-2012.json'
import reference2017 from '../../data/reference-2017.json'
import reference2022 from '../../data/reference-2022.json'
import transfers from '../../data/transfers-legislatives-2024.json'
import declaredTransfers from '../../data/transfers-2027-declared.json'
import secondRoundDropout from '../../data/second-round-dropout.json'
import secondRoundPollBias from '../../data/second-round-poll-bias.json'

type ParseData = typeof import('../../infra/data/parsers').parseData

/** Entrée brute du noyau (racine simulateur) : sans référence 2012 ni sondages de campagne. */
const coreRaw = {
  polls: frozenPollsDecember,
  choiceUncertainty: frozenChoiceUncertaintyDecember,
  pollHistory: frozenPollHistoryDecember,
  reference2022,
  reference2017,
  transfers,
  declaredTransfers,
  secondRoundDropout,
  secondRoundPollBias,
}

/** Données figées complètes (racine de validation) : noyau + référence 2012 + sondages de campagne. */
export const buildFrozenDecember = (parseData: ParseData): ReturnType<ParseData> =>
  parseData({ ...coreRaw, reference2012, campaignPolls2022, campaignPolls2017 })

/** Données figées du noyau seul (racine simulateur). */
export const buildFrozenDecemberCore = (parseData: ParseData): ReturnType<ParseData> => parseData(coreRaw)
