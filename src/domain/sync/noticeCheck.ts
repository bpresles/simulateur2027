import type { Poll, PollSource, SecondRoundPoll } from '../shared/types'
import { canonicalInstitute } from '../polls/identity'

/** Duels de 2nd tour d'une même vague (institut, fin de terrain, source) dont la part sans intention manque. */
export interface MissingNoIntentionWave {
  institute: string
  end: string
  url: string
  duels: SecondRoundPoll[]
}

/** Regroupe par vague (institut canonique, fin de terrain, source) les duels sans part sans intention de vote. */
export function groupMissingByWave(missing: SecondRoundPoll[]): MissingNoIntentionWave[] {
  const byWave = new Map<string, MissingNoIntentionWave>()
  for (const d of missing) {
    const key = `${canonicalInstitute(d.institute)} | ${d.fieldwork.end} | ${d.url}`
    const wave = byWave.get(key)
    if (wave) wave.duels.push(d)
    else byWave.set(key, { institute: canonicalInstitute(d.institute), end: d.fieldwork.end, url: d.url, duels: [d] })
  }
  return [...byWave.values()]
}

/** Lien à proposer pour saisir une vague : synthèse, à défaut notice, à défaut première source. */
export const preferredSource = (poll: Pick<Poll, 'sources'>): PollSource | undefined =>
  poll.sources.find((s) => s.kind === 'synthese') ?? poll.sources.find((s) => s.kind === 'notice') ?? poll.sources[0]
