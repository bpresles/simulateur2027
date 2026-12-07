import { newestFirst } from './pollAverage'
import type { CandidateId, Entrant, Fieldwork, PollUsage, SourceLink } from './types'

export interface ChoiceUncertaintyPoll {
  id: string
  institute: string
  fieldwork: Fieldwork
  sampleSize: number
  overall: number
  note: string
  source: SourceLink
}

export interface CandidateChoiceUncertaintyRow {
  candidateId: CandidateId
  firstRoundScore: number
  uncertaintyMean: number
  certaintyMean: number
  pollCount: number
  byPoll: Record<string, number | null>
}

export interface ChoiceUncertaintySummary {
  measuringPolls: ChoiceUncertaintyPoll[]
  notMeasuringInstitutes: string[]
  totalActivePolls: number
  overallMean: number | null
  overallCertaintyMean: number | null
  rows: CandidateChoiceUncertaintyRow[]
  unmeasuredCandidates: CandidateId[]
}

const isActivePoll = (u: PollUsage) =>
  u.status !== 'excluded' && u.status !== 'out-of-window' && u.status !== 'superseded'

/**
 * Agrège la part des électeurs de 1er tour déclarant pouvoir encore changer d'avis
 * (« incertitude du choix ») en calculant la moyenne simple parmi les seuls instituts qui
 * évaluent et publient cet indicateur. Pure fonction descriptive, sans impact sur le calcul.
 */
export function summarizeChoiceUncertainty(
  pollUsage: PollUsage[],
  entrants: Entrant[],
): ChoiceUncertaintySummary {
  const active = pollUsage.filter(isActivePoll).sort((a, b) => newestFirst(a.poll, b.poll))

  const measuringRaw = active.filter((u) => u.poll.choiceUncertainty !== undefined)
  const measuringPolls: ChoiceUncertaintyPoll[] = measuringRaw.map((u) => {
    const cu = u.poll.choiceUncertainty!
    return {
      id: u.poll.id,
      institute: u.poll.institute,
      fieldwork: u.poll.fieldwork,
      sampleSize: u.poll.sampleSize,
      overall: cu.overall,
      note: cu.note,
      source: cu.source,
    }
  })
  const notMeasuringInstitutes = active
    .filter((u) => u.poll.choiceUncertainty === undefined)
    .map((u) => u.poll.institute)

  const overallMean =
    measuringPolls.length > 0
      ? measuringPolls.reduce((sum, p) => sum + p.overall, 0) / measuringPolls.length
      : null
  const overallCertaintyMean = overallMean === null ? null : 100 - overallMean

  const rows: CandidateChoiceUncertaintyRow[] = []
  const unmeasuredCandidates: CandidateId[] = []

  for (const entrant of entrants) {
    let sum = 0
    let count = 0
    const byPoll: Record<string, number | null> = {}

    for (const u of measuringRaw) {
      const cu = u.poll.choiceUncertainty!
      const val = Object.hasOwn(cu.byCandidate, entrant.id) ? cu.byCandidate[entrant.id]! : null
      byPoll[u.poll.id] = val
      if (val !== null) {
        sum += val
        count += 1
      }
    }

    if (count > 0) {
      const uncertaintyMean = sum / count
      rows.push({
        candidateId: entrant.id,
        firstRoundScore: entrant.score,
        uncertaintyMean,
        certaintyMean: 100 - uncertaintyMean,
        pollCount: count,
        byPoll,
      })
    } else {
      unmeasuredCandidates.push(entrant.id)
    }
  }

  return {
    measuringPolls,
    notMeasuringInstitutes,
    totalActivePolls: active.length,
    overallMean,
    overallCertaintyMean,
    rows,
    unmeasuredCandidates,
  }
}
