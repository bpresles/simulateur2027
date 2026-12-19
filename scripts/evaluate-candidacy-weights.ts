// Compare les poids de scénarios de candidatures actuels et uniformes, sans modifier les réglages actifs.
// Usage : bun scripts/evaluate-candidacy-weights.ts [--write]
import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { SimulateElection } from '../src/application/simulation/SimulateElection'
import {
  CANDIDACY_SCENARIO_WEIGHTS,
  defaultSettings,
} from '../src/domain/simulation/simulate'
import type {
  CandidacyScenarioWeight,
  CandidacyWeightVariant,
  CandidacyWeightsComparison,
  SimulationResult,
} from '../src/domain/shared/types'
import { bundledDataSource } from '../src/infra/data/bundledDataSource'

const outPath = resolve(import.meta.dirname, '../src/data/candidacy-weights-comparison.json')
const settings = defaultSettings()
const simulateElection = new SimulateElection({ data: bundledDataSource })

const runVariant = (weights: readonly CandidacyScenarioWeight[]): {
  result: SimulationResult
  variant: CandidacyWeightVariant
} => {
  const result = simulateElection.execute({ settings, options: { candidacyScenarioWeights: weights } })
  const { monteCarlo } = result
  return {
    result,
    variant: {
      weights: weights.map((scenario) => ({ ...scenario })),
      candidates: monteCarlo.candidates,
      displayedDuel: {
        id: `${monteCarlo.displayedDuel.a}|${monteCarlo.displayedDuel.b}`,
        ...monteCarlo.displayedDuel,
      },
      topDuels: monteCarlo.topDuels,
    },
  }
}

const current = runVariant(CANDIDACY_SCENARIO_WEIGHTS)
const uniform = runVariant(
  CANDIDACY_SCENARIO_WEIGHTS.map((scenario) => ({
    ...scenario,
    weight: 1 / CANDIDACY_SCENARIO_WEIGHTS.length,
  })),
)
const comparison: CandidacyWeightsComparison = {
  description: 'Variante de sensibilité documentée, sans changement des poids actifs.',
  dataAsOf: bundledDataSource.simulationData().polls.asOf,
  iterations: current.result.monteCarlo.iterations,
  seed: current.result.monteCarlo.seed,
  variants: { current: current.variant, uniform: uniform.variant },
}

if (process.argv.includes('--write')) {
  await writeFile(outPath, `${JSON.stringify(comparison, null, 2)}\n`, 'utf8')
}

console.log(
  `Poids de candidatures — données au ${comparison.dataAsOf}, ${comparison.iterations} tirages, graine ${comparison.seed}`,
)
for (const [candidateId, currentStats] of Object.entries(comparison.variants.current.candidates)) {
  const uniformStats = comparison.variants.uniform.candidates[candidateId]
  if (!uniformStats) continue
  const delta = uniformStats.winProb - currentStats.winProb
  console.log(
    `${candidateId} : victoire ${currentStats.winProb.toFixed(2)} % → ${uniformStats.winProb.toFixed(2)} % ` +
      `(Δ ${delta >= 0 ? '+' : ''}${delta.toFixed(2)} pt)`,
  )
}
const currentDuel = comparison.variants.current.displayedDuel
const uniformDuel = comparison.variants.uniform.displayedDuel
console.log(
  `Duel ${currentDuel.id} : ${currentDuel.a} gagne ${currentDuel.aWinProb.toFixed(2)} % → ` +
    `${uniformDuel.aWinProb.toFixed(2)} % avec les poids uniformes`,
)
if (process.argv.includes('--write')) console.log(`Écrit : ${outPath}`)
