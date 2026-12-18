import type { ReactNode } from 'react'
import { simulationData } from '../../composition/web'
import {
  REPUBLICAN_FRONT_PRESETS,
  effectiveProfiles,
  eliminatedBlocsForProfile,
} from '../../domain/secondRound/transfers'
import { REPUBLICAN_FRONT_BLOCS } from '../../domain/shared/types'
import type {
  ProfileId,
  RepublicanFrontBloc,
  RepublicanFrontPreset,
  RepublicanFrontSettings,
  SimulationResult,
  TransferSource,
} from '../../domain/shared/types'
import { selectSettings, useSettings } from '../../state/settingsStore'
import { cand } from '../candidates'
import { num } from '../format'
import { Segmented, Slider } from './controls'

const PRESET_OPTIONS: { id: RepublicanFrontPreset; label: string; hint: string }[] = [
  {
    id: 'pres2022',
    label: 'Présidentielle 2022',
    hint: '0 % : niveau des enquêtes « jour du vote » de la présidentielle 2022',
  },
  {
    id: 'midpoint',
    label: 'Mi-chemin',
    hint: '50 % : position intermédiaire entre présidentielle 2022 (0 %), présidentielle 2017 (55 %) et législatives 2024 (100 %)',
  },
  {
    id: 'leg2024',
    label: 'Législatives 2024',
    hint: '100 % : enquête Ipsos-Talan des législatives 2024 par paire exacte de finalistes (défaut)',
  },
  {
    id: 'uncertain',
    label: 'Incertain',
    hint: '50 % à l’affichage ; dans Monte-Carlo, position tirée uniformément sur l’étendue des 3 ancres (2022, 2017 à 55 %, 2024), commune aux 3 électorats',
  },
]

const BLOC_VOTERS_DEFAULT: Record<RepublicanFrontBloc, string> = {
  gauche: 'Mélenchon, Glucksmann, Tondelier…',
  centre: 'Philippe, Attal…',
  droite: 'Lisnard, Retailleau…',
}

function blocLabel(
  bloc: RepublicanFrontBloc,
  profileId: ProfileId | undefined,
  challengerName: string | null,
): string {
  if (bloc === 'gauche') {
    if (profileId === 'lfi_rn') return 'Électeurs de gauche (hors LFI)'
    if (profileId === 'ecolo_ps_pcf_rn' && challengerName) {
      return `Électeurs de gauche (hors ${challengerName})`
    }
    return 'Électeurs de gauche'
  }
  if (bloc === 'centre') return 'Électeurs du centre'
  return 'Électeurs de droite'
}

function matchesPreset(rf: RepublicanFrontSettings, preset: RepublicanFrontPreset): boolean {
  const target = REPUBLICAN_FRONT_PRESETS[preset]
  return (
    Boolean(rf.uncertain) === Boolean(target.uncertain) &&
    REPUBLICAN_FRONT_BLOCS.every((k) => Math.abs(rf[k] - target[k]) < 0.005)
  )
}

type SettingsSnapshot = ReturnType<typeof useSettings.getState>

/** Ce que le duel affiché et les réglages disent des commandes : actives ou non, camp concerné, reports en direct. */
interface FrontState {
  isNonRnDuel: boolean
  rfDisabled: boolean
  activeProfileId: ProfileId | undefined
  activeEliminatedBlocs: Set<RepublicanFrontBloc>
  challengerName: string | null
  activeProfiles: ReturnType<typeof effectiveProfiles> | null
  rfStatusText: string
  nonRnNotice: string
  isDisplayedLfiRn: boolean
}

function nonRnNoticeOf(duel: SimulationResult['secondRound']['duel'] | undefined, duelPairLabel: string | null): string {
  return duel?.kind === 'non-rn-same-side'
    ? `Inactif sur ce duel hors RN (${duelPairLabel}) : duel de même camp sans barrage anti-RN. Sélectionnez un duel face au RN pour ajuster les reports et le front républicain.`
    : `Inactif sur ce duel hors RN (${duelPairLabel}) : ce duel utilise les reports des présidentielles 2007 et 2012 (sans barrage anti-RN). Sélectionnez un duel face au RN pour ajuster les reports et le front républicain.`
}

function rfStatusTextOf(isNonRnDuel: boolean, isDeclaredOnly: boolean): string {
  if (isNonRnDuel) return 'Sans effet sur un duel hors RN.'
  if (isDeclaredOnly) {
    return 'Inactif en mode « Déclarations 2027 » seul (ce réglage s’applique à la base historique et au mélange).'
  }
  return 'Chaque curseur règle la tenue du barrage anti-RN des électeurs éliminés de ce camp sur 3 ancres mesurées : 0 % = présidentielle 2022, 55 % = présidentielle 2017, 100 % = législatives 2024.'
}

type Duel = SimulationResult['secondRound']['duel']

const duelPairLabelOf = (result: SimulationResult | undefined): string | null =>
  result ? `${cand(result.secondRound.a).shortName} – ${cand(result.secondRound.b).shortName}` : null

const challengerNameOf = (duel: Duel | undefined): string | null =>
  duel?.challengerId ? cand(duel.challengerId).shortName : null

function activeProfilesOf(store: SettingsSnapshot, profileId: ProfileId | undefined) {
  return profileId
    ? effectiveProfiles(simulationData.transfers, simulationData.declaredTransfers, selectSettings(store))
    : null
}

function deriveFrontState(store: SettingsSnapshot, result: SimulationResult | undefined): FrontState {
  const duel = result?.secondRound.duel
  const isNonRnDuel = Boolean(duel && duel.kind !== 'rn-sourced')
  const isDeclaredOnly = store.transferSource === 'declared2027'
  const activeProfileId = duel?.kind === 'rn-sourced' ? duel.profileWeights[0]?.profileId : undefined
  return {
    isNonRnDuel,
    rfDisabled: isNonRnDuel || isDeclaredOnly,
    activeProfileId,
    activeEliminatedBlocs: new Set(activeProfileId ? eliminatedBlocsForProfile(activeProfileId) : []),
    challengerName: challengerNameOf(duel),
    activeProfiles: activeProfilesOf(store, activeProfileId),
    rfStatusText: rfStatusTextOf(isNonRnDuel, isDeclaredOnly),
    nonRnNotice: nonRnNoticeOf(duel, duelPairLabelOf(result)),
    isDisplayedLfiRn: activeProfileId === 'lfi_rn',
  }
}

/** Texte de comptage affiché sous un curseur de camp : reports en direct, camp du challenger ou électeurs types. */
function blocHint(
  bloc: RepublicanFrontBloc,
  state: FrontState,
  activeOnDuel: boolean,
): string {
  const { activeProfileId, activeProfiles, challengerName } = state
  const liveRow = activeProfileId && activeProfiles ? activeProfiles[activeProfileId][bloc] : null
  if (activeOnDuel && challengerName && liveRow) {
    return `→ ${num(liveRow.finalist, 0)} % ${challengerName} · ${num(liveRow.rn, 0)} % RN`
  }
  if (activeProfileId && challengerName) return `Camp de ${challengerName} (actif sur autres duels)`
  return BLOC_VOTERS_DEFAULT[bloc]
}

function BlocFrontCard({
  bloc,
  state,
  value,
  onChange,
}: {
  bloc: RepublicanFrontBloc
  state: FrontState
  value: number
  onChange: (value: number) => void
}) {
  const label = blocLabel(bloc, state.activeProfileId, state.challengerName)
  const activeOnDuel = !state.rfDisabled && state.activeEliminatedBlocs.has(bloc)
  const hint = blocHint(bloc, state, activeOnDuel)
  return (
    <div
      className={`rounded-md bg-surface px-2.5 py-2 text-xs shadow-xs ${activeOnDuel ? 'ring-1 ring-ballpoint/45' : ''}`}
    >
      <div className="mb-1 flex items-baseline justify-between gap-1">
        <span className="font-medium leading-snug text-ink">{label}</span>
        <span className="num shrink-0 font-semibold text-ink">{num(value * 100, 0)}&#8239;%</span>
      </div>
      <Slider
        label={`Front républicain : ${label}`}
        value={Math.round(value * 100)}
        onValueChange={(v) => onChange(v / 100)}
        min={0}
        max={100}
        step={5}
        disabled={state.rfDisabled}
      />
      <span
        className={`mt-1 block truncate text-[0.7rem] ${activeOnDuel ? 'font-medium text-ballpoint' : 'text-ink-3'}`}
        title={hint}
      >
        {hint}
      </span>
    </div>
  )
}

const SOURCE_OPTIONS: { value: TransferSource; label: string; hint: string }[] = [
  {
    value: 'legislatives2024',
    label: 'Base historique',
    hint: 'Défaut : interpolation logit entre présidentielle 2022 (0 %) et législatives 2024 (100 %)',
  },
  {
    value: 'blend',
    label: 'Mélange hist. / 2027',
    hint: 'Moyenne pondérée entre base historique et déclarations 2027 corrigées en logit',
  },
  {
    value: 'declared2027',
    label: 'Déclarations 2027',
    hint: 'Option : reports déclarés Harris/Odoxa 2026 corrigés en logit (désactive le front républicain 2022 ↔ 2024)',
  },
]

const SOURCE_EXPLANATIONS: Record<TransferSource, string> = {
  legislatives2024:
    'Interpolation logit linéaire par morceaux sur 3 ancres mesurées : présidentielle 2022 (0 %), présidentielle 2017 (55 %) et législatives 2024 (Ipsos-Talan par paire exacte de finalistes, 100 %), réglée ci-dessous.',
  blend:
    'Combine la base historique 2022 ↔ 2024 (réglée ci-dessous) avec les déclarations d’intention 2027 corrigées sur échelle logit.',
  declared2027:
    'Reports déclarés dans les sondages de 2026 (Harris / Odoxa), corrigés sur échelle logit de l’écart moyen campagne → scrutin (2017 et 2022). Désactive le réglage du front républicain ci-dessous.',
}

/** 1. Source des reports de voix (duels face au RN) — commande directement le front républicain. */
function TransferSourceSection({ store, state }: { store: SettingsSnapshot; state: FrontState }) {
  const { isNonRnDuel } = state
  const { transferSource, declaredWeight } = store
  return (
    <div className="space-y-2">
      <p className="text-[0.95rem] font-medium text-ink">Source des reports de voix (duels face au RN)</p>
      {isNonRnDuel && <p className="text-xs text-ink-3">{state.nonRnNotice}</p>}
      <div
        aria-disabled={isNonRnDuel}
        className={isNonRnDuel ? 'pointer-events-none space-y-2 opacity-50' : 'space-y-2'}
      >
        <Segmented<TransferSource>
          label="Source des reports au second tour"
          value={transferSource}
          onValueChange={store.setTransferSource}
          disabled={isNonRnDuel}
          options={SOURCE_OPTIONS}
        />
        {!isNonRnDuel && <p className="text-xs text-ink-3">{SOURCE_EXPLANATIONS[transferSource]}</p>}
        {transferSource === 'blend' && (
          <div className="flex items-center gap-3 rounded-md bg-surface px-3 py-2 text-xs shadow-xs">
            <span className="shrink-0 font-medium text-ink-2">Poids des déclarations 2027</span>
            <Slider
              label="Poids des déclarations 2027"
              value={declaredWeight * 100}
              onValueChange={(v) => store.setDeclaredWeight(v / 100)}
              min={0}
              max={100}
              step={5}
              disabled={isNonRnDuel}
            />
            <span className="num w-10 text-right font-semibold text-ink">
              {num(declaredWeight * 100, 0)}&#8239;%
            </span>
          </div>
        )}
      </div>
    </div>
  )
}

function PresetButtons({ store, rfDisabled }: { store: SettingsSnapshot; rfDisabled: boolean }) {
  return (
    <div role="group" aria-label="Préréglages du front républicain" className="flex flex-wrap gap-1.5">
      {PRESET_OPTIONS.map((p) => {
        const active = matchesPreset(store.republicanFront, p.id)
        return (
          <button
            key={p.id}
            type="button"
            disabled={rfDisabled}
            title={p.hint}
            aria-pressed={active}
            onClick={() => store.applyRepublicanFrontPreset(p.id)}
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors disabled:cursor-not-allowed ${
              active
                ? 'bg-ballpoint text-surface shadow-xs'
                : 'bg-surface text-ink-2 ring-1 ring-rule hover:bg-sunken hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        )
      })}
    </div>
  )
}

function GlobalPositionSlider({ store, rfDisabled }: { store: SettingsSnapshot; rfDisabled: boolean }) {
  const rf = store.republicanFront
  const avg = REPUBLICAN_FRONT_BLOCS.reduce((sum, k) => sum + rf[k], 0) / REPUBLICAN_FRONT_BLOCS.length
  return (
    <div className="rounded-md bg-surface px-3 py-2 text-xs shadow-xs">
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="font-semibold text-ink">Position globale (2022 → 2024)</span>
        <span className="num font-medium text-ink">{num(avg * 100, 0)}&#8239;%</span>
      </div>
      <Slider
        label="Intensité globale du front républicain"
        value={Math.round(avg * 100)}
        onValueChange={(v) => store.setRepublicanFrontGlobal(v / 100)}
        min={0}
        max={100}
        step={5}
        disabled={rfDisabled}
      />
    </div>
  )
}

/** Rappel sur un duel LFI – RN : le curseur « gauche hors LFI » pilote les reports des autres candidats de gauche. */
function LfiRnNote({ range }: { range: readonly [number, number] }) {
  return (
    <p className="text-[0.72rem] leading-snug text-ink-3">
      Sur un duel LFI – RN, <strong>Électeurs de gauche (hors LFI)</strong> pilote les reports de Glucksmann,
      Tondelier et Roussel (100&#8239;% = 72&#8239;% repère NFP 2024, 55&#8239;% = 56,6&#8239;% repère Prés. 2017,
      0&#8239;% = 45,9&#8239;% niveau Prés. 2022 ; incertitude tirée dans Monte-Carlo sur{' '}
      <span className="num font-medium">
        {range[0]}–{range[1]}&#8239;%
      </span>
      ).
    </p>
  )
}

/** 2. Front républicain par électorat qui se reporte (2022 ↔ 2024). */
function FrontSection({ store, state }: { store: SettingsSnapshot; state: FrontState }) {
  const { rfDisabled } = state
  const isDefaultRf = matchesPreset(store.republicanFront, 'leg2024')
  return (
    <div className="space-y-3 border-t border-rule/80 pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[0.95rem] font-medium text-ink">
          Front républicain par électorat qui se reporte (2022 ↔ 2024)
        </p>
        {!isDefaultRf && !rfDisabled && (
          <button type="button" className="link text-xs" onClick={store.resetRepublicanFront}>
            Rétablir
          </button>
        )}
      </div>

      <p className="text-xs text-ink-3">{state.rfStatusText}</p>

      <div
        aria-disabled={rfDisabled}
        className={rfDisabled ? 'pointer-events-none space-y-3 opacity-50' : 'space-y-3'}
      >
        <PresetButtons store={store} rfDisabled={rfDisabled} />
        <GlobalPositionSlider store={store} rfDisabled={rfDisabled} />

        <div className="grid gap-2 sm:grid-cols-3">
          {REPUBLICAN_FRONT_BLOCS.map((bloc) => (
            <BlocFrontCard
              key={bloc}
              bloc={bloc}
              state={state}
              value={store.republicanFront[bloc]}
              onChange={(v) => store.setRepublicanFront(bloc, v)}
            />
          ))}
        </div>

        {state.isDisplayedLfiRn && !rfDisabled && <LfiRnNote range={store.lfiLeftTransferRange} />}
      </div>
    </div>
  )
}

/**
 * Bloc unifié des reports face au RN :
 * 1. Source des reports (Base historique 2022 ↔ 2024, Mélange hist. / 2027, Déclarations 2027) — placée au-dessus
 *    pour rendre explicite son lien direct avec le front républicain.
 * 2. Front républicain par électorat éliminé du 1er tour qui se reporte (`gauche`, `centre`, `droite`),
 *    interpolé en logit entre Présidentielle 2022 (0 %) et Législatives 2024 par paire exacte de finalistes (100 %).
 */
export function RepublicanFrontControls({
  compact = false,
  result,
  footer,
}: {
  compact?: boolean
  result?: SimulationResult
  footer?: ReactNode
}) {
  const store = useSettings()
  const state = deriveFrontState(store, result)

  return (
    <div className={compact ? 'space-y-4' : 'space-y-4 rounded-lg border border-rule bg-paper/60 p-3.5'}>
      <TransferSourceSection store={store} state={state} />
      <FrontSection store={store} state={state} />
      {footer && <div className="border-t border-rule/80 pt-2.5">{footer}</div>}
    </div>
  )
}
