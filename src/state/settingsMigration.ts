// Migration des réglages persistés (localStorage) d'une version du schéma à la suivante.
import { defaultProjectionSettings } from '../domain/polls/campaignProjection'
import { defaultSettings } from '../domain/simulation/simulate'
import { DEFAULT_LFI_LEFT_TRANSFER_RANGE, defaultRepublicanFront } from '../domain/secondRound/transfers'
import type { Settings } from '../domain/shared/types'

/** Réglages persistés d'une ancienne version : champs actuels optionnels et champs disparus. */
type PersistedSettings = Partial<Settings> & {
  hypothesisSetId?: string | null
  centerRnPresidentialWeight?: number
  lfiLeftTransfer?: number
}

type Migration = (old: PersistedSettings, version: number) => Settings

/** Projection persistée complétée des valeurs par défaut manquantes. */
const mergedProjection = (old: PersistedSettings): Settings['projection'] => {
  const defProj = defaultProjectionSettings()
  return old.projection ? { ...defProj, ...old.projection } : defProj
}

/**
 * v17 → v18 (v2.3 P1-bis) : réinitialise uniquement les anciens défauts (a = 0,20 → 0,225 ; q = 0,55 → null),
 * les choix explicites des utilisateurs sont conservés.
 */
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

/** v21 → v22 : schéma inchangé, tous les choix sont conservés et les champs manquants sont complétés. */
const migrateFrom21: Migration = (old) => ({
  ...defaultSettings(),
  ...old,
  projection: mergedProjection(old),
})

const migrateFrom20: Migration = (old) => ({
  ...defaultSettings(),
  ...old,
  betweenRoundsBias:
    old.betweenRoundsBias === 'none' || old.betweenRoundsBias === '2022' || !old.betweenRoundsBias
      ? 'mean'
      : old.betweenRoundsBias,
  projection: mergedProjection(old),
})

const migrateFrom19: Migration = (old) => ({
  ...defaultSettings(),
  ...old,
  betweenRoundsBias: old.betweenRoundsBias === 'none' || !old.betweenRoundsBias ? 'mean' : old.betweenRoundsBias,
  projection: mergedProjection(old),
})

const migrateFrom18: Migration = (old) => ({
  ...defaultSettings(),
  ...old,
  projection: mergedProjection(old),
})

const migrateFrom17: Migration = (old) => ({
  ...defaultSettings(),
  ...old,
  ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
  projection: mergedProjection(old),
})

// v2.2 → v2.3 : le choix de l'utilisateur pour la projection est conservé.
const migrateFrom16: Migration = (old) => {
  const { lfiLeftTransfer: _legacyLfi, ...rest } = old
  return {
    ...defaultSettings(),
    ...rest,
    ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
    projection: mergedProjection(old),
  }
}

const migrateFrom15: Migration = (old) => {
  const { lfiLeftTransfer: _legacyLfi, ...rest } = old
  return {
    ...defaultSettings(),
    ...rest,
    ...migrateNewVoters(old.abstainerMobilization, old.abstainerAntiRnShare),
    republicanFront: defaultRepublicanFront(),
  }
}

const migrateFrom14: Migration = (old) => {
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

const migrateFrom11To13: Migration = (old, version) => {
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

/** Alliances conservées : l'alliance dynamique `philippe-glucksmann` est retirée jusqu'à v2 ; l'ancien jeu « Philippe seul » devient une alliance. */
function legacyAlliances(old: PersistedSettings, version: number): Record<string, boolean> {
  const { 'philippe-glucksmann': _dynamic, ...keptAlliances } = old.alliances ?? {}
  const baseAlliances = version <= 2 ? keptAlliances : (old.alliances ?? {})
  return old.hypothesisSetId === 'philippe-seul' ? { ...baseAlliances, 'attal-philippe': true } : baseAlliances
}

/** Versions antérieures à v11 : seuls les choix de base sont conservés. */
const migrateLegacy: Migration = (old, version) => {
  return {
    ...defaultSettings(),
    excludedPolls: Array.isArray(old.excludedPolls) ? old.excludedPolls : [],
    alliances: legacyAlliances(old, version),
    transferOverrides: version === 1 ? {} : (old.transferOverrides ?? {}),
    minorTransfers: old.minorTransfers ?? {},
    fidelity: typeof old.fidelity === 'number' ? old.fidelity : null,
  }
}

const MIGRATIONS: Record<number, Migration> = {
  11: migrateFrom11To13,
  12: migrateFrom11To13,
  13: migrateFrom11To13,
  14: migrateFrom14,
  15: migrateFrom15,
  16: migrateFrom16,
  17: migrateFrom17,
  18: migrateFrom18,
  19: migrateFrom19,
  20: migrateFrom20,
  21: migrateFrom21,
}

/** Version de schéma la plus récente que `migrateSettings` sait lire. */
const MAX_MIGRATED_VERSION = 22

/** Migre des réglages persistés vers le schéma courant ; réinitialise si la version ou le contenu est inexploitable. */
export function migrateSettings(persisted: unknown, version: number): Settings {
  if (version < 1 || version > MAX_MIGRATED_VERSION || !persisted || typeof persisted !== 'object') {
    return defaultSettings()
  }
  return (MIGRATIONS[version] ?? migrateLegacy)(persisted as PersistedSettings, version)
}
