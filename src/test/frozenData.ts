// Instantanés figés des sondages : les tests qui vérifient des chiffres précis (scores, instituts,
// identifiants de sondages, effectifs, dates) s'appuient dessus, pour ne pas casser à chaque
// synchronisation quotidienne des données vivantes (polls-2027.json, polls-history-2027.json).
// Les tests sur `simulationData` ne doivent vérifier que des invariants (validité, sommes, tris…).
import { parseData } from '../infra/data/parsers'
import frozenPolls from '../data/__fixtures__/polls-2027-20261018.json'
import frozenPollsDecember from '../data/__fixtures__/polls-2027-20261210.json'
import frozenPollHistoryDecember from '../data/__fixtures__/polls-history-2027-20261210.json'
import frozenChoiceUncertaintyDecember from '../data/__fixtures__/choice-uncertainty-2027-20261210.json'
import campaignPolls2017 from '../data/campaign-polls-2017.json'
import campaignPolls2022 from '../data/campaign-polls-2022.json'
import reference2012 from '../data/reference-2012.json'
import reference2017 from '../data/reference-2017.json'
import reference2022 from '../data/reference-2022.json'
import transfers from '../data/transfers-legislatives-2024.json'
import declaredTransfers from '../data/transfers-2027-declared.json'
import secondRoundDropout from '../data/second-round-dropout.json'
import secondRoundPollBias from '../data/second-round-poll-bias.json'

const staticData = {
  reference2022,
  reference2017,
  reference2012,
  campaignPolls2022,
  campaignPolls2017,
  transfers,
  declaredTransfers,
  secondRoundDropout,
  secondRoundPollBias,
}

/** Sondages au 18/10/2026, sans historique. */
export const frozenData = parseData({
  polls: frozenPolls,
  pollHistory: { description: 'Historique figé pour les tests', polls: [] },
  ...staticData,
})

/** Sondages et historique au 10/12/2026 (avec l'incertitude du choix d'Ifop-Fiducial et d'Elabe). */
export const frozenDataDecember = parseData({
  polls: frozenPollsDecember,
  choiceUncertainty: frozenChoiceUncertaintyDecember,
  pollHistory: frozenPollHistoryDecember,
  ...staticData,
})
