// Tests de référence (golden master) de la validation historique : backtest, calibrage de σ, sensibilité et
// évaluations du 2nd tour (P1-bis, P2, étapes 2 et 3, P3, reproduction partielle). Données figées uniquement ;
// les références 2012/2017/2022 et les matrices historiques sont des fichiers statiques que le robot ne touche pas.
import { secondRoundReferenceMatrices } from '../../infra/data/bundledData'
import { buildSigmaCalibrationCases, computeBacktest, computeUsefulVoteVariants, sigmaCalibrationMcInput } from '../../domain/validation/backtest'
import { runMonteCarlo } from '../../domain/simulation/monteCarlo'
import { newVoterRates } from '../../domain/simulation/newVoters'
import { defaultSettings } from '../../domain/simulation/simulate'
import { computeSensitivity } from '../../domain/simulation/sensitivity'
import {
  CALIBRATION_ITERATIONS,
  CALIBRATION_SEED,
  COVERAGE_TARGET,
  calibrationDates,
  calibrationHorizons,
  crpsFromSamples,
  sigmaGrid,
} from '../../domain/validation/sigmaCalibration'
import { computeStep2Report } from '../../domain/validation/secondRoundDegradation'
import { computeP1BisReport } from '../../domain/validation/secondRoundP1Bis'
import { evaluateP2Report } from '../../domain/validation/secondRoundP2'
import { computeP3Report } from '../../domain/validation/secondRoundP3'
import { ALL_REPRODUCTION_VARIANTS, reproduceReferenceElection } from '../../domain/validation/secondRoundReproduction'
import { computeStep3Report } from '../../domain/validation/secondRoundStep3'
import { REPUBLICAN_FRONT_PRESETS } from '../../domain/secondRound/transfers'
import { frozenDataDecember as data } from '../frozenData'
import { serialize } from './serialize'

const snapshot = (value: unknown, name: string) =>
  expect(serialize(value)).toMatchFileSnapshot(`./__snapshots__/validation/${name}.json`)

// Délai large : le calcul est nettement plus lent sous couverture.
describe('validation historique : résultats de référence', { timeout: 120_000 }, () => {
  it('backtest complet (2012, 2017, 2022, agrégats 2024)', async () => {
    await snapshot(computeBacktest(data, data.polls), 'backtest')
  })

  it('variantes du vote utile (2012, 2017, 2022)', async () => {
    await snapshot(computeUsefulVoteVariants(data, data.polls), 'vote-utile-variantes')
  })

  it('calibrage de σ : dates, grille et évaluation Monte-Carlo sur quelques dates', async () => {
    const { cases, skipped } = buildSigmaCalibrationCases(data)
    const sigmas = [0.4, 0.8]
    const evaluations = cases
      .filter((_, i) => i % 5 === 0)
      .map((c) => {
        const ids = Object.keys(c.evaluated)
        return {
          year: c.year,
          daysBefore: c.daysBefore,
          perSigma: sigmas.map((sigma) => {
            const mc = runMonteCarlo(
              sigmaCalibrationMcInput(data, c, c.crossProjectedScores, sigma, CALIBRATION_ITERATIONS, CALIBRATION_SEED),
            )
            return {
              sigma,
              crps: ids.map((id) => crpsFromSamples(mc.firstRoundSamples![id]!, c.evaluated[id]!)),
              bands: ids.map((id) => [mc.candidates[id]?.p10, mc.candidates[id]?.p90]),
            }
          }),
        }
      })
    await snapshot(
      {
        coverageTarget: COVERAGE_TARGET,
        horizons: calibrationHorizons(),
        dates: calibrationDates(data.polls.electionDate),
        grid: sigmaGrid(),
        cases: cases.map(({ year, daysBefore, date, electionDate, evaluated, crossProjectedScores, rawScores }) => ({
          year,
          daysBefore,
          date,
          electionDate,
          evaluated,
          crossProjectedScores,
          rawScores,
        })),
        skipped,
        evaluations,
      },
      'sigma-calibrage',
    )
  })

  it('sensibilité : réglages par défaut, front 2022 sans projection, duel imposé', async () => {
    const rows = {
      defaut: computeSensitivity(data, defaultSettings()),
      front2022SansProjection: computeSensitivity(data, {
        ...defaultSettings(),
        republicanFront: { ...REPUBLICAN_FRONT_PRESETS.pres2022 },
        projection: { ...defaultSettings().projection, enabled: false },
      }),
      duelImpose: computeSensitivity(data, { ...defaultSettings(), selectedDuel: 'lepen|philippe' }),
    }
    await snapshot(rows, 'sensibilite')
  })

  it('taux de référence des nouveaux votants', async () => {
    await snapshot(newVoterRates(data), 'nouveaux-votants')
  })

  it('P1-bis : évaluation présidentielle', async () => {
    await snapshot(computeP1BisReport(data, secondRoundReferenceMatrices), 'p1-bis')
  })

  it('P2 : interpolation et S2017', async () => {
    await snapshot(evaluateP2Report(data, secondRoundReferenceMatrices), 'p2')
  })

  it('étape 2 : dégradation du 2nd tour (2017 et 2022)', async () => {
    await snapshot(
      {
        '2017': computeStep2Report('2017', data.reference2017, secondRoundReferenceMatrices, data.transfers),
        '2022': computeStep2Report('2022', data.reference2022, secondRoundReferenceMatrices, data.transfers),
      },
      'etape-2',
    )
  })

  it('étape 3 : évaluation R1.4', async () => {
    await snapshot(computeStep3Report(data, secondRoundReferenceMatrices), 'etape-3')
  })

  it('P3 : reproduction du rapport d’audit (tirages de contrôle réduits)', async () => {
    await snapshot(computeP3Report(data, secondRoundReferenceMatrices, { controlIterations: 500 }), 'p3')
  })

  it('reproduction partielle des 2nd tours 2017 et 2022, toutes variantes', async () => {
    const result = Object.fromEntries(
      (['2017', '2022'] as const).map((year) => [
        year,
        Object.fromEntries(
          ALL_REPRODUCTION_VARIANTS.map((v) => [
            v,
            reproduceReferenceElection(
              year,
              year === '2017' ? data.reference2017 : data.reference2022,
              secondRoundReferenceMatrices,
              v,
            ),
          ]),
        ),
      ]),
    )
    await snapshot(result, 'reproduction')
  })
})
