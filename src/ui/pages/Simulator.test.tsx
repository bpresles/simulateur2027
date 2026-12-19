// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SimulationResult } from '../../domain/shared/types'
import { ScenarioBar } from '../components/ScenarioBar'
import { FirstRoundChart } from '../components/FirstRoundChart'
import { Simulator } from './Simulator'

vi.mock('../../composition/web', () => ({ simulationData: { polls: { secondRoundPolls: ['duels'] } } }))
vi.mock('../../domain/polls/pollAverage', () => ({ POLL_HALF_LIFE_DAYS: 21, SAMPLE_SIZE_CAP: 2000 }))
vi.mock('../../domain/secondRound/secondRound', () => ({ noIntentionRange: vi.fn() }))
vi.mock('../format', () => ({
  integer: (v: number) => `n${v}`,
  range: (a: number, b: number) => `de ${a} à ${b}`,
}))
vi.mock('../Link', () => ({ Link: ({ children }: { children: ReactNode }) => <a href="#x">{children}</a> }))
vi.mock('../components/CampaignTrajectory', () => ({ CampaignTrajectory: vi.fn(() => <div data-testid="CampaignTrajectory" />) }))
vi.mock('../components/ElectedPresident', () => ({ ElectedPresident: vi.fn(() => <div data-testid="ElectedPresident" />) }))
vi.mock('../components/FirstRoundChart', () => ({ FirstRoundChart: vi.fn(() => <div data-testid="FirstRoundChart" />) }))
vi.mock('../components/FirstRoundUncertainty', () => ({ FirstRoundUncertainty: vi.fn(() => <div data-testid="FirstRoundUncertainty" />) }))
vi.mock('../components/QualificationSwitch', () => ({ QualificationSwitch: vi.fn(() => <div data-testid="QualificationSwitch" />) }))
vi.mock('../components/RetainedPolls', () => ({ RetainedPolls: vi.fn(() => <div data-testid="RetainedPolls" />) }))
vi.mock('../components/ScenarioBar', () => ({ ScenarioBar: vi.fn(() => <div data-testid="ScenarioBar" />) }))
vi.mock('../components/SecondRoundDuel', () => ({ SecondRoundDuel: vi.fn(() => <div data-testid="SecondRoundDuel" />) }))
vi.mock('../components/VoteFlow', () => ({ VoteFlow: vi.fn(() => <div data-testid="VoteFlow" />) }))

const resultWith = (warnings: string[], projectionEnabled = true) =>
  ({
    warnings,
    monteCarlo: { iterations: 1000 },
    projection: { enabled: projectionEnabled },
  }) as unknown as SimulationResult

describe('Simulator', () => {
  const onOpenSettings = vi.fn()

  beforeEach(() => vi.clearAllMocks())
  afterEach(cleanup)

  it('transmet le résultat aux sections et le rappel d\'ouverture des réglages aux composants concernés', () => {
    const result = resultWith([])
    render(<Simulator result={result} onOpenSettings={onOpenSettings} />)

    for (const name of [
      'CampaignTrajectory',
      'ElectedPresident',
      'FirstRoundChart',
      'FirstRoundUncertainty',
      'QualificationSwitch',
      'RetainedPolls',
      'ScenarioBar',
      'SecondRoundDuel',
      'VoteFlow',
    ]) {
      expect(screen.getByTestId(name)).toBeTruthy()
    }
    expect(vi.mocked(ScenarioBar).mock.calls[0]![0]).toEqual({ result, onOpenSettings })
    expect(vi.mocked(FirstRoundChart).mock.calls[0]![0]).toEqual({ result, onOpenSettings })
  })

  it('introduction : durée de la demi-vie, plafond d\'échantillon et nombre de simulations', () => {
    render(<Simulator result={resultWith([])} onOpenSettings={onOpenSettings} />)

    expect(screen.getByText(/demi-vie de 21 jours/)).toBeTruthy()
    expect(screen.getByText(/plafonnée à n2000/)).toBeTruthy()
    expect(screen.getByText(/n1000 simulations/)).toBeTruthy()
  })

  it.each([
    ['sans fourchette : formulation générique', undefined, /une part importante/],
    [
      'avec fourchette : bornes, nombre de duels et d\'instituts',
      { min: 10, max: 30, polls: [{ institute: 'Ifop' }, { institute: 'Ifop' }, { institute: 'Elabe' }] },
      /de 10 à 30.*3 duels publiés en dernier par\s*2\s*instituts/s,
    ],
  ])('part sans intention de vote : %s', async (_label, range, expected) => {
    // La fourchette est calculée au chargement du module : on le recharge avec le simulacre voulu.
    vi.resetModules()
    const { noIntentionRange } = await import('../../domain/secondRound/secondRound')
    vi.mocked(noIntentionRange).mockReturnValue(range as never)
    const { Simulator: Fresh } = await import('./Simulator')

    render(<Fresh result={resultWith([])} onOpenSettings={onOpenSettings} />)

    expect(noIntentionRange).toHaveBeenCalledWith(['duels'])
    expect(document.body.textContent).toMatch(expected)
  })

  it("rend visibles l'avertissement pédagogique et la limite de la projection", () => {
    render(<Simulator result={resultWith([])} onOpenSettings={onOpenSettings} />)

    const text = document.body.textContent
    expect(text).toContain('Simulateur pédagogique :')
    expect(text).toContain('estimations fondées sur des données historiques et des hypothèses explicites.')
    expect(text).toContain('Projection temporelle activée par choix éditorial')
    expect(text).toContain('4,954 contre 4,079 pts')
    expect(text).toContain('2,942 contre 5,329 pts')
    const projectionWarning = screen
      .getByText(/Projection temporelle activée par choix éditorial/)
      .closest('p')
    expect(projectionWarning?.className).toContain('mt-3')
    expect(projectionWarning?.className).toContain('mb-6')
  })

  it('masque la limite de projection en mode instantané', () => {
    render(<Simulator result={resultWith([], false)} onOpenSettings={onOpenSettings} />)

    expect(screen.queryByText(/Projection temporelle activée par choix éditorial/)).toBeNull()
    expect(screen.getByText(/Simulateur pédagogique/)).toBeTruthy()
  })

  it('avertissements : une ligne par avertissement', () => {
    render(<Simulator result={resultWith(['alerte A', 'alerte B'])} onOpenSettings={onOpenSettings} />)

    expect(screen.getAllByRole('listitem').map((li) => li.textContent).filter((t) => t?.startsWith('alerte'))).toEqual([
      'alerte A',
      'alerte B',
    ])
  })

  it('sans avertissement : aucune liste d\'alertes', () => {
    render(<Simulator result={resultWith([])} onOpenSettings={onOpenSettings} />)

    expect(screen.queryByText(/alerte/)).toBeNull()
  })
})
