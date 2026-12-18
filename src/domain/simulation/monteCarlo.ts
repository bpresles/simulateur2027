import { daysBetween } from '../shared/dates'
import { betweenRoundsLastDayGap } from '../secondRound/secondRound'
import {
  applyRepublicanFrontRow,
  effectiveProfiles,
  fidelityFor,
  frontStrengthForBloc,
  interpolateExtremeDroite,
  lfiLeftTransferRow,
  nonRnSplit,
  resolveDuel,
} from '../secondRound/transfers'
import { BLOCS } from '../shared/types'
import type {
  Bloc,
  Candidate,
  CandidateId,
  CandidateUncertainty,
  DuelUncertainty,
  FidelitySplit,
  MonteCarloSummary,
  ProfileId,
  ReferencePart,
  Settings,
  SimulationData,
  TransferValues,
} from '../shared/types'

export const MONTE_CARLO_ITERATIONS = 2000
export const MONTE_CARLO_SEED = 2027

/** Horizon de référence (jours) pour la volatilité de campagne. */
export const CAMPAIGN_REF_DAYS = 156
/**
 * Écart-type de choc de campagne sur l'échelle log-ratio à J−156 (~5 mois), fixé par règle écrite (voir
 * `docs/changelog-methode.md`, v2.2, second amendement du 23/11/2026 à la règle 3) : valeur de la grille 0,30–1,20
 * (pas 0,005) dont la couverture [P10 ; P90] des scores de 1er tour, moyenne simple des élections 2012, 2017 et 2022
 * (dates J−150 à J−24 tous les 14 jours, prévision par défaut), est la plus proche de 80 % ; à égalité, la plus
 * petite. Valeur et diagnostics (CRPS, couverture poolée, leave-one-out) : `src/data/sigma-calibration.json`, produit
 * par `scripts/calibrate-sigma.ts` (à relancer si les données historiques ou le moteur changent). Limites : la
 * couverture tous points confondus n'est que de ≈ 69 % (2012 ne compte qu'une date, toujours couverte) et le
 * leave-one-out est instable ; l'erreur de centrage par candidat n'est pas modélisée (voir
 * `docs/plan-incertitude-par-candidat.md`).
 */
export const SIGMA_CAMPAIGN_REF = 0.825
/** Plancher d'erreur de sondage (dernière semaine avant le scrutin, ~1,5–2,5 pts). */
export const SIGMA_POLLING_FLOOR = 0.14
/** Concentration Dirichlet des lignes de reports de 2nd tour (κ = 40 → ±5 à 7 pts). */
const DIRICHLET_CONCENTRATION = 40
/** Degrés de liberté Student-t (queues modérément épaisses, bornées à ±3,5 σ pour éviter les valeurs extrêmes). */
const STUDENT_DF = 8
const STUDENT_CAP = 3.5

const PROFILE_IDS: readonly ProfileId[] = ['lfi_rn', 'ecolo_ps_pcf_rn', 'ensemble_rn', 'lr_rn']
const BLOC_INDEX: Record<Bloc, number> = { gauche: 0, centre: 1, droite: 2, extreme_droite: 3 }
const PROFILE_INDEX: Record<ProfileId, number> = { lfi_rn: 0, ecolo_ps_pcf_rn: 1, ensemble_rn: 2, lr_rn: 3 }

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))

/** PRNG déterministe rapide (Mulberry32) : mêmes entrées → résultats strictement identiques. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Générateur normal standard (Marsaglia polar, met en cache la seconde valeur). */
function createNormalSampler(rng: () => number): () => number {
  let spare: number | null = null
  return () => {
    if (spare !== null) {
      const s = spare
      spare = null
      return s
    }
    let u: number
    let v: number
    let s: number
    do {
      u = rng() * 2 - 1
      v = rng() * 2 - 1
      s = u * u + v * v
    } while (s >= 1 || s === 0)
    const mul = Math.sqrt((-2 * Math.log(s)) / s)
    spare = v * mul
    return u * mul
  }
}

/** Tirage Gamma(alpha, 1) par Marsaglia & Tsang (2000). */
function sampleGamma(alpha: number, rng: () => number, nextNormal: () => number): number {
  if (alpha <= 0) return 0
  if (alpha < 1) {
    const u = Math.max(1e-12, rng())
    return sampleGamma(alpha + 1, rng, nextNormal) * u ** (1 / alpha)
  }
  const d = alpha - 1 / 3
  const c = 1 / Math.sqrt(9 * d)
  while (true) {
    let x = nextNormal()
    let v = 1 + c * x
    while (v <= 0) {
      x = nextNormal()
      v = 1 + c * x
    }
    v = v * v * v
    const u = rng()
    if (u < 1 - 0.0331 * x * x * x * x) return d * v
    if (Math.log(Math.max(1e-12, u)) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v
  }
}

/** Tirage Student-t(df) normalisé à variance unitaire, borné à ±STUDENT_CAP. */
function sampleUnitStudentT(df: number, rng: () => number, nextNormal: () => number): number {
  const z = nextNormal()
  const chi2 = 2 * sampleGamma(df / 2, rng, nextNormal)
  const t = (z / Math.sqrt(chi2 / df)) * Math.sqrt((df - 2) / df)
  return clamp(t, -STUDENT_CAP, STUDENT_CAP)
}

function sampleDirichlet3(
  p1: number,
  p2: number,
  p3: number,
  kappa: number,
  rng: () => number,
  nextNormal: () => number,
): [number, number] {
  const g1 = p1 > 1e-4 ? sampleGamma((p1 / 100) * kappa, rng, nextNormal) : 0
  const g2 = p2 > 1e-4 ? sampleGamma((p2 / 100) * kappa, rng, nextNormal) : 0
  const g3 = p3 > 1e-4 ? sampleGamma((p3 / 100) * kappa, rng, nextNormal) : 0
  const total = g1 + g2 + g3
  if (total <= 0) return [p1 / 100, p2 / 100]
  return [g1 / total, g2 / total]
}

function sampleTriangular(min: number, max: number, mode: number, u: number): number {
  if (max <= min) return min
  const m = clamp(mode, min, max)
  const fc = (m - min) / (max - min)
  if (u < fc) return min + Math.sqrt(u * (max - min) * (m - min))
  return max - Math.sqrt((1 - u) * (max - min) * (max - m))
}

function quantile(sorted: readonly number[], q: number): number {
  if (sorted.length === 0) return 0
  const pos = clamp(q, 0, 1) * (sorted.length - 1)
  const lo = Math.floor(pos)
  const hi = Math.ceil(pos)
  if (lo === hi) return sorted[lo]!
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (pos - lo)
}

/** Clé canonique d'un duel : le candidat mieux classé en base en premier. */
export function duelKey(a: CandidateId, b: CandidateId, rankOf: Map<CandidateId, number>): [CandidateId, CandidateId, string] {
  const ra = rankOf.get(a) ?? 999
  const rb = rankOf.get(b) ?? 999
  return ra <= rb ? [a, b, `${a}|${b}`] : [b, a, `${b}|${a}`]
}

export interface CandidacyScenario {
  id: string
  weight: number
  scores: Record<CandidateId, number>
}

export interface MonteCarloInput {
  data: SimulationData
  settings: Settings
  baseScores: Record<CandidateId, number>
  candidatesById: Map<CandidateId, Candidate>
  minorTransfers: Record<CandidateId, ReferencePart[]>
  blankNullShare: number
  displayedDuel: [CandidateId, CandidateId]
  /** Scénarios de candidatures pondérés optionnels (quand `candidacyUncertaintyEnabled` est activé). */
  candidacyScenarios?: CandidacyScenario[]
  /** Surcharges de dates (utilisées par le backtest de couverture sur 2017 et 2022). */
  asOfOverride?: string
  electionDateOverride?: string
  iterations?: number
  seed?: number
  /** Surcharge de `SIGMA_CAMPAIGN_REF` (calibration de la couverture dans le backtest). */
  sigmaCampaignRefOverride?: number
  /** Renvoie aussi les tirages de score de 1er tour par candidat (`firstRoundSamples`), pour le calcul du CRPS. */
  returnSamples?: boolean
  /**
   * N'évalue pas le 2nd tour (calage de σ sur le 1er tour uniquement) : les tirages de 1er tour ne dépendent
   * alors que de la graine et de σ, donc sont strictement communs à toutes les valeurs de σ.
   * Les champs `topDuels` et `displayedDuel` du résultat ne sont pas significatifs dans ce mode.
   */
  firstRoundOnly?: boolean
}

interface CompiledScenario {
  cum: number
  logs: Float64Array
  present: Uint8Array
}

interface McSetup {
  activeIds: string[]
  n: number
  indexOf: Map<string, number>
  rnId: string
  baseLog: Float64Array
  basePresent: Uint8Array
  blocIdx: Int8Array
  baseFidHist: FidelitySplit[]
  baseFidDeclRn: FidelitySplit[]
  baseFidDeclNonRn: FidelitySplit[]
  minorIdx: (readonly { idx: number; weight: number }[] | null)[]
  blocMembers: number[][]
  compiledScenarios: CompiledScenario[] | null
}

/** Candidats actifs : ceux des scores de base et des scénarios, triés par score décroissant. */
function activeIdsOf(
  baseScores: Record<CandidateId, number>,
  candidacyScenarios: CandidacyScenario[] | undefined,
): string[] {
  const idSet = new Set(Object.keys(baseScores))
  if (candidacyScenarios) {
    for (const sc of candidacyScenarios) for (const id of Object.keys(sc.scores)) idSet.add(id)
  }
  return [...idSet].sort((x, y) => (baseScores[y] ?? 0) - (baseScores[x] ?? 0))
}

/** Fidélités de base d'un candidat : historique, déclarée en duel RN, déclarée hors RN. */
function fidelityTables(
  id: CandidateId,
  c: Candidate | undefined,
  data: SimulationData,
  settings: Settings,
): { hist: FidelitySplit; declRn: FidelitySplit; declNonRn: FidelitySplit } {
  return {
    hist: fidelityFor(id, data.transfers, settings.fidelity),
    declRn: fidelityFor(id, data.transfers, settings.fidelity, {
      declaredTransfers: data.declaredTransfers,
      transferSource: 'declared2027',
      isRnDuel: true,
      isRnFinalist: Boolean(c?.isRN),
    }),
    declNonRn: fidelityFor(id, data.transfers, settings.fidelity, {
      declaredTransfers: data.declaredTransfers,
      transferSource: 'declared2027',
      isRnDuel: false,
      isRnFinalist: false,
    }),
  }
}

/** Pré-calcul des scénarios de candidatures pondérés si fournis. */
function compileScenarios(
  candidacyScenarios: CandidacyScenario[] | undefined,
  activeIds: string[],
): CompiledScenario[] | null {
  if (!candidacyScenarios || candidacyScenarios.length === 0) return null
  const n = activeIds.length
  const totalW = candidacyScenarios.reduce((s, x) => s + Math.max(0, x.weight), 0)
  if (totalW <= 0) return null
  let cum = 0
  return candidacyScenarios
    .filter((x) => x.weight > 0)
    .map((x) => {
      cum += x.weight / totalW
      const logs = new Float64Array(n)
      const present = new Uint8Array(n)
      for (let i = 0; i < n; i++) {
        const v = x.scores[activeIds[i]!]
        present[i] = v !== undefined && v > 0 ? 1 : 0
        logs[i] = Math.log(Math.max(1e-5, (v ?? 0) / 100))
      }
      return { cum, logs, present }
    })
}

/** Renseigne les tables de base du candidat d'indice `i` (score, bloc, fidélités, électorats suivis). */
function fillCandidate(setup: McSetup, i: number, input: MonteCarloInput): void {
  const { data, settings, baseScores, candidatesById, minorTransfers } = input
  const id = setup.activeIds[i]!
  const c = candidatesById.get(id)
  const sc = baseScores[id]
  setup.basePresent[i] = sc !== undefined && sc > 0 ? 1 : 0
  setup.baseLog[i] = Math.log(Math.max(1e-5, (sc ?? 0) / 100))
  const bi = c?.bloc ? BLOC_INDEX[c.bloc] : -1
  setup.blocIdx[i] = bi
  if (bi >= 0) setup.blocMembers[bi]!.push(i)
  const fid = fidelityTables(id, c, data, settings)
  setup.baseFidHist[i] = fid.hist
  setup.baseFidDeclRn[i] = fid.declRn
  setup.baseFidDeclNonRn[i] = fid.declNonRn
  const parts = minorTransfers[id]
  setup.minorIdx[i] = parts
    ? parts.filter((p) => setup.indexOf.has(p.id)).map((p) => ({ idx: setup.indexOf.get(p.id)!, weight: p.weight }))
    : null
}

function buildSetup(input: MonteCarloInput): McSetup {
  const { data, baseScores, candidacyScenarios } = input
  const activeIds = activeIdsOf(baseScores, candidacyScenarios)
  const n = activeIds.length
  const indexOf = new Map(activeIds.map((id, i) => [id, i]))
  const rnId = data.polls.candidates.find((c) => c.isRN)?.id ?? 'lepen'

  const setup: McSetup = {
    activeIds,
    n,
    indexOf,
    rnId,
    baseLog: new Float64Array(n),
    basePresent: new Uint8Array(n),
    blocIdx: new Int8Array(n),
    baseFidHist: new Array(n),
    baseFidDeclRn: new Array(n),
    baseFidDeclNonRn: new Array(n),
    minorIdx: new Array(n),
    blocMembers: [[], [], [], []],
    compiledScenarios: null,
  }

  for (let i = 0; i < n; i++) fillCandidate(setup, i, input)
  setup.compiledScenarios = compileScenarios(candidacyScenarios, activeIds)
  return setup
}

/** Volatilité de campagne en log-ratio, décomposée en choc de bloc (50 %), intra-bloc (30 %) et idiosyncrasique (20 %). */
function campaignVolatility(input: MonteCarloInput): {
  daysToElection: number
  sigmaLogit: number
  sdBloc: number
  sdIntra: number
  sdIdio: number
} {
  const { data } = input
  const refAsOf = input.asOfOverride ?? data.polls.asOf
  const refElectionDate = input.electionDateOverride ?? data.polls.electionDate
  const daysToElection = Math.max(0, daysBetween(refAsOf, refElectionDate))
  const sigmaLogit = Math.sqrt(
    (input.sigmaCampaignRefOverride ?? SIGMA_CAMPAIGN_REF) ** 2 * (daysToElection / CAMPAIGN_REF_DAYS) + SIGMA_POLLING_FLOOR ** 2,
  )
  return {
    daysToElection,
    sigmaLogit,
    sdBloc: sigmaLogit * Math.sqrt(0.5),
    sdIntra: sigmaLogit * Math.sqrt(0.3),
    sdIdio: sigmaLogit * Math.sqrt(0.2),
  }
}

/** Tirages communs à tous les duels évalués dans une même itération (2nd tour). */
interface SecondRoundDraws {
  rfShock: number
  wDecl: number
  lfiLeftU: number
  edU: number
  scale: number
  nonExpressed1: number
  mob: number
  qDelta: number
  fidDeltaA: number
  fidDeltaB: number
  commonShockRn: number
  commonShockNonRn: number
}

type DuelKind = { kind: 0 | 1 | 2; challengerIsA: boolean; prof: number }

/** État et caches du calcul rapide des duels de 2nd tour. */
interface PairEngine {
  data: SimulationData
  settings: Settings
  setup: McSetup
  rng: () => number
  nextNormal: () => number
  candidatesById: Map<CandidateId, Candidate>
  drawn: Float64Array
  baseDeclProfiles: ReturnType<typeof effectiveProfiles>
  rawProfilesById: Record<ProfileId, SimulationData['transfers']['profiles'][number]>
  lfiLeftMin: number
  lfiLeftMax: number
  betweenRoundsShift: number
  nonRnSameSide: SimulationData['transfers']['nonRnPresidential']
  duelCache: Map<number, DuelKind>
  sameSideCache: Map<number, [number, number]>
  profF: Float64Array
  profR: Float64Array
  profSampledAt: Int32Array
  nrLeft: Float64Array
  nrRight: Float64Array
  nrSampledAt: number
}

function createPairEngine(
  input: MonteCarloInput,
  setup: McSetup,
  rng: () => number,
  nextNormal: () => number,
  drawn: Float64Array,
): PairEngine {
  const { data, settings } = input
  const [lo, hi] = settings.lfiLeftTransferRange
  return {
    data,
    settings,
    setup,
    rng,
    nextNormal,
    candidatesById: input.candidatesById,
    drawn,
    baseDeclProfiles: effectiveProfiles(
      data.transfers,
      data.declaredTransfers,
      { ...settings, transferSource: 'declared2027' },
      { rnId: setup.rnId },
    ),
    rawProfilesById: Object.fromEntries(data.transfers.profiles.map((p) => [p.id, p])) as Record<
      ProfileId,
      (typeof data.transfers.profiles)[number]
    >,
    lfiLeftMin: clamp(Math.min(lo, hi), 5, 95),
    lfiLeftMax: clamp(Math.max(lo, hi), 5, 95),
    betweenRoundsShift: betweenRoundsLastDayGap(data.secondRoundPollBias, settings.betweenRoundsBias),
    nonRnSameSide: data.transfers.nonRnPresidential,
    duelCache: new Map(),
    sameSideCache: new Map(),
    profF: new Float64Array(16),
    profR: new Float64Array(16),
    profSampledAt: new Int32Array(4).fill(-1),
    nrLeft: new Float64Array(4),
    nrRight: new Float64Array(4),
    nrSampledAt: -1,
  }
}

function resolveFast(e: PairEngine, ai: number, bi: number): DuelKind {
  const key = ai * 128 + bi
  let cached = e.duelCache.get(key)
  if (!cached) {
    const { activeIds } = e.setup
    const r = resolveDuel(activeIds[ai]!, activeIds[bi]!, e.candidatesById)
    cached = {
      kind: r.kind === 'rn-sourced' ? 0 : r.kind === 'non-rn-presidential' ? 1 : 2,
      challengerIsA: r.challengerId === activeIds[ai],
      prof: r.profileWeights[0] ? PROFILE_INDEX[r.profileWeights[0].profileId] : -1,
    }
    e.duelCache.set(key, cached)
  }
  return cached
}

function sameSideSplit(e: PairEngine, vBloc: number, bA: number, bB: number): [number, number] {
  const key = (vBloc + 1) * 64 + (bA + 1) * 8 + (bB + 1)
  let hit = e.sameSideCache.get(key)
  if (!hit) {
    const split = nonRnSplit(
      vBloc >= 0 ? BLOCS[vBloc]! : null,
      bA >= 0 ? BLOCS[bA]! : null,
      bB >= 0 ? BLOCS[bB]! : null,
      e.nonRnSameSide,
    )
    hit = [split.toA / 100, split.toB / 100]
    e.sameSideCache.set(key, hit)
  }
  return hit
}

/** Ligne de reports d'un profil pour un bloc, avant tirage Dirichlet (surcharge, extrême droite, déclarée ou historique). */
function profileRow(e: PairEngine, pid: ProfileId, bloc: Bloc, draws: SecondRoundDraws): TransferValues {
  const { data, settings } = e
  const override = settings.transferOverrides[pid]?.[bloc]
  if (override) return override
  // S4 : tirage uniforme entre les deux bornes présidentielles admissibles R1.8 (2017 NDA et 2022 Zemmour).
  if (bloc === 'extreme_droite') return interpolateExtremeDroite(data.transfers, draws.edU)
  if (settings.transferSource === 'declared2027') return e.baseDeclProfiles[pid][bloc]
  const strength = clamp(frontStrengthForBloc(bloc, settings.republicanFront) + draws.rfShock, 0, 1)
  const shifted = applyRepublicanFrontRow(pid, bloc, e.rawProfilesById[pid].rows[bloc], data.transfers, strength)
  let row = shifted
  if (pid === 'lfi_rn' && bloc === 'gauche') {
    const rate = sampleTriangular(e.lfiLeftMin, e.lfiLeftMax, shifted.finalist, draws.lfiLeftU)
    row = lfiLeftTransferRow(rate, data.transfers, data.declaredTransfers)
  }
  if (settings.transferSource !== 'blend') return row
  const decl = e.baseDeclProfiles[pid][bloc]
  const w = draws.wDecl
  return {
    finalist: row.finalist * (1 - w) + decl.finalist * w,
    rn: row.rn * (1 - w) + decl.rn * w,
    abstention: row.abstention * (1 - w) + decl.abstention * w,
  }
}

function ensureProfile(e: PairEngine, p: number, iter: number, draws: SecondRoundDraws): void {
  if (e.profSampledAt[p] === iter) return
  e.profSampledAt[p] = iter
  const pid = PROFILE_IDS[p]!
  for (let b = 0; b < 4; b++) {
    const row = profileRow(e, pid, BLOCS[b]!, draws)
    const [f, r] = sampleDirichlet3(row.finalist, row.rn, row.abstention, DIRICHLET_CONCENTRATION, e.rng, e.nextNormal)
    e.profF[p * 4 + b] = f
    e.profR[p * 4 + b] = r
  }
}

function ensureNonRn(e: PairEngine, iter: number): void {
  if (e.nrSampledAt === iter) return
  e.nrSampledAt = iter
  for (let b = 0; b < 4; b++) {
    const row = e.nonRnSameSide.leftVsCenterRight[BLOCS[b]!]
    const [l, r] = sampleDirichlet3(row.left, row.right, row.abstention, DIRICHLET_CONCENTRATION, e.rng, e.nextNormal)
    e.nrLeft[b] = l
    e.nrRight[b] = r
  }
}

function pickFidelity(e: PairEngine, idx: number, isRnDuel: boolean, wDecl: number): FidelitySplit {
  const { settings, setup } = e
  if (settings.transferSource === 'legislatives2024' || settings.fidelity !== null) return setup.baseFidHist[idx]!
  const decl = isRnDuel ? setup.baseFidDeclRn[idx]! : setup.baseFidDeclNonRn[idx]!
  if (settings.transferSource === 'declared2027') return decl
  const hist = setup.baseFidHist[idx]!
  return {
    loyal: hist.loyal * (1 - wDecl) + decl.loyal * wDecl,
    cross: hist.cross * (1 - wDecl) + decl.cross * wDecl,
    abstention: hist.abstention * (1 - wDecl) + decl.abstention * wDecl,
  }
}

/** Fidélités des deux finalistes (fractions de 1) après choc, pour A puis B. */
interface FinalistFidelities {
  fALoyal: number
  fACross: number
  fBLoyal: number
  fBCross: number
}

/** Fidélité loyale bornée [80 ; 99] et fuite vers l'adversaire (en %), après le choc `delta`. */
function shockedFidelity(fid0: FidelitySplit, delta: number): { loyal: number; cross: number } {
  const loyal = clamp(fid0.loyal + delta, 80, 99)
  const rest = 100 - loyal
  const baseRest = fid0.cross + fid0.abstention
  return { loyal, cross: baseRest > 0 ? (rest * fid0.cross) / baseRest : 0 }
}

function finalistFidelities(
  e: PairEngine,
  ai: number,
  bi: number,
  isRnDuel: boolean,
  draws: SecondRoundDraws,
): FinalistFidelities {
  const a = shockedFidelity(pickFidelity(e, ai, isRnDuel, draws.wDecl), draws.fidDeltaA)
  const b = shockedFidelity(pickFidelity(e, bi, isRnDuel, draws.wDecl), draws.fidDeltaB)
  return { fALoyal: a.loyal / 100, fACross: a.cross / 100, fBLoyal: b.loyal / 100, fBCross: b.cross / 100 }
}

/** Contexte d'un duel (A, B) pour répartir les flux de 1er tour. */
interface DuelFlowContext {
  d: DuelKind
  ai: number
  bi: number
  bA: number
  bB: number
  pBase: number
  fid: FinalistFidelities
}

/** Reports d'un électorat de bloc `vb` (-1 = tous les blocs) en duel RN : moyenne des 4 blocs si inconnu. */
function rnDuelFlow(e: PairEngine, c: DuelFlowContext, share: number, vb: number): [number, number] {
  const { profF, profR } = e
  const { pBase } = c
  let rf: number
  let rr: number
  if (vb >= 0) {
    rf = profF[pBase + vb]!
    rr = profR[pBase + vb]!
  } else {
    rf = (profF[pBase]! + profF[pBase + 1]! + profF[pBase + 2]! + profF[pBase + 3]!) * 0.25
    rr = (profR[pBase]! + profR[pBase + 1]! + profR[pBase + 2]! + profR[pBase + 3]!) * 0.25
  }
  return c.d.challengerIsA ? [share * rf, share * rr] : [share * rr, share * rf]
}

/** Reports d'un électorat de bloc `vb` en duel gauche contre centre/droite hors RN. */
function leftVsCenterRightFlow(e: PairEngine, c: DuelFlowContext, share: number, vb: number): [number, number] {
  const { nrLeft, nrRight } = e
  let rl: number
  let rr: number
  if (vb >= 0) {
    rl = nrLeft[vb]!
    rr = nrRight[vb]!
  } else {
    rl = (nrLeft[0]! + nrLeft[1]! + nrLeft[2]! + nrLeft[3]!) * 0.25
    rr = (nrRight[0]! + nrRight[1]! + nrRight[2]! + nrRight[3]!) * 0.25
  }
  return c.bA === 0 ? [share * rl, share * rr] : [share * rr, share * rl]
}

function blocFlow(e: PairEngine, c: DuelFlowContext, share: number, vb: number): [number, number] {
  if (c.d.kind === 0) return rnDuelFlow(e, c, share, vb)
  if (c.d.kind === 1) return leftVsCenterRightFlow(e, c, share, vb)
  const [sA, sB] = sameSideSplit(e, vb, c.bA, c.bB)
  return [share * sA, share * sB]
}

function candidateFlow(e: PairEngine, c: DuelFlowContext, ci: number, share: number): [number, number] {
  if (ci === c.ai) return [share * c.fid.fALoyal, share * c.fid.fACross]
  if (ci === c.bi) return [share * c.fid.fBCross, share * c.fid.fBLoyal]
  return blocFlow(e, c, share, e.setup.blocIdx[ci]!)
}

/** Voix de 1er tour reportées vers A et B (% des inscrits). */
function firstRoundFlows(e: PairEngine, c: DuelFlowContext, scale: number): [number, number] {
  const { n, minorIdx } = e.setup
  let totA = 0
  let totB = 0
  for (let i = 0; i < n; i++) {
    const share = e.drawn[i]! * scale
    const isFin = i === c.ai || i === c.bi
    const like = isFin ? null : minorIdx[i]
    if (!like || like.length === 0) {
      const [ta, tb] = candidateFlow(e, c, i, share)
      totA += ta
      totB += tb
    } else {
      for (let k = 0; k < like.length; k++) {
        const p = like[k]!
        const [ta, tb] = candidateFlow(e, c, p.idx, share * p.weight)
        totA += ta
        totB += tb
      }
    }
  }
  return [totA, totB]
}

/** Part des nouveaux votants allant à A (S2) : surcharge manuelle face au RN, sinon partage neutre + choc. */
function newVotersShareA(e: PairEngine, d: DuelKind, qNeutralA: number, qDelta: number): number {
  const manual = e.settings.abstainerAntiRnShare
  if (d.kind === 0 && manual !== null) {
    const antiRnQ = clamp(manual + qDelta, 0.2, 0.85)
    return d.challengerIsA ? antiRnQ : 1 - antiRnQ
  }
  return clamp(qNeutralA + qDelta, 0.2, 0.8)
}

/** Score de A (% des exprimés du 2nd tour) face à B, pour un tirage donné. */
function evalPairFast(e: PairEngine, ai: number, bi: number, iter: number, draws: SecondRoundDraws): number {
  const d = resolveFast(e, ai, bi)
  if (d.kind === 0) ensureProfile(e, d.prof, iter, draws)
  else if (d.kind === 1) ensureNonRn(e, iter)

  const { blocIdx } = e.setup
  const ctx: DuelFlowContext = {
    d,
    ai,
    bi,
    bA: blocIdx[ai]!,
    bB: blocIdx[bi]!,
    pBase: d.prof * 4,
    fid: finalistFidelities(e, ai, bi, d.kind === 0, draws),
  }
  let [totA, totB] = firstRoundFlows(e, ctx, draws.scale)

  const r1Expr2 = totA + totB
  const qNeutralA = r1Expr2 > 0 ? totA / r1Expr2 : 0.5
  const newVoters = draws.nonExpressed1 * draws.mob
  const qA = newVotersShareA(e, d, qNeutralA, draws.qDelta)
  totA += newVoters * qA
  totB += newVoters * (1 - qA)

  const expressed2 = totA + totB
  const rawPctA = expressed2 > 0 ? (100 * totA) / expressed2 : 50
  const shift = e.betweenRoundsShift
  const brShift = d.kind === 0 ? (d.challengerIsA ? shift : -shift) : 0
  const shock = d.kind === 0 ? (d.challengerIsA ? draws.commonShockRn : -draws.commonShockRn) : draws.commonShockNonRn
  return clamp(rawPctA + brShift + shock, 1, 99)
}

/** Buffers de tirage du 1er tour réutilisés à chaque itération. */
interface FirstRoundWork {
  blocShock: Float64Array
  intraShock: Float64Array
  logits: Float64Array
  rawIntra: Float64Array
  drawn: Float64Array
}

interface Volatility {
  sdBloc: number
  sdIntra: number
  sdIdio: number
}

/** Chocs intra-bloc à somme nulle (variance corrigée), pour les candidats présents de chaque bloc. */
function drawIntraShocks(
  setup: McSetup,
  work: FirstRoundWork,
  iterPresent: Uint8Array,
  sdIntra: number,
  rng: () => number,
  nextNormal: () => number,
): void {
  for (let b = 0; b < 4; b++) {
    const members = setup.blocMembers[b]!.filter((idx) => iterPresent[idx] === 1)
    const k = members.length
    if (k === 1) {
      work.intraShock[members[0]!] = 0
    } else if (k > 1) {
      let sum = 0
      for (let j = 0; j < k; j++) {
        const v = sampleUnitStudentT(STUDENT_DF, rng, nextNormal)
        work.rawIntra[j] = v
        sum += v
      }
      const avg = sum / k
      const mult = Math.sqrt(k / (k - 1)) * sdIntra
      for (let j = 0; j < k; j++) work.intraShock[members[j]!] = (work.rawIntra[j]! - avg) * mult
    }
  }
}

/** Logits de chaque candidat (bloc + intra-bloc + idiosyncrasique) ; renvoie le maximum. */
function drawLogits(
  setup: McSetup,
  work: FirstRoundWork,
  iterLogs: Float64Array,
  iterPresent: Uint8Array,
  sdIdio: number,
  rng: () => number,
  nextNormal: () => number,
): number {
  let maxLogit = -Infinity
  for (let i = 0; i < setup.n; i++) {
    if (iterPresent[i] === 0) {
      work.logits[i] = -Infinity
      continue
    }
    const bi = setup.blocIdx[i]!
    const s =
      iterLogs[i]! +
      (bi >= 0 ? work.blocShock[bi]! : 0) +
      (bi >= 0 ? work.intraShock[i]! : 0) +
      sampleUnitStudentT(STUDENT_DF, rng, nextNormal) * sdIdio
    work.logits[i] = s
    if (s > maxLogit) maxLogit = s
  }
  return maxLogit
}

/** Tirage d'un scénario de candidatures (si fournis) puis des scores de 1er tour ; remplit `work.drawn`. */
function drawFirstRound(
  setup: McSetup,
  vol: Volatility,
  work: FirstRoundWork,
  scoreSamples: Float64Array[],
  iter: number,
  rng: () => number,
  nextNormal: () => number,
): void {
  let iterLogs = setup.baseLog
  let iterPresent = setup.basePresent
  const scenarios = setup.compiledScenarios
  if (scenarios) {
    const u = rng()
    const picked = scenarios.find((s) => u <= s.cum) ?? scenarios.at(-1)!
    iterLogs = picked.logs
    iterPresent = picked.present
  }

  for (let b = 0; b < 4; b++) work.blocShock[b] = sampleUnitStudentT(STUDENT_DF, rng, nextNormal) * vol.sdBloc
  drawIntraShocks(setup, work, iterPresent, vol.sdIntra, rng, nextNormal)
  const maxLogit = drawLogits(setup, work, iterLogs, iterPresent, vol.sdIdio, rng, nextNormal)

  const { n } = setup
  const { drawn } = work
  let sumExp = 0
  for (let i = 0; i < n; i++) {
    const e = iterPresent[i] === 1 ? Math.exp(work.logits[i]! - maxLogit) : 0
    drawn[i] = e
    sumExp += e
  }
  const invSum = sumExp > 0 ? 100 / sumExp : 0
  for (let i = 0; i < n; i++) {
    const sc = drawn[i]! * invSum
    drawn[i] = sc
    scoreSamples[i]![iter] = sc
  }
}

/** Indices des deux candidats les mieux classés dans le tirage. */
function topTwo(drawn: Float64Array, n: number): [number, number] {
  let firstIdx = 0
  let secondIdx = 1
  if (drawn[1]! > drawn[0]!) {
    firstIdx = 1
    secondIdx = 0
  }
  for (let i = 2; i < n; i++) {
    const sc = drawn[i]!
    if (sc > drawn[firstIdx]!) {
      secondIdx = firstIdx
      firstIdx = i
    } else if (sc > drawn[secondIdx]!) {
      secondIdx = i
    }
  }
  return [firstIdx, secondIdx]
}

/** Tirages du 2nd tour (ordre des appels aléatoires strictement conservé). */
function drawSecondRound(
  settings: Settings,
  bnClamped: number,
  rng: () => number,
  nextNormal: () => number,
): SecondRoundDraws {
  const normalRfShock = clamp(nextNormal() * 0.25, -0.5, 0.5)
  // Préréglage « incertain » : tirage uniforme commun U[0 ; 1] (le curseur vaut 0,5, donc position = U).
  // Le tirage supplémentaire n'a lieu que dans ce mode : les autres préréglages gardent leur flux aléatoire.
  const rfShock = settings.republicanFront.uncertain ? rng() - 0.5 : normalRfShock
  const wDecl = clamp(settings.declaredWeight + (rng() - 0.5), 0, 1)
  const lfiLeftU = rng()
  const edU = rng()
  const turnout = clamp(settings.firstRoundTurnout + (rng() * 10 - 5), 55, 88)
  const expressed1 = turnout * (1 - bnClamped)
  const nonExpressed1 = 100 - expressed1
  const scale = expressed1 / 100
  const mob = clamp(settings.abstainerMobilization + (rng() * 0.17 - 0.085), 0.05, 0.45)
  const qDelta = rng() * 0.16 - 0.08
  const fidDeltaA = rng() * 5 - 2.5
  const fidDeltaB = rng() * 5 - 2.5
  const commonShockRn = nextNormal() * 3.0
  const commonShockNonRn = nextNormal() * 2.0
  return {
    rfShock,
    wDecl,
    lfiLeftU,
    edU,
    scale,
    nonExpressed1,
    mob,
    qDelta,
    fidDeltaA,
    fidDeltaB,
    commonShockRn,
    commonShockNonRn,
  }
}

type DuelStat = { a: CandidateId; b: CandidateId; aScores: number[]; aWins: number }

/** Compteurs cumulés sur toutes les itérations. */
interface Tally {
  scoreSamples: Float64Array[]
  qualifCounts: Int32Array
  winCounts: Int32Array
  duelStats: Map<string, DuelStat>
  displayedScores: Float64Array
  displayedAWins: number
}

/** Enregistre le score de A pour le duel canonique (A, B) de l'itération. */
function recordDuel(tally: Tally, activeIds: string[], canonAIdx: number, canonBIdx: number, aScore: number): void {
  const winnerIdx = aScore >= 50 ? canonAIdx : canonBIdx
  tally.winCounts[winnerIdx]! += 1
  const key = `${activeIds[canonAIdx]}|${activeIds[canonBIdx]}`
  let stat = tally.duelStats.get(key)
  if (!stat) {
    stat = { a: activeIds[canonAIdx]!, b: activeIds[canonBIdx]!, aScores: [], aWins: 0 }
    tally.duelStats.set(key, stat)
  }
  stat.aScores.push(aScore)
  if (aScore >= 50) stat.aWins += 1
}

/** 2nd tour d'une itération : duel canonique des deux qualifiés, puis duel affiché. */
function playSecondRound(
  e: PairEngine,
  tally: Tally,
  displayed: [number, number],
  qualified: [number, number],
  iter: number,
  draws: SecondRoundDraws,
): void {
  const [firstIdx, secondIdx] = qualified
  const [dispAIdx, dispBIdx] = displayed
  const canonAIdx = firstIdx <= secondIdx ? firstIdx : secondIdx
  const canonBIdx = firstIdx <= secondIdx ? secondIdx : firstIdx
  const aScore = evalPairFast(e, canonAIdx, canonBIdx, iter, draws)
  recordDuel(tally, e.setup.activeIds, canonAIdx, canonBIdx, aScore)

  const dispScore =
    dispAIdx === canonAIdx && dispBIdx === canonBIdx
      ? aScore
      : dispAIdx === canonBIdx && dispBIdx === canonAIdx
        ? 100 - aScore
        : evalPairFast(e, dispAIdx, dispBIdx, iter, draws)
  tally.displayedScores[iter] = dispScore
  if (dispScore >= 50) tally.displayedAWins += 1
}

function summarizeCandidates(
  activeIds: string[],
  tally: Tally,
  iterations: number,
): Record<CandidateId, CandidateUncertainty> {
  return Object.fromEntries(
    activeIds.map((id, i) => {
      const sorted = Array.from(tally.scoreSamples[i]!).sort((x, y) => x - y)
      return [
        id,
        {
          candidateId: id,
          median: quantile(sorted, 0.5),
          p10: quantile(sorted, 0.1),
          p90: quantile(sorted, 0.9),
          qualifProb: (100 * tally.qualifCounts[i]!) / iterations,
          winProb: (100 * tally.winCounts[i]!) / iterations,
        },
      ]
    }),
  )
}

function summarizeDuels(duelStats: Map<string, DuelStat>, iterations: number): DuelUncertainty[] {
  return [...duelStats.entries()]
    .map(([id, s]) => {
      const sorted = s.aScores.sort((x, y) => x - y)
      return {
        id,
        a: s.a,
        b: s.b,
        frequency: (100 * sorted.length) / iterations,
        aWinProb: (100 * s.aWins) / sorted.length,
        aScoreMedian: quantile(sorted, 0.5),
        aScoreP10: quantile(sorted, 0.1),
        aScoreP90: quantile(sorted, 0.9),
      }
    })
    .filter((d) => d.frequency >= 2)
    .sort((x, y) => y.frequency - x.frequency)
}

/** Tirages bruts (1er tour par candidat et duel affiché) renvoyés seulement si `returnSamples` est demandé. */
function returnedSamples(
  input: MonteCarloInput,
  activeIds: string[],
  tally: Tally,
): Pick<MonteCarloSummary, 'firstRoundSamples' | 'displayedDuelSamples'> {
  if (!input.returnSamples) return {}
  return {
    firstRoundSamples: Object.fromEntries(activeIds.map((id, i) => [id, tally.scoreSamples[i]!])) as Record<
      CandidateId,
      Float64Array
    >,
    displayedDuelSamples: tally.displayedScores,
  }
}

/**
 * Simulation Monte-Carlo déterministe (2 000 tirages) propageant :
 * - au 1er tour : tirage optionnel du scénario de candidatures, puis chocs de campagne Student-t(8) de moyenne
 *   nulle en log-ratio (σ_ref = 0,825 à J−156, voir `SIGMA_CAMPAIGN_REF`), décomposés en choc de bloc (50 %), vote utile intra-bloc à somme
 *   nulle (30 %) et choc idiosyncrasique (20 %), dont la variance décroît linéairement jusqu'au scrutin ;
 * - au 2nd tour : incertitude Dirichlet(κ = 40) sur les matrices de reports, incertitude sur la position
 *   2022 ↔ 2024 du front républicain par électorat, tirage triangulaire du report gauche hors LFI → Mélenchon
 *   sur sa plage dédiée (35–75 % par défaut) centré sur la position du curseur gauche, participation P,
 *   mobilisation a et orientation q des abstentionnistes, fidélité des finalistes (±2,5 pts) et choc commun
 *   national η (σ = 3,0 pts face au RN, 2,0 pts hors RN).
 */
export function runMonteCarlo(input: MonteCarloInput): MonteCarloSummary {
  const { settings, blankNullShare, displayedDuel } = input
  const iterations = input.iterations ?? MONTE_CARLO_ITERATIONS
  const seed = input.seed ?? MONTE_CARLO_SEED
  const rng = mulberry32(seed)
  const nextNormal = createNormalSampler(rng)

  const setup = buildSetup(input)
  const { activeIds, n, indexOf } = setup
  const vol = campaignVolatility(input)

  const work: FirstRoundWork = {
    blocShock: new Float64Array(4),
    intraShock: new Float64Array(n),
    logits: new Float64Array(n),
    rawIntra: new Float64Array(n),
    drawn: new Float64Array(n),
  }
  const engine = createPairEngine(input, setup, rng, nextNormal, work.drawn)
  const tally: Tally = {
    scoreSamples: Array.from({ length: n }, () => new Float64Array(iterations)),
    qualifCounts: new Int32Array(n),
    winCounts: new Int32Array(n),
    duelStats: new Map(),
    displayedScores: new Float64Array(iterations),
    displayedAWins: 0,
  }
  const displayed: [number, number] = [indexOf.get(displayedDuel[0]) ?? 0, indexOf.get(displayedDuel[1]) ?? 1]
  const bnClamped = clamp(blankNullShare, 0, 0.5)

  for (let iter = 0; iter < iterations; iter++) {
    drawFirstRound(setup, vol, work, tally.scoreSamples, iter, rng, nextNormal)
    const qualified = topTwo(work.drawn, n)
    tally.qualifCounts[qualified[0]]! += 1
    tally.qualifCounts[qualified[1]]! += 1
    if (input.firstRoundOnly) continue
    const draws = drawSecondRound(settings, bnClamped, rng, nextNormal)
    playSecondRound(engine, tally, displayed, qualified, iter, draws)
  }

  const sortedDisp = Array.from(tally.displayedScores).sort((x, y) => x - y)

  return {
    iterations,
    seed,
    daysToElection: vol.daysToElection,
    sigmaLogit: vol.sigmaLogit,
    candidates: summarizeCandidates(activeIds, tally, iterations),
    ...returnedSamples(input, activeIds, tally),
    topDuels: summarizeDuels(tally.duelStats, iterations),
    displayedDuel: {
      a: displayedDuel[0],
      b: displayedDuel[1],
      aWinProb: (100 * tally.displayedAWins) / iterations,
      aScoreMedian: quantile(sortedDisp, 0.5),
      aScoreP10: quantile(sortedDisp, 0.1),
      aScoreP90: quantile(sortedDisp, 0.9),
    },
  }
}
