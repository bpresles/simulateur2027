import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import { defaultProjectionSettings } from '../domain/polls/campaignProjection'
import { defaultSettings } from '../domain/simulation/simulate'
import {
  DEFAULT_LFI_LEFT_TRANSFER_RANGE,
  defaultRepublicanFront,
  REPUBLICAN_FRONT_PRESETS,
} from '../domain/secondRound/transfers'
import { REPUBLICAN_FRONT_BLOCS } from '../domain/shared/types'
import type {
  BetweenRoundsBiasMode,
  Bloc,
  BlocUsefulVote,
  CandidateId,
  ProfileId,
  RepublicanFrontBloc,
  RepublicanFrontPreset,
  Settings,
  TransferSource,
  TransferValues,
} from '../domain/shared/types'

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v))
const clamp01 = (v: number) => clamp(v, 0, 1)
const roundPct = (v: number) => Math.round(clamp01(v) * 100) / 100

interface SettingsActions {
  setPollIncluded: (pollId: string, included: boolean) => void
  includeAllPolls: () => void
  /** Remplace les alliances actives (seules les combinaisons testées sont appliquées). */
  setAlliances: (alliances: Record<string, boolean>) => void
  setOfferProjectionEnabled: (enabled: boolean) => void
  setCandidacyUncertaintyEnabled: (enabled: boolean) => void
  setProjectionEnabled: (enabled: boolean) => void
  setBlocUsefulVote: (bloc: Bloc, patch: Partial<BlocUsefulVote>) => void
  setMergeCenterRight: (merged: boolean) => void
  setMeanReversion: (reversion: number) => void
  setDampedTrend: (trend: number) => void
  resetProjection: () => void
  setTransferSource: (source: TransferSource) => void
  setDeclaredWeight: (weight: number) => void
  setRepublicanFront: (bloc: RepublicanFrontBloc, value: number) => void
  setRepublicanFrontGlobal: (value: number) => void
  applyRepublicanFrontPreset: (preset: RepublicanFrontPreset) => void
  resetRepublicanFront: () => void
  setLfiLeftTransferRange: (range: [number, number]) => void
  resetLfiLeftTransferRange: () => void
  setTransferOverride: (profile: ProfileId, bloc: Bloc, values: TransferValues | undefined) => void
  /** `undefined` rétablit la répartition par défaut des électeurs de ce petit candidat. */
  setMinorTransfer: (id: CandidateId, transferId: string | undefined) => void
  setFidelity: (fidelity: number | null) => void
  setFirstRoundTurnout: (turnout: number) => void
  setAbstainerMobilization: (mob: number) => void
  setAbstainerAntiRnShare: (share: number | null) => void
  setBetweenRoundsBias: (mode: BetweenRoundsBiasMode) => void
  setSelectedDuel: (duelId: string | null) => void
  resetTransfers: () => void
  resetAll: () => void
}

export type SettingsStore = Settings & SettingsActions

const STORAGE_KEY = 'simulateur2027:settings'
const STORAGE_VERSION = 21

export const useSettings = create<SettingsStore>()(
  persist(
    (set) => ({
      ...defaultSettings(),
      setPollIncluded: (pollId, included) =>
        set((s) => {
          const rest = s.excludedPolls.filter((id) => id !== pollId)
          return { excludedPolls: included ? rest : [...rest, pollId] }
        }),
      includeAllPolls: () => set({ excludedPolls: [] }),
      setAlliances: (alliances) => set({ alliances }),
      setOfferProjectionEnabled: (offerProjectionEnabled) => set({ offerProjectionEnabled }),
      setCandidacyUncertaintyEnabled: (candidacyUncertaintyEnabled) => set({ candidacyUncertaintyEnabled }),
      setProjectionEnabled: (enabled) => set((s) => ({ projection: { ...s.projection, enabled } })),
      setBlocUsefulVote: (bloc, patch) =>
        set((s) => ({
          projection: {
            ...s.projection,
            usefulVote: {
              ...s.projection.usefulVote,
              [bloc]: { ...s.projection.usefulVote[bloc], ...patch },
            },
          },
        })),
      setMergeCenterRight: (mergeCenterRight) =>
        set((s) => ({ projection: { ...s.projection, mergeCenterRight } })),
      setMeanReversion: (meanReversion) => set((s) => ({ projection: { ...s.projection, meanReversion } })),
      setDampedTrend: (dampedTrend) => set((s) => ({ projection: { ...s.projection, dampedTrend } })),
      resetProjection: () =>
        set((s) => ({
          projection: { ...defaultProjectionSettings(), enabled: s.projection.enabled },
        })),
      setTransferSource: (transferSource) => set({ transferSource }),
      setDeclaredWeight: (declaredWeight) => set({ declaredWeight }),
      setRepublicanFront: (bloc, value) =>
        set((s) => ({
          republicanFront: {
            gauche: s.republicanFront.gauche,
            centre: s.republicanFront.centre,
            droite: s.republicanFront.droite,
            [bloc]: roundPct(value),
          },
        })),
      setRepublicanFrontGlobal: (value) =>
        set((s) => {
          const target = clamp01(value)
          if (target <= 0) return { republicanFront: { gauche: 0, centre: 0, droite: 0 } }
          if (target >= 1) return { republicanFront: { gauche: 1, centre: 1, droite: 1 } }
          const avg =
            REPUBLICAN_FRONT_BLOCS.reduce((sum, k) => sum + s.republicanFront[k], 0) /
            REPUBLICAN_FRONT_BLOCS.length
          const delta = target - avg
          return {
            republicanFront: {
              gauche: roundPct(s.republicanFront.gauche + delta),
              centre: roundPct(s.republicanFront.centre + delta),
              droite: roundPct(s.republicanFront.droite + delta),
            },
          }
        }),
      applyRepublicanFrontPreset: (preset) =>
        set({ republicanFront: { ...REPUBLICAN_FRONT_PRESETS[preset] } }),
      resetRepublicanFront: () => set({ republicanFront: defaultRepublicanFront() }),
      setLfiLeftTransferRange: (range) => {
        const lo = Math.round(clamp(Math.min(range[0], range[1]), 5, 95))
        const hi = Math.round(clamp(Math.max(range[0], range[1]), 5, 95))
        set({ lfiLeftTransferRange: [lo, hi] })
      },
      resetLfiLeftTransferRange: () =>
        set({
          lfiLeftTransferRange: [...DEFAULT_LFI_LEFT_TRANSFER_RANGE],
        }),
      setTransferOverride: (profile, bloc, values) =>
        set((s) => {
          const { [bloc]: _, ...rows } = s.transferOverrides[profile] ?? {}
          const nextProfile = values ? { ...rows, [bloc]: values } : rows
          if (Object.keys(nextProfile).length === 0) {
            const { [profile]: _p, ...rest } = s.transferOverrides
            return { transferOverrides: rest }
          }
          return { transferOverrides: { ...s.transferOverrides, [profile]: nextProfile } }
        }),
      setMinorTransfer: (id, transferId) =>
        set((s) => {
          const { [id]: _, ...rest } = s.minorTransfers
          return { minorTransfers: transferId === undefined ? rest : { ...rest, [id]: transferId } }
        }),
      setFidelity: (fidelity) => set({ fidelity }),
      setFirstRoundTurnout: (firstRoundTurnout) => set({ firstRoundTurnout }),
      setAbstainerMobilization: (abstainerMobilization) => set({ abstainerMobilization }),
      setAbstainerAntiRnShare: (abstainerAntiRnShare) => set({ abstainerAntiRnShare }),
      setBetweenRoundsBias: (betweenRoundsBias) => set({ betweenRoundsBias }),
      setSelectedDuel: (selectedDuel) => set({ selectedDuel }),
      resetTransfers: () => {
        const d = defaultSettings()
        set({
          transferSource: d.transferSource,
          declaredWeight: d.declaredWeight,
          republicanFront: d.republicanFront,
          lfiLeftTransferRange: d.lfiLeftTransferRange,
          transferOverrides: d.transferOverrides,
          minorTransfers: d.minorTransfers,
          fidelity: d.fidelity,
          firstRoundTurnout: d.firstRoundTurnout,
          abstainerMobilization: d.abstainerMobilization,
          abstainerAntiRnShare: d.abstainerAntiRnShare,
          betweenRoundsBias: d.betweenRoundsBias,
        })
      },
      resetAll: () => set(defaultSettings()),
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): Settings => ({
        excludedPolls: s.excludedPolls,
        alliances: s.alliances,
        offerProjectionEnabled: s.offerProjectionEnabled,
        candidacyUncertaintyEnabled: s.candidacyUncertaintyEnabled,
        projection: s.projection,
        transferSource: s.transferSource,
        declaredWeight: s.declaredWeight,
        republicanFront: s.republicanFront,
        lfiLeftTransferRange: s.lfiLeftTransferRange,
        transferOverrides: s.transferOverrides,
        minorTransfers: s.minorTransfers,
        fidelity: s.fidelity,
        firstRoundTurnout: s.firstRoundTurnout,
        abstainerMobilization: s.abstainerMobilization,
        abstainerAntiRnShare: s.abstainerAntiRnShare,
        betweenRoundsBias: s.betweenRoundsBias,
        selectedDuel: s.selectedDuel,
      }),
      migrate: (persisted, version) => {
        if (version < 1 || version > 21 || !persisted || typeof persisted !== 'object')
          return defaultSettings()
        const old = persisted as Partial<Settings> & {
          hypothesisSetId?: string | null
          centerRnPresidentialWeight?: number
          lfiLeftTransfer?: number
        }
        if (version === 20) {
          const defProj = defaultProjectionSettings()
          return {
            ...defaultSettings(),
            ...old,
            betweenRoundsBias:
              old.betweenRoundsBias === 'none' || old.betweenRoundsBias === '2022' || !old.betweenRoundsBias
                ? 'mean'
                : old.betweenRoundsBias,
            projection: old.projection ? { ...defProj, ...old.projection } : defProj,
          }
        }
        if (version === 19) {
          const defProj = defaultProjectionSettings()
          return {
            ...defaultSettings(),
            ...old,
            betweenRoundsBias:
              old.betweenRoundsBias === 'none' || !old.betweenRoundsBias ? 'mean' : old.betweenRoundsBias,
            projection: old.projection ? { ...defProj, ...old.projection } : defProj,
          }
        }
        if (version === 18) {
          const defProj = defaultProjectionSettings()
          return {
            ...defaultSettings(),
            ...old,
            projection: old.projection ? { ...defProj, ...old.projection } : defProj,
          }
        }
        // v17 → v18 (v2.3 P1-bis) : réinitialise uniquement les anciens défauts (a = 0,20 → 0,225 ; q = 0,55 → null),
        // les choix explicites des utilisateurs sont conservés.
        const migrateNewVoters = (
          mob: number | undefined,
          q: number | null | undefined,
        ): { abstainerMobilization: number; abstainerAntiRnShare: number | null } => {
          const def = defaultSettings()
          return {
            abstainerMobilization: mob === undefined || Math.abs(mob - 0.2) < 1e-9 ? def.abstainerMobilization : mob,
            abstainerAntiRnShare: q === undefined || (q !== null && Math.abs(q - 0.55) < 1e-9) ? def.abstainerAntiRnShare : q,
          }
        }
        if (version === 17) {
          const defProj = defaultProjectionSettings()
          return {
            ...defaultSettings(),
            ...old,
            ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
            projection: old.projection ? { ...defProj, ...old.projection } : defProj,
          }
        }
        if (version === 16) {
          // v2.2 → v2.3 : le choix de l'utilisateur pour la projection est conservé.
          const { lfiLeftTransfer: _legacyLfi, ...rest } = old
          const defProj = defaultProjectionSettings()
          return {
            ...defaultSettings(),
            ...rest,
            ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
            projection: old.projection ? { ...defProj, ...old.projection } : defProj,
          }
        }
        if (version === 15) {
          const { lfiLeftTransfer: _legacyLfi, ...rest } = old
          return {
            ...defaultSettings(),
            ...rest,
            ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
            republicanFront: defaultRepublicanFront(),
          }
        }
        if (version === 14) {
          const { lfiLeftTransfer: _legacyLfi, ...rest } = old
          const defProj = defaultProjectionSettings()
          return {
            ...defaultSettings(),
            ...rest,
            ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
            projection: old.projection ? { ...defProj, ...old.projection, enabled: true } : defProj,
            republicanFront: defaultRepublicanFront(),
            candidacyUncertaintyEnabled: true,
          }
        }
        if (version >= 11 && version <= 13) {
          const { centerRnPresidentialWeight: _legacy, lfiLeftTransfer: _legacyLfi, ...rest } = old
          const defProj = defaultProjectionSettings()
          const keptProj =
            version >= 12 && old.projection
              ? {
                  ...defProj,
                  enabled: true,
                  usefulVote: old.projection.usefulVote,
                  mergeCenterRight: old.projection.mergeCenterRight,
                }
              : defProj
          return {
            ...defaultSettings(),
            ...rest,
            ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
            projection: keptProj,
            republicanFront: defaultRepublicanFront(),
            lfiLeftTransferRange: [...DEFAULT_LFI_LEFT_TRANSFER_RANGE],
            candidacyUncertaintyEnabled: true,
          }
        }
        const { 'philippe-glucksmann': _dynamic, ...keptAlliances } = old.alliances ?? {}
        const baseAlliances = version <= 2 ? keptAlliances : (old.alliances ?? {})
        const alliances =
          old.hypothesisSetId === 'philippe-seul'
            ? { ...baseAlliances, 'attal-philippe': true }
            : baseAlliances
        return {
          ...defaultSettings(),
          excludedPolls: Array.isArray(old.excludedPolls) ? old.excludedPolls : [],
          alliances,
          transferOverrides: version === 1 ? {} : (old.transferOverrides ?? {}),
          minorTransfers: old.minorTransfers ?? {},
          fidelity: typeof old.fidelity === 'number' ? old.fidelity : null,
        }
      },
    },
  ),
)

export function selectSettings(s: SettingsStore): Settings {
  return {
    excludedPolls: s.excludedPolls,
    alliances: s.alliances,
    offerProjectionEnabled: s.offerProjectionEnabled,
    candidacyUncertaintyEnabled: s.candidacyUncertaintyEnabled,
    projection: s.projection,
    transferSource: s.transferSource,
    declaredWeight: s.declaredWeight,
    republicanFront: s.republicanFront,
    lfiLeftTransferRange: s.lfiLeftTransferRange,
    transferOverrides: s.transferOverrides,
    minorTransfers: s.minorTransfers,
    fidelity: s.fidelity,
    firstRoundTurnout: s.firstRoundTurnout,
    abstainerMobilization: s.abstainerMobilization,
    abstainerAntiRnShare: s.abstainerAntiRnShare,
    betweenRoundsBias: s.betweenRoundsBias,
    selectedDuel: s.selectedDuel,
  }
}
