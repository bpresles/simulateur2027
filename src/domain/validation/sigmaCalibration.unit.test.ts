import {
  CALIBRATION_YEARS,
  argminIndex,
  calibrationDates,
  calibrationHorizons,
  clopperPearson,
  closestIndex,
  coverageByElection,
  coverageStat,
  crpsByElection,
  crpsFromSamples,
  horizonBand,
  leaveOneOutCoverage,
  pooledCrps,
  sigmaGrid,
} from './sigmaCalibration'
import type { CalibrationYear, DateCoverage, DateCrps } from './sigmaCalibration'

describe('grille et horizons de calibration', () => {
  it('construit les horizons de 150 à 24 jours par pas de 14', () => {
    expect(calibrationHorizons()).toEqual([150, 136, 122, 108, 94, 80, 66, 52, 38, 24])
    const dates = calibrationDates('2022-04-24')
    expect(dates[0]).toEqual({ daysBefore: 150, date: '2021-11-25' })
    expect(dates.at(-1)).toEqual({ daysBefore: 24, date: '2022-03-31' })
  })

  it('classe les bornes des tranches et signale les valeurs extérieures', () => {
    expect(horizonBand(150)).toBe('J-150..J-100')
    expect(horizonBand(100)).toBe('J-150..J-100')
    expect(horizonBand(99)).toBe('J-99..J-50')
    expect(horizonBand(50)).toBe('J-99..J-50')
    expect(horizonBand(49)).toBe('J-49..J-14')
    expect(horizonBand(14)).toBe('J-49..J-14')
    expect(horizonBand(13)).toBe('hors-tranche')
    expect(horizonBand(151)).toBe('hors-tranche')
  })

  it('construit la grille sigma avec les bornes et la valeur retenue', () => {
    const grid = sigmaGrid()
    expect(grid).toHaveLength(181)
    expect(grid[0]).toBe(0.3)
    expect(grid.at(-1)).toBe(1.2)
    expect(grid).toContain(0.825)
  })
})

describe('CRPS et agrégations', () => {
  it('calcule le CRPS sur des cas simples et signale un échantillon vide', () => {
    expect(crpsFromSamples([], 1)).toBeNaN()
    expect(crpsFromSamples([2], 2)).toBe(0)
    expect(crpsFromSamples([2, 0], 1)).toBe(0.5)
  })

  it('moyenne les dates par élection et ignore les années absentes', () => {
    const dates: DateCrps[] = [
      { year: 2017, daysBefore: 150, crps: [1, 3] },
      { year: 2017, daysBefore: 136, crps: [3, 5] },
    ]
    const byElection = crpsByElection(dates)
    expect(byElection[2017]).toEqual([2, 4])
    expect(byElection[2012]).toBeUndefined()
    expect(byElection[2022]).toBeUndefined()
    expect(pooledCrps(byElection, [2012, 2017])).toEqual([2, 4])
    expect(pooledCrps(byElection, [])).toEqual([])
  })

  it('choisit le plus petit indice en cas de minimum ou de distance égale', () => {
    expect(argminIndex([3, 1, 1, 2])).toBe(1)
    expect(closestIndex([0.7, 0.8, 0.9], 0.8)).toBe(1)
    expect(closestIndex([0.7, 0.8, 0.9], 0.75)).toBe(0)
  })
})

describe('couverture et leave-one-out', () => {
  it('agrège les couverts et les totaux avant de calculer le taux', () => {
    const dates: DateCoverage[] = [
      { year: 2017, daysBefore: 150, covered: [1, 0], total: 2 },
      { year: 2017, daysBefore: 136, covered: [1, 1], total: 2 },
    ]
    const coverage = coverageByElection(dates)
    expect(coverage[2017]).toEqual([0.5, 0.25])
    expect(coverage[2012]).toBeUndefined()
  })

  it('filtre les années sans couverture et marque un CRPS absent comme NaN', () => {
    const coverage = { 2012: [0.8], 2017: [0.8] } as Record<CalibrationYear, number[]>
    const crps = { 2012: [0.1] } as Record<CalibrationYear, number[]>
    const rows = leaveOneOutCoverage(coverage, crps, [0.3])
    expect(rows.map((row) => row.heldOut)).toEqual([2012, 2017])
    expect(rows.every((row) => row.sigma === 0.3 && row.coverage === 0.8)).toBe(true)
    expect(rows[0]!.crps).toBe(0.1)
    expect(rows[1]!.crps).toBeNaN()
    expect(CALIBRATION_YEARS).toEqual([2012, 2017, 2022])
  })
})

describe('intervalles de Clopper-Pearson', () => {
  it('gère les échantillons vides et les cas extrêmes 0/n et n/n', () => {
    expect(clopperPearson(0, 0)).toEqual([0, 1])
    const lower = clopperPearson(0, 10)
    expect(lower[0]).toBe(0)
    expect(lower[1]).toBeCloseTo(0.308497, 6)
    const upper = clopperPearson(10, 10)
    expect(upper[0]).toBeCloseTo(0.691503, 6)
    expect(upper[1]).toBe(1)
  })

  it('retrouve un intervalle bilatéral connu et réutilise le cache factoriel', () => {
    const interval = clopperPearson(5, 10)
    expect(interval[0]).toBeCloseTo(0.187086, 6)
    expect(interval[1]).toBeCloseTo(0.812914, 6)
    expect(clopperPearson(6, 10)[0]).toBeGreaterThan(interval[0])
    expect(coverageStat(0, 0)).toEqual({ covered: 0, total: 0, rate: 0, ci95: [0, 1] })
  })
})
