// Données figées du 10/12/2026 reconstruites avec le `parseData` fourni : `vi.mock` du module de données doit
// pouvoir les construire à partir du module réel, sans repasser par le module simulé (qui importerait `frozenData.ts`).
import frozenPollsDecember from '../../data/__fixtures__/polls-2027-20261210.json'
import frozenPollHistoryDecember from '../../data/__fixtures__/polls-history-2027-20261210.json'
import frozenChoiceUncertaintyDecember from '../../data/__fixtures__/choice-uncertainty-2027-20261210.json'
import reference2012 from '../../data/reference-2012.json'
import reference2017 from '../../data/reference-2017.json'
import reference2022 from '../../data/reference-2022.json'
import transfers from '../../data/transfers-legislatives-2024.json'
import declaredTransfers from '../../data/transfers-2027-declared.json'
import secondRoundDropout from '../../data/second-round-dropout.json'
import secondRoundPollBias from '../../data/second-round-poll-bias.json'

type ParseData = typeof import('../../infra/data/parsers').parseData

export const buildFrozenDecember = (parseData: ParseData): ReturnType<ParseData> =>
  parseData({
    polls: frozenPollsDecember,
    choiceUncertainty: frozenChoiceUncertaintyDecember,
    pollHistory: frozenPollHistoryDecember,
    reference2022,
    reference2017,
    reference2012,
    transfers,
    declaredTransfers,
    secondRoundDropout,
    secondRoundPollBias,
  })
