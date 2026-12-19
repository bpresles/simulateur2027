import { choiceUncertaintyKey } from '../choiceUncertainty/attach'
import { BLOCS } from './types'
import type {
  LegislativeDuelPolls2024Data,
  PastElectionReference,
  PollsData,
  Reference2012,
  Reference2017,
  Reference2022,
  SecondRoundReferenceMatricesData,
  SimulationData,
} from './types'

function validatePastPollScores(label: string, ref: PastElectionReference, ids: Set<string>): string[] {
  const errors: string[] = []
  for (const poll of ref.polls) {
    for (const id of Object.keys(poll.scores)) {
      if (!ids.has(id)) errors.push(`${label} ${poll.institute} : candidat inconnu « ${id} »`)
    }
  }
  return errors
}

function validatePastCampaign(label: string, ref: PastElectionReference, ids: Set<string>): string[] {
  const errors: string[] = []
  const campaign = ref.campaignPolls
  // Absent du noyau initial : contrôlé par la racine de validation, les scripts et les tests d'intégration.
  if (!campaign) return errors
  const known = new Set([...ids, ...campaign.otherCandidates.map((c) => c.id)])
  for (const id of [...campaign.require, ...campaign.exclude]) {
    if (!known.has(id)) errors.push(`Campagne ${label} : candidat inconnu « ${id} » dans le filtre`)
  }
  for (const poll of campaign.polls) {
    if (poll.fieldwork.start > poll.fieldwork.end) errors.push(`Campagne ${label} ${poll.institute} : dates inversées`)
    for (const h of poll.hypotheses) {
      for (const id of Object.keys(h.scores)) {
        if (!known.has(id)) errors.push(`Campagne ${label} ${poll.institute}/${h.id} : candidat inconnu « ${id} »`)
      }
    }
  }
  return errors
}

function validatePastElection(label: string, ref: PastElectionReference): string[] {
  const ids = new Set(ref.candidates.map((c) => c.id))
  const errors = [...validatePastPollScores(label, ref, ids), ...validatePastCampaign(label, ref, ids)]
  const totalVotes = ref.candidates.reduce((s, c) => s + c.votes, 0)
  if (totalVotes !== ref.expressed) errors.push(`${label} : total des voix ${totalVotes} ≠ exprimés`)
  if (!(ref.expressed <= ref.voters && ref.voters <= ref.registered))
    errors.push(`${label} : 1er tour incohérent (exprimés ≤ votants ≤ inscrits attendu)`)
  return errors
}

/** Identifiants des candidats connus (simulés ou non) et des candidats principaux. */
interface CandidateIds {
  simulated: Set<string>
  main: Set<string>
  known: Set<string>
}

function validateMinorTransfers(c: PollsData['candidates'][number], main: Set<string>): string[] {
  const errors: string[] = []
  const minorTransfers = c.minor?.transfers ?? []
  if (new Set(minorTransfers.map((t) => t.id)).size !== minorTransfers.length)
    errors.push(`${c.id} : répartitions en double`)
  for (const t of minorTransfers) {
    for (const p of t.parts) {
      if (!main.has(p.id))
        errors.push(`${c.id}/${t.id} : report vers « ${p.id} », qui n'est pas un candidat principal`)
    }
  }
  return errors
}

function validateCandidate(c: PollsData['candidates'][number], profileIds: Set<string>, main: Set<string>): string[] {
  const errors: string[] = []
  if (c.duelProfile && !profileIds.has(c.duelProfile)) errors.push(`${c.id} : profil inconnu « ${c.duelProfile} »`)
  errors.push(...validateMinorTransfers(c, main))
  if (c.minor && c.isRN) errors.push(`${c.id} : le candidat RN ne peut pas être un petit candidat`)
  if (!c.bloc && !c.minor) errors.push(`${c.id} : un candidat principal doit avoir un bloc`)
  return errors
}

function validateCandidates(data: SimulationData, ids: CandidateIds): string[] {
  const { polls, transfers } = data
  const errors: string[] = []
  const profileIds = new Set(transfers.profiles.map((p) => p.id))
  for (const c of polls.candidates) errors.push(...validateCandidate(c, profileIds, ids.main))
  if (polls.candidates.filter((c) => c.isRN).length !== 1) errors.push('Il faut exactement un candidat marqué isRN')
  for (const c of polls.otherCandidates) {
    if (ids.simulated.has(c.id)) errors.push(`${c.id} : à la fois candidat simulé et non simulé`)
  }
  return errors
}

function validateHypothesisSets(polls: PollsData, ids: CandidateIds): string[] {
  const errors: string[] = []
  const { simulated, main, known } = ids
  for (const set of polls.hypothesisSets) {
    for (const id of [...set.require, ...set.exclude]) {
      if (!known.has(id)) errors.push(`Jeu d'hypothèses ${set.id} : candidat inconnu « ${id} »`)
      else if (simulated.has(id) && !main.has(id) && (set.default || !set.require.includes(id)))
        errors.push(`Jeu d'hypothèses ${set.id} : petit candidat « ${id} »`)
    }
  }
  if (polls.hypothesisSets.filter((s) => s.default).length !== 1) errors.push('Il faut exactement un jeu par défaut')
  return errors
}

function validateAlliances(polls: PollsData, simulated: Set<string>): string[] {
  const errors: string[] = []
  for (const a of polls.alliances) {
    for (const id of a.members) {
      if (!simulated.has(id)) errors.push(`Alliance ${a.id} : candidat non simulé « ${id} »`)
      else if (!polls.candidates.find((c) => c.id === id)!.bloc)
        errors.push(`Alliance ${a.id} : candidat sans bloc « ${id} »`)
    }
    if (!a.members.includes(a.leader)) errors.push(`Alliance ${a.id} : le leader n'est pas membre`)
  }
  return errors
}

function validateFirstRoundPolls(polls: PollsData, known: Set<string>): string[] {
  const errors: string[] = []
  for (const poll of polls.polls) {
    if (poll.fieldwork.start > poll.fieldwork.end) errors.push(`${poll.id} : dates de terrain inversées`)
    for (const h of poll.hypotheses) {
      for (const id of Object.keys(h.scores)) {
        if (!known.has(id)) errors.push(`${poll.id}/${h.id} : candidat inconnu « ${id} »`)
      }
    }
  }
  return errors
}

function validateChoiceUncertainty(data: SimulationData, known: Set<string>): string[] {
  const errors: string[] = []
  const seenChoiceUncertainty = new Set<string>()
  for (const e of data.choiceUncertainty.entries) {
    const label = `Incertitude du choix ${e.institute} ${e.fieldworkEnd}`
    const key = choiceUncertaintyKey(e)
    if (seenChoiceUncertainty.has(key)) errors.push(`${label} : saisie en double`)
    seenChoiceUncertainty.add(key)
    const ids = Object.keys(e.byCandidate)
    if (ids.length === 0) errors.push(`${label} : byCandidate vide`)
    for (const id of ids) {
      if (!known.has(id)) errors.push(`${label} : candidat inconnu « ${id} »`)
    }
  }
  return errors
}

function validateSecondRoundPolls(polls: PollsData, simulated: Set<string>): string[] {
  const errors: string[] = []
  for (const p of polls.secondRoundPolls) {
    const ids = Object.keys(p.scores)
    if (ids.length !== 2 || ids.some((id) => !simulated.has(id)))
      errors.push(`Sondage de 2nd tour ${p.institute} invalide`)
    if ((p.noIntention?.undecided ?? 0) > (p.noIntention?.share ?? 100)) {
      errors.push(`Sondage de 2nd tour ${p.institute} : plus d'indécis que de personnes sans intention de vote`)
    }
  }
  return errors
}

function validateNewVoters(data: SimulationData): string[] {
  const errors: string[] = []
  const finalists = data.reference2022.secondRound.candidates
  const { ifop2022, insee } = data.secondRoundDropout.newVoters
  const ifopLists = [ifop2022.abstainedFirstRound, ifop2022.abstainersVote, ifop2022.allVotersVote]
  if (ifopLists.some((l) => l.some((s) => !finalists.some((c) => c.id === s.id))))
    errors.push('Nouveaux votants : un finaliste de l’Ifop n’est pas un finaliste de 2022')
  for (const l of [ifop2022.abstainersVote, ifop2022.allVotersVote]) {
    if (Math.abs(l.reduce((t, s) => t + s.share, 0) - 100) > 1e-9)
      errors.push('Nouveaux votants : parts Ifop de total ≠ 100 %')
  }
  for (const y of insee) {
    if (Math.abs(y.bothRounds + y.firstOnly + y.secondOnly + y.neither - 100) > 0.5)
      errors.push(`Nouveaux votants : parts Insee ${y.year} de total éloigné de 100 %`)
  }
  return errors
}

function validateSecondRound2012(reference2012: Reference2012): string[] {
  const errors: string[] = []
  const t2 = reference2012.secondRound
  if (t2.voters - t2.blankOrInvalid !== t2.expressed)
    errors.push('2012 : 2nd tour incohérent (votants − blancs et nuls ≠ exprimés)')
  if (t2.candidates.reduce((t, c) => t + c.votes, 0) !== t2.expressed)
    errors.push('2012 : total des voix des finalistes ≠ exprimés du 2nd tour')
  if (t2.voters > t2.registered) errors.push('2012 : 2nd tour incohérent (votants > inscrits)')
  return errors
}

function validateSecondRoundOf(label: string, ref: Reference2017 | Reference2022): string[] {
  const errors: string[] = []
  const t2 = ref.secondRound
  const r1Ids = new Set(ref.candidates.map((c) => c.id))
  if (t2.candidates.some((c) => !r1Ids.has(c.id))) errors.push(`2nd tour ${label} : finaliste inconnu du 1er tour`)
  if (t2.candidates.reduce((t, c) => t + c.votes, 0) !== t2.expressed)
    errors.push(`${label} : total des voix des finalistes ≠ exprimés du 2nd tour`)
  if (t2.voters - t2.blank - t2.invalid !== t2.expressed)
    errors.push(`${label} : 2nd tour incohérent (votants − blancs − nuls ≠ exprimés)`)
  if (t2.voters > t2.registered) errors.push(`${label} : 2nd tour incohérent (votants > inscrits)`)
  return errors
}

type FidelityRow = { loyal: number; cross: number; abstention: number }

function checkFidelity(label: string, f: FidelityRow): string[] {
  if (Math.abs(f.loyal + f.cross + f.abstention - 100) > 0.01)
    return [`Fidélité ${label} : total ${f.loyal + f.cross + f.abstention} ≠ 100`]
  return []
}

/** Vérification des fidélités (total 100 %). */
function validateFidelities(data: SimulationData, simulated: Set<string>): string[] {
  const { transfers, declaredTransfers } = data
  const errors: string[] = []
  errors.push(...checkFidelity('défaut', transfers.fidelity.default))
  for (const [id, f] of Object.entries(transfers.fidelity.byCandidate)) {
    if (!simulated.has(id)) errors.push(`Fidélité : candidat inconnu « ${id} »`)
    errors.push(...checkFidelity(id, f))
  }
  errors.push(...checkFidelity('déclarée défaut', declaredTransfers.fidelity.default))
  for (const [id, f] of Object.entries(declaredTransfers.fidelity.byCandidate)) {
    if (!simulated.has(id)) errors.push(`Fidélité déclarée : candidat inconnu « ${id} »`)
    errors.push(...checkFidelity(`déclarée ${id}`, f))
  }
  return errors
}

/** Vérification des profils de reports (total 100 %). */
function validateTransferProfiles(data: SimulationData): string[] {
  const { transfers, declaredTransfers } = data
  const errors: string[] = []
  for (const profile of transfers.profiles) {
    for (const b of BLOCS) {
      const row = profile.rows[b]
      const sum = row.finalist + row.rn + row.abstention
      if (Math.abs(sum - 100) > 0.01) errors.push(`Reports ${profile.id}/${b} : total ${sum} ≠ 100`)
    }
  }
  for (const b of BLOCS) {
    const row = transfers.presidentialCenterRn.rows[b]
    const sum = row.finalist + row.rn + row.abstention
    if (Math.abs(sum - 100) > 0.01) errors.push(`Reports présidentiels centre-RN/${b} : total ${sum} ≠ 100`)
    const nr = transfers.nonRnPresidential.leftVsCenterRight[b]
    const nrSum = nr.left + nr.right + nr.abstention
    if (Math.abs(nrSum - 100) > 0.01) errors.push(`Reports hors-RN/${b} : total ${nrSum} ≠ 100`)
  }
  errors.push(...validateDeclaredProfiles(declaredTransfers))
  return errors
}

function validateDeclaredProfiles(declaredTransfers: SimulationData['declaredTransfers']): string[] {
  const errors: string[] = []
  for (const [pid, rows] of Object.entries(declaredTransfers.profiles)) {
    for (const b of BLOCS) {
      const row = rows[b]
      const sum = row.finalist + row.rn + row.abstention
      if (Math.abs(sum - 100) > 0.01) errors.push(`Reports déclarés 2027 ${pid}/${b} : total ${sum} ≠ 100`)
    }
  }
  return errors
}

function validateLegislativeAggregates(data: SimulationData): string[] {
  const errors: string[] = []
  const dropout = data.secondRoundDropout
  for (const profile of data.transfers.profiles) {
    const agg = dropout.legislatives2024.profiles[profile.id]
    if (!agg) errors.push(`Agrégats 2024 : profil « ${profile.id} » absent`)
    else {
      const votes = Object.values(agg.firstRoundVotesByBloc).reduce((t, v) => t + v, 0)
      if (Math.abs(votes - agg.firstRoundExpressed) > agg.constituenciesCount * 5)
        errors.push(`Agrégats 2024 ${profile.id} : voix par bloc ≠ exprimés du 1er tour`)
      if (Math.abs(agg.secondRoundVotes.finalist + agg.secondRoundVotes.rn - agg.secondRoundExpressed) > agg.constituenciesCount * 5)
        errors.push(`Agrégats 2024 ${profile.id} : voix du finaliste et du RN ≠ exprimés du 2nd tour`)
    }
  }
  return errors
}

function validatePresidentialDropout(data: SimulationData): string[] {
  const errors: string[] = []
  for (const e of data.secondRoundDropout.presidential.elections) {
    for (const [label, r] of [
      ['1er tour', e.firstRound],
      ['2nd tour', e.secondRound],
    ] as const) {
      if (!(r.expressed <= r.voters && r.voters <= r.registered))
        errors.push(`Abandon ${e.year} ${label} : incohérent (exprimés ≤ votants ≤ inscrits attendu)`)
    }
  }
  return errors
}

function validatePollBiasPhase(
  e: SimulationData['secondRoundPollBias']['elections'][number],
  p: SimulationData['secondRoundPollBias']['elections'][number]['polls'][number],
): string[] {
  const errors: string[] = []
  if (Math.abs(p.antiRn + p.rn - 100) > 0.51)
    errors.push(`Écart des sondages ${e.year} ${p.institute} ${p.end} : scores ≠ 100`)
  if (p.phase === 'avantPremierTour' && p.end >= e.electionDate)
    errors.push(`Écart des sondages ${e.year} ${p.institute} ${p.end} : avantPremierTour postérieur au 1er tour`)
  if (p.phase === 'entreDeuxTours' && (p.end < e.electionDate || p.end >= e.secondRoundDate))
    errors.push(`Écart des sondages ${e.year} ${p.institute} ${p.end} : entreDeuxTours hors [1er tour ; 2nd tour[`)
  return errors
}

function validatePollBias(data: SimulationData): string[] {
  const errors: string[] = []
  for (const e of data.secondRoundPollBias.elections) {
    if (Math.abs(e.result.antiRn + e.result.rn - 100) > 0.01)
      errors.push(`Écart des sondages ${e.year} : résultat ≠ 100`)
    for (const p of e.polls) errors.push(...validatePollBiasPhase(e, p))
  }
  return errors
}

/** Contrôles de cohérence entre fichiers, que Zod ne peut pas exprimer seul. */
export function validateData(data: SimulationData): string[] {
  const { polls, reference2022, reference2017, reference2012 } = data
  const simulated = new Set(polls.candidates.map((c) => c.id))
  const main = new Set(polls.candidates.filter((c) => !c.minor).map((c) => c.id))
  const known = new Set([...simulated, ...polls.otherCandidates.map((c) => c.id)])
  const ids: CandidateIds = { simulated, main, known }

  return [
    ...validateCandidates(data, ids),
    ...validateHypothesisSets(polls, ids),
    ...validateAlliances(polls, simulated),
    ...validateFirstRoundPolls(polls, known),
    ...validateChoiceUncertainty(data, known),
    ...validateSecondRoundPolls(polls, simulated),
    ...validateNewVoters(data),
    ...validatePastElection('2022', reference2022),
    ...validatePastElection('2017', reference2017),
    ...(reference2012 ? validatePastElection('2012', reference2012) : []),
    ...(reference2012 ? validateSecondRound2012(reference2012) : []),
    ...validateSecondRoundOf('2022', reference2022),
    ...validateSecondRoundOf('2017', reference2017),
    ...validateFidelities(data, simulated),
    ...validateTransferProfiles(data),
    ...validateLegislativeAggregates(data),
    ...validatePresidentialDropout(data),
    ...validatePollBias(data),
  ]
}

type MatricesSurvey = SecondRoundReferenceMatricesData['surveys'][number]
type MatricesRow = SecondRoundReferenceMatricesData['rows']['2017'][number]

/** Enquête déclarée et de l'année attendue ; `what` précède le libellé (ex. « Matrices 2nd tour 2017/X »). */
function checkSurveyYear(
  what: string,
  surveyId: string,
  yearNum: number,
  surveyById: Map<string, MatricesSurvey>,
): string[] {
  const survey = surveyById.get(surveyId)
  if (!survey) return [`${what} : enquête non déclarée « ${surveyId} »`]
  if (survey.year !== yearNum) return [`${what} : enquête « ${surveyId} » d'une autre année`]
  return []
}

function validateMatricesRow(
  year: string,
  yearNum: number,
  row: MatricesRow,
  surveyById: Map<string, MatricesSurvey>,
): string[] {
  const errors: string[] = []
  const entries = Object.entries(row.bySurvey)
  if (!entries.some(([, v]) => v !== null)) {
    errors.push(`Matrices 2nd tour ${year}/${row.candidateId} : aucune enquête renseignée`)
  }
  for (const [surveyId, triplet] of entries) {
    errors.push(...checkSurveyYear(`Matrices 2nd tour ${year}/${row.candidateId}`, surveyId, yearNum, surveyById))
    if (triplet !== null) {
      const sum = triplet.antiRn + triplet.rn + triplet.nonExpressed
      if (Math.abs(sum - 100) > 1) {
        errors.push(`Matrices 2nd tour ${year}/${row.candidateId}/${surveyId} : somme ${sum} hors [99 ; 101]`)
      }
    }
  }
  return errors
}

function validateMatricesYear(
  matrices: SecondRoundReferenceMatricesData,
  year: '2017' | '2022',
  refIds: Set<string>,
  surveyById: Map<string, MatricesSurvey>,
): string[] {
  const errors: string[] = []
  const yearNum = Number(year)
  const seenCandidates = new Set<string>()
  for (const row of matrices.rows[year]) {
    if (!refIds.has(row.candidateId)) {
      errors.push(`Matrices 2nd tour ${year} : candidat inconnu « ${row.candidateId} »`)
    }
    if (seenCandidates.has(row.candidateId)) {
      errors.push(`Matrices 2nd tour ${year} : candidat en double « ${row.candidateId} »`)
    }
    seenCandidates.add(row.candidateId)
    errors.push(...validateMatricesRow(year, yearNum, row, surveyById))
  }

  const part = matrices.participation[year]
  errors.push(...checkSurveyYear(`Participation 2nd tour ${year}`, part.surveyId, yearNum, surveyById))
  for (const candidateId of Object.keys(part.abstentionPctByCandidate)) {
    if (!refIds.has(candidateId)) {
      errors.push(`Participation 2nd tour ${year} : candidat inconnu « ${candidateId} »`)
    }
  }
  return errors
}

/** Contrôles croisés des matrices de référence 2017–2022 (somme à 100 ± 1 pt, candidats et enquêtes déclarés). */
export function validateSecondRoundReferenceMatrices(
  matrices: SecondRoundReferenceMatricesData,
  refs: { '2017': Pick<Reference2017, 'candidates'>; '2022': Pick<Reference2022, 'candidates'> },
): string[] {
  const errors: string[] = []
  const surveyById = new Map<string, MatricesSurvey>()
  for (const s of matrices.surveys) {
    if (surveyById.has(s.id)) errors.push(`Matrices 2nd tour : enquête en double « ${s.id} »`)
    surveyById.set(s.id, s)
    if (s.fieldwork.start > s.fieldwork.end) errors.push(`Matrices 2nd tour ${s.id} : dates de terrain inversées`)
  }

  for (const year of ['2017', '2022'] as const) {
    const refIds = new Set(refs[year].candidates.map((c) => c.id))
    errors.push(...validateMatricesYear(matrices, year, refIds, surveyById))
  }

  const abs2022 = matrices.abstainers['2022']
  errors.push(...checkSurveyYear('Abstentionnistes 2022', abs2022.surveyId, 2022, surveyById))
  const absSum = abs2022.expressedSplit.antiRn + abs2022.expressedSplit.rn
  if (Math.abs(absSum - 100) > 1) {
    errors.push(`Abstentionnistes 2022 : somme exprimée ${absSum} hors [99 ; 101]`)
  }

  return errors
}

type LegislativeDuelPoll = LegislativeDuelPolls2024Data['polls'][number]

function validateLegislativeDuelPoll(poll: LegislativeDuelPoll, firstRound: string, secondRound: string): string[] {
  const errors: string[] = []
  if (poll.fieldwork.start > poll.fieldwork.end) {
    errors.push(`Législatives 2024 ${poll.id} : dates de terrain inversées`)
  }
  if (poll.fieldwork.start < firstRound || poll.fieldwork.end >= secondRound) {
    errors.push(`Législatives 2024 ${poll.id} : terrain hors entre-deux-tours [${firstRound} ; ${secondRound}[`)
  }
  const [c1, c2] = poll.candidates
  if (c1.party === c2.party) {
    errors.push(`Législatives 2024 ${poll.id} : les deux candidats du duel ont le même parti « ${c1.party} »`)
  }
  const pollSum = c1.pollScore + c2.pollScore
  if (Math.abs(pollSum - 100) > 0.51) {
    errors.push(`Législatives 2024 ${poll.id} : somme des scores du sondage ${pollSum} ≠ 100`)
  }
  const officialSum = c1.officialScore + c2.officialScore
  if (Math.abs(officialSum - 100) > 0.05) {
    errors.push(`Législatives 2024 ${poll.id} : somme des résultats officiels ${officialSum} ≠ 100`)
  }
  return errors
}

function validateCandidateParties(data: LegislativeDuelPolls2024Data, simulatedIds: Set<string>): string[] {
  const errors: string[] = []
  for (const id of Object.keys(data.candidateParties)) {
    if (!simulatedIds.has(id)) {
      errors.push(`Législatives 2024 candidateParties : candidat inconnu « ${id} »`)
    }
  }
  for (const id of simulatedIds) {
    if (!(id in data.candidateParties)) {
      errors.push(`Législatives 2024 candidateParties : candidat simulé manquant « ${id} »`)
    }
  }
  return errors
}

/** Contrôles croisés sur les sondages de circonscription d'entre-deux-tours des législatives 2024 (P4). */
export function validateLegislativeDuelPolls2024(
  data: LegislativeDuelPolls2024Data,
  polls: Pick<PollsData, 'candidates'>,
): string[] {
  const errors: string[] = []
  const { firstRound, secondRound } = data.electionDates
  if (firstRound >= secondRound) {
    errors.push('Législatives 2024 : dates des deux tours inversées')
  }

  errors.push(...validateCandidateParties(data, new Set(polls.candidates.map((c) => c.id))))

  const seenIds = new Set<string>()
  for (const poll of data.polls) {
    if (seenIds.has(poll.id)) errors.push(`Législatives 2024 : identifiant en doublon « ${poll.id} »`)
    seenIds.add(poll.id)
    errors.push(...validateLegislativeDuelPoll(poll, firstRound, secondRound))
  }

  return errors
}
