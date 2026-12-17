import { canonicalInstitute } from '../polls/identity'
import type { ChoiceUncertaintyEntry, PollsData } from '../shared/types'

export const choiceUncertaintyKey = (e: { institute: string; fieldworkEnd: string }) =>
  `${canonicalInstitute(e.institute)}|${e.fieldworkEnd}`

/**
 * Rattache à chaque sondage la saisie d'incertitude du choix de sa vague (institut canonique + fin de
 * terrain). Les saisies dont la vague n'est plus dans les sondages sont ignorées.
 */
export function attachChoiceUncertainty(polls: PollsData, entries: ChoiceUncertaintyEntry[]): PollsData {
  const byKey = new Map(entries.map((e) => [choiceUncertaintyKey(e), e]))
  return {
    ...polls,
    polls: polls.polls.map((p) => {
      const entry = byKey.get(choiceUncertaintyKey({ institute: p.institute, fieldworkEnd: p.fieldwork.end }))
      if (!entry) return p
      const { institute: _institute, fieldworkEnd: _fieldworkEnd, ...choiceUncertainty } = entry
      return { ...p, choiceUncertainty }
    }),
  }
}
