// Test de référence (golden master) de `simulate` : résultat complet pour des combinaisons de réglages
// représentatives, sur les données figées uniquement (jamais les JSON vivants ni la date du jour).
// La simulation est déterministe (Monte-Carlo `mulberry32`, graine `MONTE_CARLO_SEED`) : toute différence d'instantané
// est un changement de comportement. Mise à jour volontaire : `bunx vitest run -u src/test/golden`.
import { defaultProjectionSettings } from '../../domain/polls/campaignProjection'
import { defaultSettings, simulate } from '../../domain/simulation/simulate'
import { REPUBLICAN_FRONT_PRESETS } from '../../domain/secondRound/transfers'
import type { Settings, SimulationData } from '../../domain/shared/types'
import { frozenData, frozenDataDecember } from '../frozenData'
import { serialize } from './serialize'

type Case = { name: string; data?: SimulationData; settings: Partial<Settings> }

const projection = (patch: Partial<Settings['projection']>) => ({ ...defaultProjectionSettings(), ...patch })

const CASES: Case[] = [
  { name: 'defaut-decembre', settings: {} },
  { name: 'defaut-octobre', data: frozenData, settings: {} },
  // Alliances testées par les sondeurs
  { name: 'alliance-attal-philippe', settings: { alliances: { 'attal-philippe': true } } },
  { name: 'alliance-philippe-attal', settings: { alliances: { 'philippe-attal': true } } },
  { name: 'alliance-lisnard-retailleau', settings: { alliances: { 'lisnard-retailleau': true } } },
  { name: 'alliance-lagarde-retailleau', settings: { alliances: { 'lagarde-retailleau': true } } },
  { name: 'alliances-multiples-octobre', data: frozenData, settings: { alliances: { 'attal-philippe': true, 'zemmour-lepen': true } } },
  // Front républicain
  { name: 'front-presidentielle-2022', settings: { republicanFront: { ...REPUBLICAN_FRONT_PRESETS.pres2022 } } },
  { name: 'front-median', settings: { republicanFront: { ...REPUBLICAN_FRONT_PRESETS.midpoint } } },
  { name: 'front-incertain', settings: { republicanFront: { ...REPUBLICAN_FRONT_PRESETS.uncertain } } },
  { name: 'front-par-electorat', settings: { republicanFront: { gauche: 0.3, centre: 0.8, droite: 0.1 }, lfiLeftTransferRange: [20, 60] } },
  // Écart entre-deux-tours
  { name: 'ecart-entre-deux-tours-aucun', settings: { betweenRoundsBias: 'none' } },
  { name: 'ecart-entre-deux-tours-2022', settings: { betweenRoundsBias: '2022' } },
  { name: 'ecart-entre-deux-tours-2017', settings: { betweenRoundsBias: '2017' } },
  // Horizon de projection (données du 18/10 et du 10/12 : `defaut-octobre`, `defaut-decembre`) et mode instantané
  { name: 'instantane-decembre', settings: { projection: projection({ enabled: false }) } },
  { name: 'instantane-octobre', data: frozenData, settings: { projection: projection({ enabled: false }) } },
  {
    name: 'projection-amortie-tendance',
    settings: { projection: projection({ meanReversion: 0.6, dampedTrend: 0.8, mergeCenterRight: true }) },
  },
  // Duel imposé / qualification forcée
  { name: 'duel-lepen-philippe', settings: { selectedDuel: 'lepen|philippe' } },
  { name: 'duel-philippe-melenchon-sans-rn', settings: { selectedDuel: 'philippe|melenchon' } },
  // Offre de candidatures
  { name: 'offre-sans-projection', settings: { offerProjectionEnabled: false } },
  { name: 'candidatures-sans-incertitude', settings: { candidacyUncertaintyEnabled: false } },
  { name: 'sondages-exclus', settings: { excludedPolls: ['ifop-fiducial-20261130', 'odoxa-20261203'] } },
  // Reports et participation
  { name: 'reports-declares-2027', settings: { transferSource: 'declared2027' } },
  { name: 'reports-melanges', settings: { transferSource: 'blend', declaredWeight: 0.7 } },
  {
    name: 'participation-fidelite-manuelles',
    settings: { fidelity: 0.8, firstRoundTurnout: 70, abstainerMobilization: 0.3, abstainerAntiRnShare: 0.6 },
  },
]

describe('simulate : résultats complets de référence', () => {
  it.each(CASES)('$name', async ({ name, data = frozenDataDecember, settings }) => {
    const result = simulate(data, { ...defaultSettings(), ...settings })
    await expect(serialize(result)).toMatchFileSnapshot(`./__snapshots__/simulate/${name}.json`)
  })

  it('est identique à chaque exécution (déterminisme)', () => {
    const settings = { ...defaultSettings(), selectedDuel: 'lepen|philippe' }
    expect(serialize(simulate(frozenDataDecember, settings))).toBe(serialize(simulate(frozenDataDecember, settings)))
  })
})
