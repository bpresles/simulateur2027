import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Settings, TransferValues } from '../domain/shared/types'
import { selectSettings, useSettings } from './settingsStore'

const baseSettings = vi.hoisted(() => (): Settings =>
  ({
    excludedPolls: [],
    alliances: {},
    offerProjectionEnabled: true,
    candidacyUncertaintyEnabled: true,
    projection: {
      enabled: true,
      mergeCenterRight: false,
      meanReversion: 0.1,
      dampedTrend: 0.2,
      usefulVote: { gauche: { a: 1, b: 2 }, centre: { a: 3, b: 4 } },
    },
    transferSource: 'historique',
    declaredWeight: 0.5,
    republicanFront: { gauche: 0.4, centre: 0.5, droite: 0.6 },
    lfiLeftTransferRange: [30, 70],
    transferOverrides: {},
    minorTransfers: {},
    fidelity: null,
    firstRoundTurnout: 0.7,
    abstainerMobilization: 0.2,
    abstainerAntiRnShare: null,
    betweenRoundsBias: 'mean',
    selectedDuel: null,
  }) as unknown as Settings)

vi.mock('../domain/simulation/simulate', () => ({ defaultSettings: vi.fn(() => baseSettings()) }))
vi.mock('../domain/polls/campaignProjection', () => ({
  defaultProjectionSettings: vi.fn(() => ({ enabled: false, mergeCenterRight: true, meanReversion: 0, dampedTrend: 0 })),
}))
vi.mock('../domain/secondRound/transfers', () => ({
  DEFAULT_LFI_LEFT_TRANSFER_RANGE: [25, 75],
  defaultRepublicanFront: vi.fn(() => ({ gauche: 0.9, centre: 0.9, droite: 0.9 })),
  REPUBLICAN_FRONT_PRESETS: { incertain: { gauche: 0.1, centre: 0.2, droite: 0.3 } },
}))
vi.mock('./settingsMigration', () => ({ migrateSettings: vi.fn() }))

const state = () => useSettings.getState()
const current = () => selectSettings(state())

describe('settingsStore', () => {
  beforeEach(() => {
    useSettings.setState({ ...baseSettings() })
  })

  it('selectSettings ne renvoie que les 17 réglages, sans les actions', () => {
    const settings = selectSettings(state())

    expect(Object.keys(settings).sort()).toEqual(Object.keys(baseSettings()).sort())
    expect(settings.betweenRoundsBias).toBe('mean')
  })

  it.each([
    ['exclut un sondage', 'p1', false, [], ['p1']],
    ['ne duplique pas une exclusion', 'p1', false, ['p1'], ['p1']],
    ['réinclut un sondage', 'p1', true, ['p1', 'p2'], ['p2']],
  ])('setPollIncluded : %s', (_label, id, included, before, after) => {
    useSettings.setState({ excludedPolls: before })

    state().setPollIncluded(id, included)

    expect(state().excludedPolls).toEqual(after)
  })

  it.each([
    ['includeAllPolls', () => state().includeAllPolls(), { excludedPolls: [] }],
    ['setAlliances', () => state().setAlliances({ x: true }), { alliances: { x: true } }],
    ['setOfferProjectionEnabled', () => state().setOfferProjectionEnabled(false), { offerProjectionEnabled: false }],
    ['setCandidacyUncertaintyEnabled', () => state().setCandidacyUncertaintyEnabled(false), { candidacyUncertaintyEnabled: false }],
    ['setTransferSource', () => state().setTransferSource('declare' as never), { transferSource: 'declare' }],
    ['setDeclaredWeight', () => state().setDeclaredWeight(0.8), { declaredWeight: 0.8 }],
    ['setFidelity', () => state().setFidelity(0.7), { fidelity: 0.7 }],
    ['setFirstRoundTurnout', () => state().setFirstRoundTurnout(0.6), { firstRoundTurnout: 0.6 }],
    ['setAbstainerMobilization', () => state().setAbstainerMobilization(0.3), { abstainerMobilization: 0.3 }],
    ['setAbstainerAntiRnShare', () => state().setAbstainerAntiRnShare(0.4), { abstainerAntiRnShare: 0.4 }],
    ['setBetweenRoundsBias', () => state().setBetweenRoundsBias('2017'), { betweenRoundsBias: '2017' }],
    ['setSelectedDuel', () => state().setSelectedDuel('duel-1'), { selectedDuel: 'duel-1' }],
  ] as const)('%s met à jour le seul champ concerné', (_name, act, patch) => {
    useSettings.setState({ excludedPolls: ['p1'] })

    act()

    expect(current()).toEqual({ ...baseSettings(), excludedPolls: ['p1'], ...patch })
  })

  it('actions de projection : activation, fusion centre-droite, retour à la moyenne, tendance amortie', () => {
    state().setProjectionEnabled(false)
    state().setMergeCenterRight(true)
    state().setMeanReversion(0.5)
    state().setDampedTrend(0.6)

    expect(state().projection).toMatchObject({ enabled: false, mergeCenterRight: true, meanReversion: 0.5, dampedTrend: 0.6 })
  })

  it('setBlocUsefulVote : fusionne le patch dans le bloc visé sans toucher les autres', () => {
    state().setBlocUsefulVote('gauche' as never, { b: 9 } as never)

    expect(state().projection.usefulVote).toEqual({ gauche: { a: 1, b: 9 }, centre: { a: 3, b: 4 } })
  })

  it.each([
    [true, true],
    [false, false],
  ])('resetProjection garde l\'activation courante (%s) et remet le reste par défaut', (enabled, expected) => {
    state().setProjectionEnabled(enabled)

    state().resetProjection()

    expect(state().projection).toEqual({ enabled: expected, mergeCenterRight: true, meanReversion: 0, dampedTrend: 0 })
  })

  it('setRepublicanFront : arrondit au centième, borne à [0 ; 1] et ne change que le bloc visé', () => {
    state().setRepublicanFront('centre', 0.456)
    expect(state().republicanFront).toEqual({ gauche: 0.4, centre: 0.46, droite: 0.6 })

    state().setRepublicanFront('gauche', 1.7)
    state().setRepublicanFront('droite', -2)
    expect(state().republicanFront).toEqual({ gauche: 1, centre: 0.46, droite: 0 })
  })

  it.each([
    ['cible ≤ 0 : tout à 0', -0.3, { gauche: 0, centre: 0, droite: 0 }],
    ['cible ≥ 1 : tout à 1', 1.4, { gauche: 1, centre: 1, droite: 1 }],
    ['cible intermédiaire : décalage de la moyenne (0,5) vers la cible', 0.7, { gauche: 0.6, centre: 0.7, droite: 0.8 }],
    ['décalage qui sortirait de [0 ; 1] : borné', 0.05, { gauche: 0, centre: 0.05, droite: 0.15 }],
  ])('setRepublicanFrontGlobal : %s', (_label, target, expected) => {
    state().setRepublicanFrontGlobal(target)

    expect(state().republicanFront).toEqual(expected)
  })

  it('applyRepublicanFrontPreset : copie le préréglage ; resetRepublicanFront : valeur par défaut', () => {
    state().applyRepublicanFrontPreset('incertain' as never)
    expect(state().republicanFront).toEqual({ gauche: 0.1, centre: 0.2, droite: 0.3 })

    state().resetRepublicanFront()
    expect(state().republicanFront).toEqual({ gauche: 0.9, centre: 0.9, droite: 0.9 })
  })

  it.each([
    ['ordonne les bornes', [60, 20], [20, 60]],
    ['arrondit', [20.4, 60.6], [20, 61]],
    ['borne à 5 et 95', [-10, 200], [5, 95]],
  ] as [string, [number, number], [number, number]][])('setLfiLeftTransferRange : %s', (_label, input, expected) => {
    state().setLfiLeftTransferRange(input)

    expect(state().lfiLeftTransferRange).toEqual(expected)
  })

  it('resetLfiLeftTransferRange : plage par défaut, copiée', () => {
    state().resetLfiLeftTransferRange()

    expect(state().lfiLeftTransferRange).toEqual([25, 75])
  })

  describe('setTransferOverride', () => {
    const values = { a: 1 } as unknown as TransferValues
    const other = { b: 2 } as unknown as TransferValues

    it('ajoute une surcharge à un profil absent', () => {
      state().setTransferOverride('p' as never, 'gauche' as never, values)

      expect(state().transferOverrides).toEqual({ p: { gauche: values } })
    })

    it('remplace la surcharge d\'un bloc et garde les autres blocs du profil', () => {
      useSettings.setState({ transferOverrides: { p: { gauche: values, centre: other } } as never })

      state().setTransferOverride('p' as never, 'gauche' as never, other)

      expect(state().transferOverrides).toEqual({ p: { centre: other, gauche: other } })
    })

    it('retire un bloc et garde le profil tant qu\'il reste une surcharge', () => {
      useSettings.setState({ transferOverrides: { p: { gauche: values, centre: other } } as never })

      state().setTransferOverride('p' as never, 'gauche' as never, undefined)

      expect(state().transferOverrides).toEqual({ p: { centre: other } })
    })

    it('retire le profil quand sa dernière surcharge disparaît', () => {
      useSettings.setState({ transferOverrides: { p: { gauche: values }, q: { gauche: other } } as never })

      state().setTransferOverride('p' as never, 'gauche' as never, undefined)

      expect(state().transferOverrides).toEqual({ q: { gauche: other } })
    })
  })

  it('setMinorTransfer : ajoute, remplace, puis rétablit le défaut avec undefined', () => {
    state().setMinorTransfer('ruffin' as never, 't1')
    state().setMinorTransfer('villepin' as never, 't2')
    expect(state().minorTransfers).toEqual({ ruffin: 't1', villepin: 't2' })

    state().setMinorTransfer('ruffin' as never, 't3')
    expect(state().minorTransfers).toEqual({ villepin: 't2', ruffin: 't3' })

    state().setMinorTransfer('ruffin' as never, undefined)
    expect(state().minorTransfers).toEqual({ villepin: 't2' })
  })

  it('resetTransfers : remet les seuls réglages de reports par défaut', () => {
    useSettings.setState({
      excludedPolls: ['p1'],
      transferSource: 'declare' as never,
      declaredWeight: 1,
      fidelity: 0.9,
      betweenRoundsBias: '2017' as never,
      minorTransfers: { x: 'y' } as never,
    })

    state().resetTransfers()

    expect(current()).toEqual({ ...baseSettings(), excludedPolls: ['p1'] })
  })

  it('resetAll : remet tous les réglages par défaut', () => {
    useSettings.setState({ excludedPolls: ['p1'], fidelity: 0.9, selectedDuel: 'd' })

    state().resetAll()

    expect(current()).toEqual(baseSettings())
  })
})
