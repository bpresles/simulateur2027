import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runMonteCarlo } from '../simulation/monteCarlo'
import type { SimulationData } from '../shared/types'
import { buildSigmaCalibrationCases, sigmaCalibrationMcInput } from './backtest'
import { computeSigmaCalibration } from './sigmaCalibrationRun'
import { crpsFromSamples } from './sigmaCalibration'

vi.mock('../simulation/monteCarlo', () => ({ runMonteCarlo: vi.fn() }))
vi.mock('./backtest', () => ({ buildSigmaCalibrationCases: vi.fn(), sigmaCalibrationMcInput: vi.fn() }))
vi.mock('./sigmaCalibration', () => ({
  CALIBRATION_ITERATIONS: 10,
  CALIBRATION_SEED: 7,
  CALIBRATION_YEARS: [2017, 2022],
  COVERAGE_TARGET: 0.8,
  HORIZON_BANDS: [{ id: 'near' }, { id: 'far' }],
  SIGMA_GRID_MIN: 0.395,
  SIGMA_GRID_MAX: 0.83,
  SIGMA_GRID_STEP: 0.005,
  sigmaGrid: vi.fn(() => [0.395, 0.5, 0.595, 0.83]),
  crpsFromSamples: vi.fn(() => 0.1),
  crpsByElection: vi.fn(() => ({ 2017: [0.4, 0.3, 0.2, 0.5], 2022: [0.4, 0.3, 0.2, 0.5] })),
  pooledCrps: vi.fn(() => [0.4, 0.3, 0.2, 0.5]),
  coverageByElection: vi.fn(() => ({ 2017: [0.5, 0.7, 0.8, 0.6], 2022: [0.5, 0.7, 0.8, 0.6] })),
  meanByElection: vi.fn(() => [0.5, 0.7, 0.8, 0.6]),
  closestIndex: vi.fn(() => 2),
  argminIndex: vi.fn(() => 2),
  leaveOneOutCoverage: vi.fn(() => [{ year: 2017, sigma: 0.595, coverage: 0.123456789, crps: 0.987654321 }]),
  coverageStat: vi.fn((covered: number, total: number) => ({ covered, total })),
  horizonBand: vi.fn((days: number) => (days > 30 ? 'far' : 'near')),
}))

const data = { id: 'data' } as unknown as SimulationData
const cases = [
  { year: 2017, daysBefore: 20, evaluated: { a: 0.2, b: 0.3 }, crossProjectedScores: { x: 1 }, rawScores: { y: 1 } },
  { year: 2022, daysBefore: 60, evaluated: { a: 0.25 }, crossProjectedScores: { x: 2 }, rawScores: { y: 2 } },
]

describe('computeSigmaCalibration', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(buildSigmaCalibrationCases).mockReturnValue({
      cases,
      skipped: [{ year: 2017, daysBefore: 5 }],
    } as never)
    vi.mocked(sigmaCalibrationMcInput).mockReturnValue({ input: 1 } as never)
    vi.mocked(runMonteCarlo).mockReturnValue({
      firstRoundSamples: { a: [0.2], b: [0.3] },
      candidates: { a: { p10: 0.1, p90: 0.25 }, b: { p10: 0.31, p90: 0.4 } },
    } as never)
  })

  it('balaye la grille de σ par date, puis contrôle au σ retenu (couverture et prévision brute)', () => {
    const onStart = vi.fn()
    const onCaseDone = vi.fn()

    const run = computeSigmaCalibration(data, { generatedOn: '2026-12-18', onStart, onCaseDone })

    expect(onStart).toHaveBeenCalledTimes(1)
    expect(onStart).toHaveBeenCalledWith({ cases: 2, skipped: 1, gridSize: 4 })
    expect(onCaseDone).toHaveBeenCalledTimes(2)
    expect(onCaseDone).toHaveBeenNthCalledWith(1, { year: 2017, daysBefore: 20 })
    expect(onCaseDone).toHaveBeenNthCalledWith(2, { year: 2022, daysBefore: 60 })
    // 2 dates × 4 σ, puis 2 contrôles de couverture et 2 de prévision brute au σ retenu.
    expect(runMonteCarlo).toHaveBeenCalledTimes(12)
    expect(sigmaCalibrationMcInput).toHaveBeenCalledTimes(12)
    expect(sigmaCalibrationMcInput).toHaveBeenNthCalledWith(1, data, cases[0], { x: 1 }, 0.395, 10, 7)
    expect(sigmaCalibrationMcInput).toHaveBeenNthCalledWith(9, data, cases[0], { x: 1 }, 0.595, 10, 7)
    expect(sigmaCalibrationMcInput).toHaveBeenNthCalledWith(11, data, cases[0], { y: 1 }, 0.595, 10, 7)
    expect(crpsFromSamples).toHaveBeenCalledWith([0.2], 0.2)
    expect(run.diagnostics).toEqual({
      sigmaRef: 0.595,
      coverageMeanAtSigmaRef: 0.8,
      coveragePooledAtSigmaRef: 2 / 3,
      crpsAtSigmaRef: 0.2,
      crpsArgminSigma: 0.595,
    })
  })

  it('fichier de calibrage : paramètres, σ retenu, courbe, dates et contrôles arrondis à 5 décimales', () => {
    const { calibration } = computeSigmaCalibration(data, { generatedOn: '2026-12-18' })

    expect(calibration).toMatchObject({
      generatedOn: '2026-12-18',
      iterations: 10,
      seed: 7,
      grid: { min: 0.395, max: 0.83, step: 0.005 },
      coverageTarget: 0.8,
      sigmaRef: 0.595,
      coverageAtSigmaRef: 0.8,
      crpsAtSigmaRef: 0.2,
      crpsArgmin: { sigma: 0.595, crps: 0.2, coverageMean: 0.8 },
      leaveOneOut: [{ year: 2017, sigma: 0.595, coverage: 0.12346, crps: 0.98765 }],
      datesByElection: [
        { year: 2017, daysBefore: [20], skippedDaysBefore: [5] },
        { year: 2022, daysBefore: [60], skippedDaysBefore: [] },
      ],
      coverage: {
        pooled: { covered: 2, total: 3 },
        byYear: [
          { year: 2017, stat: { covered: 1, total: 2 } },
          { year: 2022, stat: { covered: 1, total: 1 } },
        ],
        byHorizonBand: [
          { band: 'near', stat: { covered: 1, total: 2 } },
          { band: 'far', stat: { covered: 1, total: 1 } },
        ],
      },
      rawControl: { crps: 0.1, coverage: { covered: 2, total: 3 } },
    })
    expect(calibration.previous).toEqual([
      { sigma: 0.395, label: 'minimum du CRPS (premier amendement du 23/11/2026, abandonné)', crps: 0.4, coverageMean: 0.5 },
      { sigma: 0.83, label: 'règle de couverture v2.2 sur une date par élection (17/21 couverts)', crps: 0.5, coverageMean: 0.6 },
      { sigma: 0.595, label: 'plus petit σ de la grille à 16/21 couverts (v2.2, avant recalage)', crps: 0.2, coverageMean: 0.8 },
    ])
    expect(calibration.curve.map((c) => c.sigma)).toEqual([0.395, 0.5, 0.595, 0.83])
    expect(calibration.curve[0]).toEqual({
      sigma: 0.395,
      pooled: 0.4,
      byYear: { 2017: 0.4, 2022: 0.4 },
      coverageMean: 0.5,
      coveragePooled: 0.66667,
      coverageByYear: { 2017: 0.5, 2022: 0.5 },
    })
  })

  it('un candidat sans quantiles simulés n\'est pas compté comme couvert', () => {
    vi.mocked(runMonteCarlo).mockReturnValue({
      firstRoundSamples: { a: [0.2], b: [0.3] },
      candidates: {},
    } as never)

    const { calibration } = computeSigmaCalibration(data, { generatedOn: '2026-12-18' })

    expect(calibration.coverage.pooled).toEqual({ covered: 0, total: 3 })
  })
})
