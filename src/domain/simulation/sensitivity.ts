import { CROSS_BLOC_LEAK, TARGET_CONCENTRATION } from '../polls/campaignProjection'
import { betweenRoundsLastDayGap } from '../secondRound/secondRound'
import { simulate } from './simulate'
import type { SimulateOptions } from './simulate'
import { REPUBLICAN_FRONT_PRESETS, correctDeclaredFidelityLogit } from '../secondRound/transfers'
import type { BetweenRoundsBiasMode, FidelitySplit, Settings, SimulationData } from '../shared/types'

/**
 * Bornes de la fourchette de repères de la mobilisation des non-exprimés du 1er tour (Ifop 2022 : 14 %,
 * Insee 2022 brut : 25,3 %), couvrant le défaut Insee ajusté (22,5 %, P1-bis S1).
 */
const MOBILIZATION_REFERENCE_RANGE = [0.14, 0.253] as const

const fmtPct = (v: number) => `${String(Math.round(v * 1000) / 10).replace('.', ',')}\u202f%`
const fmtDec = (v: number) => String(v).replace('.', ',')

export interface SensitivityVariant {
  label: string
  /** Score central déterministe de A (% des exprimés) avec la valeur alternative. */
  scoreA: number
  /** Écart à la valeur active (points). */
  delta: number
}

export interface SensitivityRow {
  id: string
  label: string
  /** Valeur active, telle qu'affichée. */
  active: string
  /** Vrai si le réglage n'a aucun effet dans la configuration actuelle (ex. projection désactivée). */
  inactive?: string
  variants: SensitivityVariant[]
}

type SimulationOutput = ReturnType<typeof simulate>

/** Contexte partagé par les lignes du tableau : simulation de base et fabrique de variantes. */
interface SensitivityContext {
  data: SimulationData
  settings: Settings
  base: SimulationOutput
  a: string
  b: string
  baseA: number
  /** Réglages avec le duel affiché épinglé. */
  pinned: Settings
  variant: (label: string, s: Settings, o?: SimulateOptions, d?: SimulationData) => SensitivityVariant
}

const FRONT_LABELS = {
  pres2022: 'Présidentielle 2022 (0 %)',
  midpoint: 'Position médiane (50 %)',
  leg2024: 'Législatives 2024 (100 %)',
} as const

function frontRow({ settings, pinned, variant }: SensitivityContext): SensitivityRow {
  const rf = settings.republicanFront
  const front = (['pres2022', 'midpoint', 'leg2024'] as const)
    .filter((k) => !(['gauche', 'centre', 'droite'] as const).every((x) => REPUBLICAN_FRONT_PRESETS[k][x] === rf[x] && !rf.uncertain))
    .map((k) => variant(FRONT_LABELS[k], { ...pinned, republicanFront: { ...REPUBLICAN_FRONT_PRESETS[k] } }))
  return {
    id: 'front',
    label: 'Front républicain (3 électorats ensemble)',
    active: rf.uncertain ? 'incertain (0,5 en déterministe)' : `${Math.round(rf.gauche * 100)} / ${Math.round(rf.centre * 100)} / ${Math.round(rf.droite * 100)} %`,
    variants: front,
  }
}

function projectionRow({ settings, pinned, variant }: SensitivityContext): SensitivityRow {
  const projOn = settings.projection.enabled
  return {
    id: 'projection',
    label: 'Projection de campagne vers le 1er tour',
    active: projOn ? 'activée (défaut)' : 'désactivée',
    variants: [
      variant(projOn ? 'Désactivée' : 'Activée (défaut)', {
        ...pinned,
        projection: { ...settings.projection, enabled: !projOn },
      }),
    ],
  }
}

function leakRow({ settings, pinned, variant }: SensitivityContext): SensitivityRow {
  const projOn = settings.projection.enabled
  return {
    id: 'leak',
    label: 'Fuite inter-blocs du vote utile',
    active: String(CROSS_BLOC_LEAK).replace('.', ','),
    inactive: projOn ? undefined : 'sans effet : projection désactivée',
    variants: projOn ? [0.06, 0.18].map((v) => variant(String(v).replace('.', ','), pinned, { crossBlocLeak: v })) : [],
  }
}

function centreRow({ settings, pinned, variant }: SensitivityContext): SensitivityRow {
  const projOn = settings.projection.enabled
  return {
    id: 'centre',
    label: 'Concentration du centre au vote utile',
    active: String(TARGET_CONCENTRATION.centre).replace('.', ','),
    inactive: projOn ? undefined : 'sans effet : projection désactivée',
    variants: projOn ? [0.65, 0.85].map((v) => variant(String(v).replace('.', ','), pinned, { projectionTargets: { centre: v } })) : [],
  }
}

function abstainersRow({ settings, base, pinned, variant }: SensitivityContext): SensitivityRow {
  const qIsNeutral = settings.abstainerAntiRnShare === null
  return {
    id: 'abstainers',
    label: 'Nouveaux votants allant à l’adversaire du RN',
    active: qIsNeutral
      ? `miroir des exprimés (${fmtPct(base.secondRound.effectiveAbstainerAntiRnShare)}, défaut neutre)`
      : `${Math.round(settings.abstainerAntiRnShare! * 100)} %`,
    variants: qIsNeutral
      ? [
          variant('59 % (repère Ifop 2022)', { ...pinned, abstainerAntiRnShare: 0.59 }),
          variant('50 % (partage égal)', { ...pinned, abstainerAntiRnShare: 0.5 }),
        ]
      : [
          variant('Miroir des exprimés (défaut neutre)', { ...pinned, abstainerAntiRnShare: null }),
          ...[0.5]
            .filter((v) => v !== settings.abstainerAntiRnShare)
            .map((v) => variant('50 % (partage égal)', { ...pinned, abstainerAntiRnShare: v })),
        ],
  }
}

function mobilizationRow({ settings, pinned, variant }: SensitivityContext): SensitivityRow {
  const mobRange = MOBILIZATION_REFERENCE_RANGE
  return {
    id: 'mobilization',
    label: 'Mobilisation des non-exprimés du 1er tour',
    active: fmtPct(settings.abstainerMobilization),
    variants: mobRange
      .filter((v) => Math.abs(v - settings.abstainerMobilization) > 1e-9)
      .map((v) => variant(`${fmtPct(v)} (repère ${v === mobRange[0] ? 'bas Ifop' : 'haut Insee'})`, { ...pinned, abstainerMobilization: v })),
  }
}

/** Libellé de la fidélité active selon le réglage uniforme et la source des reports. */
function activeFidelityLabel(settings: Settings, df: FidelitySplit): string {
  if (settings.fidelity !== null) return `uniforme ${fmtPct(settings.fidelity)}`
  if (settings.transferSource === 'legislatives2024') {
    return `symétrique ${fmtDec(df.loyal)} / ${fmtDec(df.cross)} / ${fmtDec(df.abstention)}\u202f% (neutre)`
  }
  return 'déclarations Harris 2026 corrigées en logit'
}

/** Variante de fidélité : symétrique neutre, ou déclarations Harris 2026 corrigées selon la configuration active. */
function fidelityVariant(ctx: SensitivityContext, df: FidelitySplit): SensitivityVariant {
  const { data, settings, base, a, b, pinned, variant } = ctx
  const neutralLabel = `Symétrique neutre ${fmtDec(df.loyal)} / ${fmtDec(df.cross)} / ${fmtDec(df.abstention)}\u202f%`
  if (settings.fidelity !== null) return variant(neutralLabel, { ...pinned, fidelity: null })
  if (settings.transferSource === 'legislatives2024') {
    const rnId = base.secondRound.duel.rnId
    const isRnDuel = base.secondRound.duel.kind === 'rn-sourced'
    const declByCand = Object.fromEntries(
      [a, b].map((id) => {
        const raw = data.declaredTransfers.fidelity.byCandidate[id] ?? data.declaredTransfers.fidelity.default
        return [id, correctDeclaredFidelityLogit(raw, id === rnId, isRnDuel, data.declaredTransfers.logitCorrection)]
      }),
    )
    return variant('Déclarations Harris 2026 corrigées en logit', pinned, undefined, {
      ...data,
      transfers: { ...data.transfers, fidelity: { ...data.transfers.fidelity, byCandidate: declByCand } },
    })
  }
  return variant(neutralLabel, pinned, undefined, {
    ...data,
    declaredTransfers: {
      ...data.declaredTransfers,
      fidelity: { ...data.declaredTransfers.fidelity, default: df, byCandidate: {} },
    },
  })
}

function fidelityRow(ctx: SensitivityContext): SensitivityRow {
  const df = ctx.data.transfers.fidelity.default
  return {
    id: 'fidelity',
    label: 'Fidélité des électorats finalistes',
    active: activeFidelityLabel(ctx.settings, df),
    variants: [fidelityVariant(ctx, df)],
  }
}

const fmtGap = (g: number) => `+${fmtDec(Math.round(g * 10) / 10)} pts`

/** Libellé d'un mode d'écart entre-deux-tours ; `active` distingue la valeur affichée de celle des variantes. */
function betweenRoundsLabel(m: BetweenRoundsBiasMode, gap: number, active: boolean): string {
  if (m === 'none') return active ? 'désactivé' : 'Désactivé'
  if (m === 'mean') return `${active ? 'moy.' : 'Moy.'} 2017–2022 (${fmtGap(gap)}, défaut)`
  return `${active ? '' : 'Écart '}${m} (${fmtGap(gap)})`
}

function betweenRoundsRow({ data, settings, pinned, variant }: SensitivityContext): SensitivityRow {
  const mode = settings.betweenRoundsBias
  const gapOf = (m: BetweenRoundsBiasMode) => (m === 'none' ? 0 : betweenRoundsLastDayGap(data.secondRoundPollBias, m))
  return {
    id: 'between-rounds-bias',
    label: 'Écart derniers sondages avant T2 → résultat',
    active: betweenRoundsLabel(mode, gapOf(mode), true),
    variants: (['none', 'mean', '2022', '2017'] as const)
      .filter((m) => m !== mode)
      .map((m) => variant(betweenRoundsLabel(m, gapOf(m), false), { ...pinned, betweenRoundsBias: m })),
  }
}

function lfiLeftRow({ base, a, baseA }: SensitivityContext): SensitivityRow | null {
  const lfi = base.secondRound.lfiLeftSensitivity
  if (!lfi) return null
  const rnIsA = base.secondRound.duel.rnId === a
  const toA = (rn: number) => (rnIsA ? rn : 100 - rn)
  return {
    id: 'lfi-left',
    label: 'Report gauche hors LFI → Mélenchon',
    active: `${lfi.currentRate} %`,
    variants: [
      { label: `${lfi.lowRate} %`, scoreA: toA(lfi.rnAtLow), delta: toA(lfi.rnAtLow) - baseA },
      { label: `${lfi.highRate} %`, scoreA: toA(lfi.rnAtHigh), delta: toA(lfi.rnAtHigh) - baseA },
    ],
  }
}

/**
 * Tableau de sensibilité, sans Monte-Carlo (1 tirage, jamais lu) : pour chaque réglage non mesuré, le score
 * central déterministe du duel affiché avec les valeurs alternatives déjà documentées (changelog v2.2).
 * Chaque ligne ne change qu'un réglage à la fois. Les poids des scénarios de candidatures n'agissent que dans
 * Monte-Carlo : ils n'y figurent donc pas.
 */
export function computeSensitivity(data: SimulationData, settings: Settings): SensitivityRow[] {
  const run = (s: Settings, o: SimulateOptions = {}, d: SimulationData = data) =>
    simulate(d, s, { ...o, monteCarloIterations: 1 })
  const base = run(settings)
  const a = base.secondRound.a
  const b = base.secondRound.b
  const baseA = base.secondRound.pct.a
  const pinned: Settings = { ...settings, selectedDuel: `${a}|${b}` }
  const variant = (label: string, s: Settings, o?: SimulateOptions, d?: SimulationData): SensitivityVariant => {
    const res = run({ ...s, selectedDuel: pinned.selectedDuel }, o, d)
    return { label, scoreA: res.secondRound.pct.a, delta: res.secondRound.pct.a - baseA }
  }
  const ctx: SensitivityContext = { data, settings, base, a, b, baseA, pinned, variant }
  const rows: SensitivityRow[] = [
    frontRow(ctx),
    projectionRow(ctx),
    leakRow(ctx),
    centreRow(ctx),
    abstainersRow(ctx),
    mobilizationRow(ctx),
    fidelityRow(ctx),
  ]
  if (base.secondRound.duel.kind === 'rn-sourced') rows.push(betweenRoundsRow(ctx))
  const lfiRow = lfiLeftRow(ctx)
  if (lfiRow) rows.push(lfiRow)
  return rows
}
