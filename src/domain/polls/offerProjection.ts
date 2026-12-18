import { addNormalizedShares, cleanPairAddition, normalize, pairDeltas, pollWeight } from './pollAverage'
import type { Bloc, Candidate, CandidateId, Hypothesis, Poll } from '../shared/types'

type Scores = Record<CandidateId, number>

/**
 * Transfert mesuré pour un candidat x sur paires propres intra-institut (`|H_avec \ H_sans| = 1`,
 * `H_sans \ H_avec = ∅`). `shares[y]` = part des voix de x qui va vers y quand x se retire (ou que x
 * prélève à y quand x s'ajoute), total 1.
 */
export interface PairTransfer {
  shares: Record<CandidateId, number>
  pairs: { institute: string; without: string; with: string }[]
  /** Score moyen observé de x dans les hypothèses qui le testent (pondéré fraîcheur/échantillon). */
  meanShare: number
}

export interface PairTransferModel {
  byCandidate: Record<CandidateId, PairTransfer>
}

type PairRef = { institute: string; without: string; with: string }

/** Score moyen observé de chaque candidat simulé dans ce sondage, cumulé pondéré par `w`. */
function accumulateMeanScores(
  poll: Pick<Poll, 'hypotheses'>,
  simulated: ReadonlySet<CandidateId>,
  w: number,
  scoreAcc: Record<CandidateId, { sum: number; weight: number }>,
): void {
  const perCand = new Map<CandidateId, number[]>()
  for (const h of poll.hypotheses) {
    const norm = normalize(h.scores)
    for (const [id, v] of Object.entries(norm)) {
      if (!simulated.has(id) || id in (h.replacing ?? {})) continue
      const list = perCand.get(id) ?? []
      list.push(v)
      perCand.set(id, list)
    }
  }
  for (const [id, vals] of perCand) {
    const avg = vals.reduce((s, v) => s + v, 0) / vals.length
    const acc = (scoreAcc[id] ??= { sum: 0, weight: 0 })
    acc.sum += avg * w
    acc.weight += w
  }
}

/** Paires propres mono-candidat : a = b ∪ {x}, cumulées dans `sums` (parts de transfert) et `pairs`. */
function accumulatePairs(
  poll: Pick<Poll, 'institute' | 'hypotheses'>,
  simulated: ReadonlySet<CandidateId>,
  sums: Record<CandidateId, Record<CandidateId, number>>,
  pairs: Record<CandidateId, PairRef[]>,
): void {
  for (const a of poll.hypotheses) {
    for (const b of poll.hypotheses) {
      if (a === b) continue
      const x = cleanPairAddition(a, b, simulated)
      if (x === null) continue

      const { deltas, total } = pairDeltas(a, b, (id) => simulated.has(id))
      if (total <= 0) continue
      addNormalizedShares((sums[x] ??= {}), deltas, total)
      ;(pairs[x] ??= []).push({ institute: poll.institute, without: b.id, with: a.id })
    }
  }
}

/**
 * Mesure les coefficients de transfert de 1er tour à partir de toutes les paires propres mono-candidat
 * (exactement 1 candidat d'écart entre deux hypothèses du même institut).
 */
export function measurePairTransfers(
  polls: readonly Pick<Poll, 'institute' | 'fieldwork' | 'sampleSize' | 'hypotheses'>[],
  candidates: readonly Candidate[],
  asOf: string,
): PairTransferModel {
  const simulated = new Set(candidates.map((c) => c.id))
  const sums: Record<CandidateId, Record<CandidateId, number>> = {}
  const pairs: Record<CandidateId, PairRef[]> = {}
  const scoreAcc: Record<CandidateId, { sum: number; weight: number }> = {}

  for (const poll of polls) {
    const w = pollWeight(poll, asOf)
    accumulateMeanScores(poll, simulated, w, scoreAcc)
    accumulatePairs(poll, simulated, sums, pairs)
  }

  const byCandidate: Record<CandidateId, PairTransfer> = {}
  for (const c of candidates) {
    const p = pairs[c.id] ?? []
    const acc = scoreAcc[c.id]
    const meanShare = acc && acc.weight > 0 ? acc.sum / acc.weight : 0
    if (p.length === 0 && meanShare <= 0) continue
    const shares =
      p.length > 0
        ? Object.fromEntries(Object.entries(sums[c.id]!).map(([id, v]) => [id, v / p.length]))
        : {}
    byCandidate[c.id] = { shares, pairs: p, meanShare }
  }
  return { byCandidate }
}

/** Proximité entre blocs utilisée uniquement en dernier repli lorsqu'aucune paire propre n'existe pour un retrait. */
const BLOC_FALLBACK_WEIGHTS: Record<Bloc, Record<Bloc, number>> = {
  gauche: { gauche: 0.75, centre: 0.15, droite: 0.05, extreme_droite: 0.05 },
  centre: { gauche: 0.25, centre: 0.5, droite: 0.2, extreme_droite: 0.05 },
  droite: { gauche: 0.05, centre: 0.35, droite: 0.45, extreme_droite: 0.15 },
  extreme_droite: { gauche: 0.05, centre: 0.05, droite: 0.2, extreme_droite: 0.7 },
}

/**
 * Calcule la répartition de transfert d'un candidat `x` vers les candidats présents `presentIds` :
 * priorité aux paires propres mesurées ; à défaut, proximité par bloc pondérée par les scores actuels.
 */
function transferWeights(
  x: CandidateId,
  presentIds: CandidateId[],
  scores: Scores,
  model: PairTransferModel,
  candidatesById: Map<CandidateId, Candidate>,
): Record<CandidateId, number> {
  const measured = model.byCandidate[x]
  if (measured && measured.pairs.length > 0) {
    const valid = presentIds
      .map((id) => [id, measured.shares[id] ?? 0] as const)
      .filter(([, w]) => w > 0)
    const sum = valid.reduce((s, [, w]) => s + w, 0)
    if (sum > 0) return Object.fromEntries(valid.map(([id, w]) => [id, w / sum]))
  }
  const xBloc = candidatesById.get(x)?.bloc
  const raw = presentIds.map((id) => {
    const targetBloc = candidatesById.get(id)?.bloc
    const aff = xBloc && targetBloc ? BLOC_FALLBACK_WEIGHTS[xBloc][targetBloc] : 0.25
    return [id, aff * Math.max(0.5, scores[id] ?? 0)] as const
  })
  const sum = raw.reduce((s, [, w]) => s + w, 0)
  return sum > 0 ? Object.fromEntries(raw.map(([id, w]) => [id, w / sum])) : {}
}

/** Retire `x` d'une offre et redistribue 100 % de ses voix selon les poids mesurés `weights`. */
function removeCandidate(
  scores: Scores,
  x: CandidateId,
  model: PairTransferModel,
  candidatesById: Map<CandidateId, Candidate>,
): Scores {
  const share = scores[x] ?? 0
  const next: Scores = { ...scores }
  delete next[x]
  if (share <= 0) return normalize(next)
  const present = Object.keys(next)
  const weights = transferWeights(x, present, next, model, candidatesById)
  for (const [id, w] of Object.entries(weights)) next[id] = (next[id] ?? 0) + share * w
  return normalize(next)
}

/** Ajoute `x` à une offre avec sa part moyenne observée, prélevée sur les candidats présents selon `weights`. */
function addCandidate(
  scores: Scores,
  x: CandidateId,
  share: number,
  model: PairTransferModel,
  candidatesById: Map<CandidateId, Candidate>,
): Scores {
  if (share <= 0) return normalize(scores)
  const present = Object.keys(scores)
  const weights = transferWeights(x, present, scores, model, candidatesById)
  const next: Scores = {}
  for (const id of present) {
    const v = scores[id] ?? 0
    next[id] = Math.max(0.1, v - share * (weights[id] ?? 0))
  }
  next[x] = share
  return normalize(next)
}

export interface ProjectedHypothesis {
  hypothesis: Hypothesis
  scores: Scores
  steps: string[]
  /** Pénalité composite (distance de projection + bruit hors-offre), pour choisir la meilleure hypothèse. */
  penalty: number
}

/** Nombre maximal d'ajustements (ajouts + retraits de candidats principaux/requis) permis pour projeter un sondage. */
export const MAX_PROJECTION_EDITS = 2

/**
 * Projette la meilleure hypothèse d'un sondage vers l'offre cible (`filter` + `targetKeep`) en utilisant
 * les coefficients de transfert mesurés sur paires propres. Retourne null si aucune hypothèse n'est à portée
 * (distance > MAX_PROJECTION_EDITS, ou candidat requis sans score observé ailleurs).
 */
export function projectHypothesis(
  poll: Pick<Poll, 'institute' | 'hypotheses'>,
  filter: { require: CandidateId[]; exclude: CandidateId[] },
  targetKeep: ReadonlySet<CandidateId>,
  model: PairTransferModel,
  candidates: readonly Candidate[],
): ProjectedHypothesis | null {
  const candidatesById = new Map(candidates.map((c) => [c.id, c]))
  let best: ProjectedHypothesis | null = null

  for (const h of poll.hypotheses) {
    const candidate = projectOneHypothesis(h, filter, targetKeep, model, candidatesById, best?.penalty)
    if (candidate) best = candidate
  }

  return best
}

/** Écarter toute hypothèse qui teste un remplaçant d'un candidat exclu ou requis (ex. Hollande à la place de Glucksmann). */
function replacesExcludedOrRequired(h: Hypothesis, filter: { require: CandidateId[]; exclude: CandidateId[] }): boolean {
  const replaced = Object.values(h.replacing ?? {})
  return filter.exclude.some((id) => replaced.includes(id)) || filter.require.some((id) => replaced.includes(id))
}

/** Projette une hypothèse ; null si elle est écartée ou si sa pénalité n'améliore pas `bestPenalty`. */
function projectOneHypothesis(
  h: Hypothesis,
  filter: { require: CandidateId[]; exclude: CandidateId[] },
  targetKeep: ReadonlySet<CandidateId>,
  model: PairTransferModel,
  candidatesById: Map<CandidateId, Candidate>,
  bestPenalty: number | undefined,
): ProjectedHypothesis | null {
  if (replacesExcludedOrRequired(h, filter)) return null

  const missing = filter.require.filter((id) => !(id in h.scores))
  const toRemove = filter.exclude.filter((id) => id in h.scores)
  const edits = missing.length + toRemove.length
  if (edits === 0 || edits > MAX_PROJECTION_EDITS) return null

  // Tous les candidats manquants doivent disposer d'un score moyen observé dans les autres sondages récents
  if (missing.some((id) => (model.byCandidate[id]?.meanShare ?? 0) <= 0)) return null

  // Bruit des candidats hors-offre présents dans h (ex. Lagarde 8 % + petits candidats hors-seuil)
  const offTargetMass = Object.entries(h.scores).reduce(
    (s, [id, v]) => s + (targetKeep.has(id) || toRemove.includes(id) ? 0 : v),
    0,
  )
  const penalty = edits * 4 + offTargetMass
  if (bestPenalty !== undefined && penalty >= bestPenalty) return null

  const { scores, steps } = applyEdits(h, targetKeep, toRemove, missing, model, candidatesById)
  return { hypothesis: h, scores, steps, penalty }
}

/** Projette sur les candidats simulés de l'offre cible + ceux à retirer, puis retire et ajoute. */
function applyEdits(
  h: Hypothesis,
  targetKeep: ReadonlySet<CandidateId>,
  toRemove: CandidateId[],
  missing: CandidateId[],
  model: PairTransferModel,
  candidatesById: Map<CandidateId, Candidate>,
): { scores: Scores; steps: string[] } {
  const shortName = (id: CandidateId) => candidatesById.get(id)?.shortName ?? id
  let current: Scores = normalize(
    Object.fromEntries(Object.entries(h.scores).filter(([id]) => targetKeep.has(id) || toRemove.includes(id))),
  )
  const steps: string[] = []
  for (const id of toRemove) {
    current = removeCandidate(current, id, model, candidatesById)
    steps.push(`−${shortName(id)}`)
  }
  for (const id of missing) {
    const share = model.byCandidate[id]!.meanShare
    current = addCandidate(current, id, share, model, candidatesById)
    steps.push(`+${shortName(id)}`)
  }
  return { scores: current, steps }
}
